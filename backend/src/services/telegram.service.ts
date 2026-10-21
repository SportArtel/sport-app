import { readFile, stat, unlink } from 'fs/promises'
import type { FastifyBaseLogger } from 'fastify'
import type { Prisma, PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { dayLabel } from './week.service.js'
import { encodeLightCopy, extractFrame, probeVideoDimensions, videoFilePath } from './video.service.js'

/**
 * Публикация подходов в телеграм-канал группы.
 *
 * Год группа выкладывала видео в канал руками, а с появлением сайта каждый ролик пришлось
 * выкладывать дважды. Теперь записанный на сайте подход уходит в канал сам: его выкладывает
 * бот канала. Бот свой, а не тот, через которого входят на сайт: бота входа ведёт другой
 * человек, и права в канале ему ни к чему (как завести — docs/telegram-channel.md). Пост
 * выходит от имени бота, поэтому подпись говорит, чей это подход: имя, ник в Telegram,
 * упражнение и результат.
 *
 * Канал повторяет сайт, а не живёт своей жизнью: перенос подхода в другое упражнение правит
 * подпись, удаление подхода убирает пост. Иначе в канале висели бы результаты, которых в
 * зачёте нет.
 *
 * Отправка идёт через очередь в базе (`outbox_events`, см. jobs/outboxWorker), а не прямо из
 * запроса: человек и так ждёт перекодирования, а Telegram бывает недоступен — и подход,
 * записанный в эту минуту, не должен ни ждать его, ни терять свой пост. После рестарта
 * очередь дорабатывает с того же места.
 */

const API = 'https://api.telegram.org'

/**
 * Сколько бот может загрузить в Telegram сам: предел 50 МБ, берём с запасом на подпись и
 * обёртку запроса. Ролик тяжелее (обычно это зарядка на четверть часа) уходит облегчённой
 * копией, а если не выходит и она — кадром со ссылкой на видео на сайте.
 */
const MAX_VIDEO_BYTES = 48 * 1024 * 1024

/**
 * Облегчённая копия: битрейт считаем от длительности так, чтобы она легла в 43 МБ (запас на
 * промах кодировщика мимо среднего), и под битрейт подбираем высоту. На малом битрейте 480p
 * рассыпается на квадраты, а 240p с тем же битрейтом смотрится чисто.
 *
 * Если даже 240p достаётся меньше четверти мегабита — ролик длиннее минут двадцати, и
 * смотреть такую копию было бы нельзя. Тогда в канал уходит кадр со ссылкой на видео.
 */
const COPY_TARGET_BYTES = 43 * 1024 * 1024
const COPY_AUDIO_BPS = 64_000
const COPY_MAX_VIDEO_BPS = 2_000_000 // столько же, сколько у 480p при сжатии в браузере
const COPY_LADDER = [
  { height: 480, minVideoBps: 900_000 },
  { height: 360, minVideoBps: 450_000 },
  { height: 240, minVideoBps: 250_000 },
]

export function telegramCopyPlan(durationSec: number): { height: number; videoBps: number } | null {
  if (!(durationSec > 0)) return null
  const videoBps = Math.floor((COPY_TARGET_BYTES * 8) / durationSec - COPY_AUDIO_BPS)
  const step = COPY_LADDER.find((s) => videoBps >= s.minVideoBps)
  return step ? { height: step.height, videoBps: Math.min(videoBps, COPY_MAX_VIDEO_BPS) } : null
}

/**
 * Превью к ролику: Telegram берёт его не больше 320 px по стороне и легче 200 КБ. Кадр такого
 * размера весит пару десятков килобайт, так что предел по весу ему не грозит.
 */
const THUMB_MAX_SIDE = 320

/** Загрузка ролика на полсотни мегабайт идёт не секунды; остальным вызовам хватает полуминуты. */
const UPLOAD_TIMEOUT_MS = 5 * 60_000
const CALL_TIMEOUT_MS   = 30_000

export function telegramEnabled(): boolean {
  return !!(env.TELEGRAM_CHANNEL_BOT_TOKEN && env.TELEGRAM_CHANNEL_ID)
}

/** Ссылка на канал для интерфейса. У закрытого канала, заданного числовым id, её нет. */
export function telegramChannelUrl(): string | null {
  const id = env.TELEGRAM_CHANNEL_ID
  return id.startsWith('@') ? `https://t.me/${id.slice(1)}` : null
}

// ---------------------------------------------------------------------------
// Bot API
// ---------------------------------------------------------------------------

export class TelegramError extends Error {
  constructor(
    readonly code: number,
    description: string,
    /** Сколько Telegram просит подождать при 429. */
    readonly retryAfterSec: number | null,
  ) {
    super(description)
    this.name = 'TelegramError'
  }
}

type TgMessage = { message_id: number; chat: { id: number } }

async function call<T>(method: string, body: FormData | Record<string, unknown>, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}/bot${env.TELEGRAM_CHANNEL_BOT_TOKEN}/${method}`, {
      method: 'POST',
      ...(body instanceof FormData
        ? { body }
        : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    // В адресе запроса токен бота: ни в лог, ни в базу он попасть не должен.
    const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : ''
    const text  = `${err instanceof Error ? err.message : String(err)}${cause}`
    throw new Error(`${method}: ${text.replaceAll(env.TELEGRAM_CHANNEL_BOT_TOKEN, '***')}`)
  }

  const data = await res.json().catch(() => null) as
    | { ok: boolean; result?: T; error_code?: number; description?: string; parameters?: { retry_after?: number } }
    | null
  if (!data?.ok) {
    throw new TelegramError(
      data?.error_code ?? res.status,
      `${method}: ${data?.description ?? `HTTP ${res.status}`}`,
      data?.parameters?.retry_after ?? null,
    )
  }
  return data.result as T
}

// ---------------------------------------------------------------------------
// Подпись
// ---------------------------------------------------------------------------

const SET_FOR_POST = {
  include: {
    user: {
      select: {
        id: true, fullName: true, telegramUsername: true,
        oauthIdentities: { where: { provider: 'telegram' }, select: { providerUserId: true } },
      },
    },
    exercise: { select: { name: true, measurement: true } },
  },
} satisfies Prisma.WorkoutSetDefaultArgs

type SetForPost = Prisma.WorkoutSetGetPayload<typeof SET_FOR_POST>

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const utcDay = (d: Date) => d.toISOString().slice(0, 10)

const publicUrl = (path: string) => `${env.FRONTEND_URL.replace(/\/+$/, '')}${path}`

/** «Подтягивания — 18 повторений»; у «Разного» — «Разное: планка — 3 подхода по 20». */
function resultLine(set: SetForPost): string {
  const exercise = escapeHtml(set.exercise.name)
  if (set.exercise.measurement === 'FREE') {
    const what = escapeHtml(set.freeName ?? '')
    return set.freeResult ? `${exercise}: ${what} — ${escapeHtml(set.freeResult)}` : `${exercise}: ${what}`
  }
  const n = set.repetitions
  const unit = set.exercise.measurement === 'MINUTES'
    ? plural(n, 'минута', 'минуты', 'минут')
    : plural(n, 'повторение', 'повторения', 'повторений')
  return `${exercise} — ${n} ${unit}`
}

/**
 * «Анатолий (@solo)» / «Подтягивания — 18 повторений».
 *
 * Сначала кто, потом что: в канале все посты от одного бота, и первая строка — единственное,
 * что отличает один подход от другого в списке чатов. Имя — ссылка на страницу человека на
 * сайте: там его аватарка, медали и все подходы.
 */
export function setCaption(set: SetForPost, handle: string | null, watchUrl: string | null): string {
  const name = escapeHtml(set.user.fullName.trim() || 'Участник')
  const who  = `<a href="${escapeHtml(publicUrl(`/users/${set.user.id}`))}">${name}</a>`

  const lines = [
    handle ? `${who} (@${handle})` : who,
    `<b>${resultLine(set)}</b>`,
  ]
  // Записанный задним числом подход — с датой, иначе вчерашний результат читается как сегодняшний.
  if (utcDay(set.performedOn) !== utcDay(set.createdAt)) lines.push(`за ${dayLabel(set.performedOn)}`)
  if (set.note) lines.push(`<i>«${escapeHtml(set.note)}»</i>`)
  if (watchUrl) lines.push('', `<a href="${escapeHtml(watchUrl)}">▶️ Смотреть видео на сайте</a>`)
  return lines.join('\n')
}

/**
 * Ник человека в Telegram.
 *
 * Вписанный в профиль или пришедший при входе — сразу. Если его нет, а вошёл человек через
 * Telegram, спрашиваем ник у самого Telegram по номеру аккаунта: при входе ник раньше не
 * сохранялся, а заходят заново раз в месяц — без этого у старых участников месяц подписи
 * выходили бы без ника. Найденный запоминаем: дальше он виден и правится в профиле.
 */
async function telegramHandle(prisma: PrismaClient, user: SetForPost['user']): Promise<string | null> {
  if (user.telegramUsername) return user.telegramUsername
  const account = user.oauthIdentities[0]
  if (!account) return null

  try {
    const member = await call<{ user: { username?: string } }>('getChatMember', {
      chat_id: env.TELEGRAM_CHANNEL_ID,
      user_id: Number(account.providerUserId),
    })
    const username = member.user.username ?? null
    if (username) await prisma.user.update({ where: { id: user.id }, data: { telegramUsername: username } })
    return username
  } catch {
    // Не нашли — подпишем одним именем: из-за ника пост не задерживаем.
    return null
  }
}

type PostVideo =
  | { path: string; temp: boolean; note: string }
  /** Приложить ролик не вышло — пост будет кадром со ссылкой, а причина уйдёт в лог. */
  | { reason: string }

/** Что приложить к посту: сам ролик, если он укладывается в предел, или облегчённую копию. */
async function videoForPost(path: string, durationSec: number | null): Promise<PostVideo> {
  if ((await stat(path)).size <= MAX_VIDEO_BYTES) return { path, temp: false, note: '' }

  const plan = telegramCopyPlan(durationSec ?? 0)
  if (!plan) return { reason: `too long for a watchable copy (${durationSec ?? '?'} s)` }

  let copy: string
  try {
    copy = await encodeLightCopy(path, { ...plan, audioBps: COPY_AUDIO_BPS })
  } catch (err) {
    // Кадр со ссылкой лучше, чем снова и снова гонять тяжёлое сжатие на каждом повторе.
    return { reason: `copy failed: ${(err instanceof Error ? err.message : String(err)).slice(0, 300)}` }
  }
  const size = (await stat(copy)).size
  if (size > MAX_VIDEO_BYTES) {
    await unlink(copy).catch(() => {})
    return { reason: `copy came out too heavy (${size} bytes)` }
  }
  return { path: copy, temp: true, note: ` (${plan.height}p copy, ${(size / 1024 / 1024).toFixed(1)} MB)` }
}

// ---------------------------------------------------------------------------
// Пост: выложить, поправить, убрать
// ---------------------------------------------------------------------------

/** Выкладывает подход в канал. Возвращает, чем кончилось, — это уходит в лог очереди. */
export async function publishSet(prisma: PrismaClient, setId: number): Promise<string> {
  const set = await prisma.workoutSet.findUnique({ where: { id: setId }, ...SET_FOR_POST })
  if (!set || set.deletedAt || set.videoDeletedAt || !set.videoUrl) return 'skipped: set is gone'
  // Повтор события, которое пост уже выложило, но отметиться не успело.
  if (set.telegramMessageId) return 'skipped: already posted'

  const handle   = await telegramHandle(prisma, set.user)
  const fileName = set.videoUrl.split('/').pop()!
  const path     = videoFilePath(fileName)

  const form = new FormData()
  form.append('chat_id', env.TELEGRAM_CHANNEL_ID)
  form.append('parse_mode', 'HTML')

  let message: TgMessage
  let albumIds: number[] = []
  let kind: 'video' | 'frame' | 'photo'
  let outcome: string
  const photoUrls = set.photoUrls.length > 0 ? set.photoUrls : [set.videoUrl]
  if (set.mediaKind === 'photo' && photoUrls.length > 1) {
    // Несколько фото — одним альбомом: так их выкладывают и руками. Подпись — у первого
    // снимка, Telegram показывает её под всем альбомом.
    kind = 'photo'
    const media = photoUrls.map((_, i) => ({
      type: 'photo', media: `attach://photo${i}`,
      ...(i === 0 ? { caption: setCaption(set, handle, null), parse_mode: 'HTML' } : {}),
    }))
    form.append('media', JSON.stringify(media))
    for (const [i, url] of photoUrls.entries()) {
      const name = url.split('/').pop()!
      form.append(`photo${i}`, new Blob([await readFile(videoFilePath(name))], { type: 'image/jpeg' }), name)
    }
    const messages = await call<TgMessage[]>('sendMediaGroup', form, UPLOAD_TIMEOUT_MS)
    message = messages[0]
    albumIds = messages.slice(1).map((m) => m.message_id)
    outcome = `album of ${messages.length} photos`
  } else if (set.mediaKind === 'photo') {
    // Фото из «Разного» уходит как есть: при записи оно уже уменьшено до 1600 px и очищено
    // от метаданных, и предел Telegram для снимков (10 МБ) ему не грозит.
    kind = 'photo'
    form.append('caption', setCaption(set, handle, null))
    form.append('photo', new Blob([await readFile(path)], { type: 'image/jpeg' }), fileName)
    message = await call<TgMessage>('sendPhoto', form, UPLOAD_TIMEOUT_MS)
    outcome = 'photo'
  } else {
    const video = await videoForPost(path, set.videoDurationSec)
    if ('path' in video) {
      kind = 'video'
      form.append('caption', setCaption(set, handle, null))
      // Превью к ролику, загруженному ботом, Telegram сам не делает: без него пост в группе —
      // тёмный прямоугольник, пока видео не скачается. Кадр из середины, как у поста-кадра.
      // Не вышло — ролик уходит и так: из-за превью пост не задерживаем.
      const thumb = await extractFrame(path, (set.videoDurationSec ?? 0) / 2, THUMB_MAX_SIDE).catch(() => null)
      try {
        form.append('supports_streaming', 'true')
        if (set.videoDurationSec) form.append('duration', String(set.videoDurationSec))
        const size = await probeVideoDimensions(video.path)
        if (size) {
          form.append('width', String(size.width))
          form.append('height', String(size.height))
        }
        if (thumb) {
          form.append('thumbnail', 'attach://thumb')
          form.append('thumb', new Blob([await readFile(thumb)], { type: 'image/jpeg' }), 'thumb.jpg')
        }
        form.append('video', new Blob([await readFile(video.path)], { type: 'video/mp4' }), fileName)
        message = await call<TgMessage>('sendVideo', form, UPLOAD_TIMEOUT_MS)
      } finally {
        if (video.temp) await unlink(video.path).catch(() => {})
        if (thumb) await unlink(thumb).catch(() => {})
      }
      outcome = `video${video.note}${thumb ? '' : ' without a thumbnail'}`
    } else {
      kind = 'frame'
      form.append('caption', setCaption(set, handle, publicUrl(set.videoUrl)))
      // Середина ролика, а не начало: в начале человек обычно ещё идёт к турнику.
      const frame = await extractFrame(path, (set.videoDurationSec ?? 0) / 2)
      try {
        form.append('photo', new Blob([await readFile(frame)], { type: 'image/jpeg' }), 'frame.jpg')
        message = await call<TgMessage>('sendPhoto', form, UPLOAD_TIMEOUT_MS)
      } finally {
        await unlink(frame).catch(() => {})
      }
      outcome = `frame with a link (${video.reason})`
    }
  }

  // Пока ролик уходил, подход могли удалить или снять. Событие об удалении тогда уже прошло
  // впустую — номера поста ещё не было, — поэтому убираем пост здесь же.
  const chatId = String(message.chat.id)
  const saved = await prisma.workoutSet.updateMany({
    where: { id: setId, deletedAt: null },
    data:  { telegramChatId: chatId, telegramMessageId: message.message_id, telegramAlbumIds: albumIds, telegramPostKind: kind },
  })
  if (saved.count === 0) {
    return `posted and ${await removePost(chatId, [message.message_id, ...albumIds])}: set was deleted meanwhile`
  }

  return `posted ${outcome} as message ${message.message_id}`
}

/** Переписывает подпись поста по нынешнему состоянию подхода — после переноса в другое упражнение. */
export async function refreshSetPost(prisma: PrismaClient, setId: number): Promise<string> {
  const set = await prisma.workoutSet.findUnique({ where: { id: setId }, ...SET_FOR_POST })
  // Поста ещё нет — значит, он выйдет позже и сразу с новой подписью: публикация читает
  // подход в момент отправки.
  if (!set?.telegramChatId || !set.telegramMessageId) return 'skipped: not posted yet'
  if (set.deletedAt || !set.videoUrl) return 'skipped: set is gone'

  const handle = await telegramHandle(prisma, set.user)
  try {
    await call('editMessageCaption', {
      chat_id:    set.telegramChatId,
      message_id: set.telegramMessageId,
      caption:    setCaption(set, handle, set.telegramPostKind === 'frame' ? publicUrl(set.videoUrl) : null),
      parse_mode: 'HTML',
    })
  } catch (err) {
    if (err instanceof TelegramError && /message is not modified/i.test(err.message)) return 'caption unchanged'
    if (err instanceof TelegramError && /message to edit not found/i.test(err.message)) {
      // Пост убрали в канале руками — помнить его незачем.
      await prisma.workoutSet.update({
        where: { id: setId },
        data:  { telegramChatId: null, telegramMessageId: null, telegramAlbumIds: [] },
      })
      return 'post was deleted in the channel'
    }
    throw err
  }
  return 'caption updated'
}

/**
 * Убирает пост удалённого или снятого подхода.
 *
 * Сообщения старше 48 часов бот удалять не может. Тогда видео остаётся в канале, но подпись
 * его больше не выдаёт за результат: в зачёте этого подхода нет. Убрать такой пост совсем
 * может только администратор канала, поэтому исход пишется в лог.
 */
export async function removePost(chatId: string, messageIds: number[]): Promise<string> {
  // Первое сообщение — с подписью; остальные есть только у альбома из нескольких фото.
  const [messageId] = messageIds
  try {
    await call('deleteMessages', { chat_id: chatId, message_ids: messageIds })
    return 'removed'
  } catch (err) {
    if (!(err instanceof TelegramError) || err.code !== 400) throw err
    if (/not found/i.test(err.message)) return 'already removed'
    try {
      await call('editMessageCaption', { chat_id: chatId, message_id: messageId, caption: 'Этот подход удалён с сайта.' })
      return `kept in the channel with a note, delete it by hand (${err.message})`
    } catch (editErr) {
      if (editErr instanceof TelegramError && editErr.code === 400) {
        return `kept in the channel as is, delete it by hand (${err.message}; ${editErr.message})`
      }
      throw editErr
    }
  }
}

// ---------------------------------------------------------------------------
// Очередь
// ---------------------------------------------------------------------------

const EVENTS = {
  post:   'telegram.post_set',
  edit:   'telegram.edit_set',
  remove: 'telegram.remove_post',
} as const

/** Что умеет доставлять очередь (см. jobs/outboxWorker). */
export const telegramOutboxHandlers: Record<string, (prisma: PrismaClient, payload: Prisma.JsonValue) => Promise<string>> = {
  [EVENTS.post]:   (prisma, p) => publishSet(prisma, (p as { setId: number }).setId),
  [EVENTS.edit]:   (prisma, p) => refreshSetPost(prisma, (p as { setId: number }).setId),
  [EVENTS.remove]: (_prisma, p) => {
    const { chatId, messageId, albumIds = [] } = p as { chatId: string; messageId: number; albumIds?: number[] }
    return removePost(chatId, [messageId, ...albumIds])
  },
}

/**
 * Ставит событие в очередь. Никогда не бросает: подход уже записан (или удалён), и сбой
 * очереди не должен ни откатывать его, ни превращать ответ в ошибку.
 *
 * Пока публикация выключена, событий не заводим вовсе: иначе в день, когда её включат,
 * в канал разом ушло бы всё накопленное.
 */
async function enqueue(prisma: PrismaClient, log: FastifyBaseLogger, type: string, payload: Prisma.InputJsonObject): Promise<void> {
  if (!telegramEnabled()) return
  try {
    await prisma.outboxEvent.create({ data: { type, payloadJson: payload } })
  } catch (err) {
    log.error({ err, type, payload }, 'Telegram event was not queued')
  }
}

export function queueSetPost(prisma: PrismaClient, log: FastifyBaseLogger, setId: number): Promise<void> {
  return enqueue(prisma, log, EVENTS.post, { setId })
}

/**
 * Правка подписи. Ставится всегда, даже если поста ещё нет: публикация могла уже уйти с
 * прежним упражнением и вот-вот записать номер поста. Очередь идёт по порядку, так что
 * правка доходит после публикации, а если поста так и нет — проходит впустую.
 */
export function queueSetEdit(prisma: PrismaClient, log: FastifyBaseLogger, setId: number): Promise<void> {
  return enqueue(prisma, log, EVENTS.edit, { setId })
}

export function queuePostRemoval(
  prisma: PrismaClient,
  log: FastifyBaseLogger,
  set: { telegramChatId: string | null; telegramMessageId: number | null; telegramAlbumIds: number[] },
): Promise<void> {
  // Поста нет — убирать нечего. Если он как раз уходит, его уберёт сама публикация.
  if (!set.telegramChatId || !set.telegramMessageId) return Promise.resolve()
  return enqueue(prisma, log, EVENTS.remove, {
    chatId: set.telegramChatId, messageId: set.telegramMessageId, albumIds: set.telegramAlbumIds,
  })
}
