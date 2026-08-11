import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'

/**
 * Пометки о сбоях, которые до сервера иначе не доходят.
 *
 * Загрузка видео с телефона обрывается там, где серверных следов не остаётся: вкладку убила
 * система по памяти, порвалась мобильная сеть, сжатие ушло в запасной путь и отправило
 * стомегабайтный оригинал. Без этого эндпоинта разбор таких жалоб — гадание.
 *
 * Ничего не храним: событие уходит в лог приложения. Поэтому и валидация тут не про
 * целостность данных, а про то, чтобы чужой мусор не раздул лог.
 */

/** Сколько полей и какой длины пускаем в лог. */
const MAX_KEYS = 20
const MAX_VALUE_LEN = 200

type Primitive = string | number | boolean

function sanitize(raw: unknown): Record<string, Primitive> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, Primitive> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_KEYS)) {
    if (typeof value === 'string') out[key.slice(0, 40)] = value.slice(0, MAX_VALUE_LEN)
    else if (typeof value === 'number' && isFinite(value)) out[key.slice(0, 40)] = value
    else if (typeof value === 'boolean') out[key.slice(0, 40)] = value
    // Вложенные объекты пропускаем: в строке лога от них всё равно нет пользы.
  }
  return out
}

export async function createClientLog(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const body = (request.body ?? {}) as {
    event?: unknown; data?: unknown; screen?: unknown; memoryGb?: unknown
    userId?: unknown; network?: unknown
  }
  const event = typeof body.event === 'string' ? body.event.slice(0, 64) : ''
  // Пустое событие — не ошибка: отвечаем тем же, чем и на успех, чтобы sendBeacon не ретраил.
  if (!event) return reply.status(204).send()

  request.log.warn({
    clientEvent: event,
    data:        sanitize(body.data),
    // «Со слов клиента»: эндпоинт без авторизации, подделать id может кто угодно. Для того,
    // ради чего он тут нужен — пойти и спросить человека, что он видел, — этого достаточно,
    // а никаких прав этот id не даёт.
    userIdClaimed: typeof body.userId === 'number' ? body.userId : null,
    network:     sanitize(body.network),
    screen:      typeof body.screen === 'string' ? body.screen.slice(0, 20) : null,
    memoryGb:    typeof body.memoryGb === 'number' ? body.memoryGb : null,
    ua:          String(request.headers['user-agent'] ?? '').slice(0, 300),
    ip:          (request.headers['x-real-ip'] as string) || request.ip,
  }, 'Client event')

  return reply.status(204).send()
}
