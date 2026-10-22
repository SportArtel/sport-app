import type { FastifyInstance } from 'fastify'
import type { OutboxEvent, Prisma, PrismaClient } from '@prisma/client'
import { telegramEnabled, telegramOutboxHandlers, TelegramError } from '../services/telegram.service.js'
import { telegramFeedbackHandlers } from '../services/telegramFeedback.service.js'

/**
 * Доставка событий из `outbox_events` во внешние сервисы. Сейчас это только телеграм-канал.
 *
 * Событие пишется в базу в том же запросе, что и подход, а доставляется отсюда: внешний
 * сервис может лежать, отвечать минуту или просить подождать, и ничего из этого не должно
 * доставаться человеку, который записывает подход.
 *
 * События идут строго по одному и по порядку. Для канала это важно: правка подписи должна
 * дойти после самой публикации, а параллельная доставка поменяла бы их местами.
 */

type Handler = (prisma: PrismaClient, payload: Prisma.JsonValue) => Promise<string>

const HANDLERS: Record<string, Handler> = { ...telegramOutboxHandlers, ...telegramFeedbackHandlers }

/** Проверка раз в несколько секунд: запрос по индексу (status, available_at) почти ничего не стоит. */
const POLL_MS = 5_000
const BATCH = 20

/**
 * Попыток с нарастающей паузой: 2, 4, 8 … минут, не реже раза в 12 часов. Десять попыток —
 * это около суток: хватает, чтобы пережить сбой Telegram или поправить права бота в канале.
 */
const MAX_ATTEMPTS = 10
const backoffMs = (attempts: number) => Math.min(2 ** attempts, 12 * 60) * 60_000

export function startOutboxWorker(app: FastifyInstance): void {
  // Пока публикация выключена, доставлять нечего — и событий таких не заводится.
  if (!telegramEnabled()) return

  // Тик раз в 5 секунд, а загрузка ролика идёт дольше: следующий тик не должен начинать
  // ту же очередь второй раз, пока не закончилась первая.
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await drain(app)
    } catch (err) {
      app.log.error(err, 'Outbox worker error')
    } finally {
      running = false
    }
  }
  void tick()
  setInterval(() => void tick(), POLL_MS)
}

async function drain(app: FastifyInstance): Promise<void> {
  for (;;) {
    const due = await app.prisma.outboxEvent.findMany({
      where:   { status: 'pending', type: { in: Object.keys(HANDLERS) }, availableAt: { lte: new Date() } },
      orderBy: { id: 'asc' },
      take:    BATCH,
    })
    if (due.length === 0) return
    for (const event of due) await deliver(app, event)
  }
}

async function deliver(app: FastifyInstance, event: OutboxEvent): Promise<void> {
  const attempts = event.attempts + 1
  try {
    const outcome = await HANDLERS[event.type](app.prisma, event.payloadJson)
    await app.prisma.outboxEvent.update({
      where: { id: event.id },
      data:  { status: 'delivered', attempts, lastError: null },
    })
    app.log.info({ eventId: event.id, type: event.type, payload: event.payloadJson, outcome }, 'Outbox event delivered')
  } catch (err) {
    const gaveUp = attempts >= MAX_ATTEMPTS
    const reason = err instanceof Error ? err.message : String(err)
    // На 429 Telegram сам говорит, сколько ждать; раньше этого стучаться бесполезно.
    const retryAfterMs = err instanceof TelegramError && err.retryAfterSec ? err.retryAfterSec * 1000 : 0
    await app.prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        attempts,
        status:      gaveUp ? 'failed' : 'pending',
        lastError:   reason.slice(0, 1000),
        availableAt: new Date(Date.now() + Math.max(retryAfterMs, backoffMs(attempts))),
      },
    })
    const entry = { eventId: event.id, type: event.type, payload: event.payloadJson, attempts, reason }
    if (gaveUp) app.log.error(entry, 'Outbox event failed for good')
    else app.log.warn(entry, 'Outbox event will be retried')
  }
}
