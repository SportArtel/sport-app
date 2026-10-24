import { readFile, stat, unlink } from 'fs/promises'
import type { FastifyBaseLogger } from 'fastify'
import type { Prisma, PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { setMarks } from './setMarks.service.js'
import type { SetMarks } from './setMarks.service.js'
import { LATE_SET_GRACE_MS, dayLabel, weekEndsAt, weekKey, weekOpenForSets, weekRange } from './week.service.js'
import { getWeekRecap } from './weeklyRecap.service.js'
import type { WeekRecap } from './weeklyRecap.service.js'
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
 * зачёте нет. Отметки в подписи («лучший за неделю», рекорд, прирост к уровню) — те же, что в
 * ленте сайта, и меняются вслед за ней. Итоги недели уходят в канал отдельным сообщением.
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

export async function call<T>(method: string, body: FormData | Record<string, unknown>, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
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

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const utcDay = (d: Date) => d.toISOString().slice(0, 10)

export const publicUrl = (path: string) => `${env.FRONTEND_URL.replace(/\/+$/, '')}${path}`

/** «18 повторений», «5 минут». */
function amount(n: number, measurement: string): string {
  const unit = measurement === 'MINUTES'
    ? plural(n, 'минута', 'минуты', 'минут')
    : plural(n, 'повторение', 'повторения', 'повторений')
  return `${n} ${unit}`
}

/** Имя человека — ссылкой на его страницу на сайте: там его аватарка, медали и все подходы. */
export function userLink(userId: number, fullName: string): string {
  return `<a href="${escapeHtml(publicUrl(`/users/${userId}`))}">${escapeHtml(fullName.trim() || 'Участник')}</a>`
}

/** «Подтягивания — 18 повторений»; у «Разного» — «Разное: планка — 3 подхода по 20». */
export function resultLine(set: Pick<SetForPost, 'exercise' | 'repetitions' | 'freeName' | 'freeResult'>): string {
  const exercise = escapeHtml(set.exercise.name)
  if (set.exercise.measurement === 'FREE') {
    const what = escapeHtml(set.freeName ?? '')
    return set.freeResult ? `${exercise}: ${what} — ${escapeHtml(set.freeResult)}` : `${exercise}: ${what}`
  }
  return `${exercise} — ${amount(set.repetitions, set.exercise.measurement)}`
}

/**
 * Отметки подхода — те же, что на карточке в ленте, и теми же словами. Цвета, которым они
 * различаются на сайте, в подписи нет, поэтому у главных отметок значок.
 *
 * Каждая отметка — своей строкой. Одной строкой через «·» они не влезали в ширину поста, и
 * Telegram переносил их где придётся, разрывая отметку посередине.
 */
function marksLines(marks: SetMarks): string[] {
  const lines: string[] = []
  if (marks.weekBest) lines.push('⭐ лучший за неделю')
  if (marks.record === 'new') lines.push('🔥 новый личный рекорд')
  if (marks.record === 'repeat') lines.push('🔁 повтор личного рекорда')
  if (marks.gain !== null) lines.push(`${marks.gain > 0 ? `+${marks.gain}` : marks.gain} к уровню ${marks.level}`)
  if (marks.setsThatDay > 1) lines.push(`подходов в этот день: ${marks.setsThatDay}`)
  return lines
}

/**
 * «Анатолий (@solo)» / «Подтягивания — 18 повторений» / «⭐ лучший за неделю» / «+2 к уровню 16».
 *
 * Сначала кто, потом что: в канале все посты от одного бота, и первая строка — единственное,
 * что отличает один подход от другого в списке чатов.
 */
export function setCaption(set: SetForPost, handle: string | null, watchUrl: string | null, marks: SetMarks): string {
  const who = userLink(set.user.id, set.user.fullName)

  const lines = [
    handle ? `${who} (@${handle})` : who,
    `<b>${resultLine(set)}</b>`,
  ]
  // Записанный задним числом подход — с датой, иначе вчерашний результат читается как сегодняшний.
  if (utcDay(set.performedOn) !== utcDay(set.createdAt)) lines.push(`за ${dayLabel(set.performedOn)}`)
  lines.push(...marksLines(marks))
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
  const marks    = (await setMarks(prisma, [set])).get(set.id)!
  // Подпись считается в момент отправки, а ролик грузится минутами. Если за это время человек
  // записал ещё подход, отметки успеют устареть — их поправит пересчёт, который этот подход
  // поставил в очередь следом.
  let caption    = setCaption(set, handle, null, marks)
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
      ...(i === 0 ? { caption, parse_mode: 'HTML' } : {}),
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
    form.append('caption', caption)
    form.append('photo', new Blob([await readFile(path)], { type: 'image/jpeg' }), fileName)
    message = await call<TgMessage>('sendPhoto', form, UPLOAD_TIMEOUT_MS)
    outcome = 'photo'
  } else {
    const video = await videoForPost(path, set.videoDurationSec)
    if ('path' in video) {
      kind = 'video'
      form.append('caption', caption)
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
      caption = setCaption(set, handle, publicUrl(set.videoUrl), marks)
      form.append('caption', caption)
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
    data:  {
      telegramChatId: chatId, telegramMessageId: message.message_id, telegramAlbumIds: albumIds,
      telegramPostKind: kind, telegramCaption: caption,
    },
  })
  if (saved.count === 0) {
    return `posted and ${await removePost(chatId, [message.message_id, ...albumIds])}: set was deleted meanwhile`
  }

  return `posted ${outcome} as message ${message.message_id}`
}

/**
 * Переписывает подписи постов по нынешнему состоянию подходов: после переноса в другое
 * упражнение — название, после любой перемены в подходах человека — отметки.
 *
 * Отметки поста зависят от других подходов того же человека: более сильный подход той же
 * недели забирает «лучший за неделю», удалённый — возвращает, записанный задним числом меняет
 * рекорд и уровень у всех следующих. Поэтому пересчитываются подписи всех постов, которые
 * перемена могла задеть, а правятся только те, где подпись действительно стала другой: иначе
 * каждый новый подход оборачивался бы в Telegram десятком пустых правок.
 */
export async function refreshPosts(prisma: PrismaClient, where: Prisma.WorkoutSetWhereInput): Promise<string> {
  // Поста ещё нет — значит, он выйдет позже и сразу с нынешней подписью: публикация читает
  // подход в момент отправки.
  const sets = await prisma.workoutSet.findMany({
    where:   { ...where, deletedAt: null, telegramChatId: { not: null }, telegramMessageId: { not: null } },
    orderBy: { id: 'asc' },
    ...SET_FOR_POST,
  })
  if (sets.length === 0) return 'skipped: nothing posted'

  const marks   = await setMarks(prisma, sets)
  const handles = new Map<number, string | null>()
  const edited: string[] = []
  for (const set of sets) {
    if (!handles.has(set.userId)) handles.set(set.userId, await telegramHandle(prisma, set.user))
    const watchUrl = set.telegramPostKind === 'frame' ? publicUrl(set.videoUrl) : null
    const caption  = setCaption(set, handles.get(set.userId)!, watchUrl, marks.get(set.id)!)
    if (caption !== set.telegramCaption) edited.push(`set ${set.id}: ${await editCaption(prisma, set, caption)}`)
  }
  return edited.length > 0 ? edited.join('; ') : `${sets.length} unchanged`
}

/** Правит подпись одного поста и запоминает, какой она стала. */
async function editCaption(prisma: PrismaClient, set: SetForPost, caption: string): Promise<string> {
  let outcome = 'caption updated'
  try {
    await call('editMessageCaption', {
      chat_id:    set.telegramChatId,
      message_id: set.telegramMessageId,
      caption,
      parse_mode: 'HTML',
    })
  } catch (err) {
    if (err instanceof TelegramError && /message to edit not found/i.test(err.message)) {
      // Пост убрали в канале руками — помнить его незачем.
      await prisma.workoutSet.updateMany({
        where: { id: set.id },
        data:  { telegramChatId: null, telegramMessageId: null, telegramAlbumIds: [], telegramCaption: null },
      })
      return 'post was deleted in the channel'
    }
    // Подпись в канале уже такая: у постов, вышедших до того, как подпись стали запоминать,
    // её знает только Telegram.
    if (!(err instanceof TelegramError && /message is not modified/i.test(err.message))) throw err
    outcome = 'caption unchanged'
  }
  // updateMany, а не update: подход могли удалить, пока шла правка, — и это не ошибка правки.
  await prisma.workoutSet.updateMany({ where: { id: set.id }, data: { telegramCaption: caption } })
  return outcome
}

/**
 * Меняет ролик в уже выложенном посте, когда переделали сам файл подхода, — так HDR-ролики
 * переводились в обычный цвет (scripts/convert-hdr-videos.ts). Пост остаётся на месте, с
 * реакциями и комментариями.
 */
export async function replacePostVideo(prisma: PrismaClient, setId: number): Promise<string> {
  const set = await prisma.workoutSet.findUnique({ where: { id: setId }, ...SET_FOR_POST })
  if (!set || set.deletedAt || set.videoDeletedAt || !set.videoUrl) return 'skipped: set is gone'
  if (!set.telegramChatId || !set.telegramMessageId || set.telegramPostKind !== 'video') return 'skipped: no video post'

  const fileName = set.videoUrl.split('/').pop()!
  const path     = videoFilePath(fileName)
  const video    = await videoForPost(path, set.videoDurationSec)
  if (!('path' in video)) return `skipped: ${video.reason}`

  // Подпись передаём заново: без неё Telegram оставил бы новый ролик без подписи.
  const marks   = (await setMarks(prisma, [set])).get(set.id)!
  const caption = setCaption(set, await telegramHandle(prisma, set.user), null, marks)
  const thumb   = await extractFrame(path, (set.videoDurationSec ?? 0) / 2, THUMB_MAX_SIDE).catch(() => null)
  try {
    const size = await probeVideoDimensions(video.path)
    const form = new FormData()
    form.append('chat_id', set.telegramChatId)
    form.append('message_id', String(set.telegramMessageId))
    form.append('media', JSON.stringify({
      type: 'video', media: 'attach://video', caption, parse_mode: 'HTML', supports_streaming: true,
      ...(set.videoDurationSec ? { duration: set.videoDurationSec } : {}),
      ...(size ?? {}),
      ...(thumb ? { thumbnail: 'attach://thumb' } : {}),
    }))
    form.append('video', new Blob([await readFile(video.path)], { type: 'video/mp4' }), fileName)
    if (thumb) form.append('thumb', new Blob([await readFile(thumb)], { type: 'image/jpeg' }), 'thumb.jpg')
    await call('editMessageMedia', form, UPLOAD_TIMEOUT_MS)
  } finally {
    if (video.temp) await unlink(video.path).catch(() => {})
    if (thumb) await unlink(thumb).catch(() => {})
  }
  await prisma.workoutSet.updateMany({ where: { id: set.id }, data: { telegramCaption: caption } })
  return `video replaced in message ${set.telegramMessageId}${video.note}`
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
// Итоги недели
// ---------------------------------------------------------------------------

/** Значки наград — те же, что на сайте (FrontendServer/src/lib/awards.ts). */
const MEDAL_ICON: Record<string, string> = { GOLD: '🥇', SILVER: '🥈', BRONZE: '🥉' }

/** Кубок называем словами: в группе нет разбора рядом, и «🏆 «Синие»» было бы загадкой. */
function cupLine(cup: WeekRecap['exercises'][number]['cups'][number]): string {
  const name  = escapeHtml(cup.name)
  const title = cup.category === 'CLUB'
    ? `🎖 Кубок клуба «${name}»`
    : `🏆 Кубок команды «${name}» ${cup.category === 'TEAM_PROGRESS' ? 'в прогрессе' : 'в абсолюте'}`
  return cup.score ? `${title} · ${cup.score}` : title
}

/**
 * Итоги недели одним сообщением: то же, что объявление на границе недели в ленте сайта
 * (WeekRecapBlock), и ссылка на полный разбор.
 *
 * Упражнение называется всегда, даже если оно одно: в ленте вокруг объявления подходы, а в
 * группе без названия непонятно, двадцать пять чего.
 */
export function recapText(recap: WeekRecap): string {
  const sets = recap.totals.sets
  const lines = [
    `🏁 <b>Неделя ${recap.week.label} закрыта</b>`,
    `занимались ${recap.totals.participants} чел. · ${sets} ${plural(sets, 'подход', 'подхода', 'подходов')}`,
  ]

  for (const ex of recap.exercises) {
    if (ex.medals.absolute.length === 0 && ex.medals.progress.length === 0 && ex.cups.length === 0) continue
    lines.push('', `<b>${escapeHtml(ex.exercise.name)}</b>`)
    for (const [mode, title] of [['absolute', 'Сила'], ['progress', 'Прогресс']] as const) {
      if (ex.medals[mode].length === 0) continue
      lines.push(`<i>${title}</i>`)
      for (const m of ex.medals[mode]) {
        // В «Силе» медаль взята результатом, в «Прогрессе» — приростом к своему уровню.
        const value = mode === 'progress' && !m.firstWeek
          ? `${m.gain > 0 ? '+' : ''}${m.gain} к уровню`
          : amount(m.best, ex.exercise.measurement)
        lines.push(`${MEDAL_ICON[m.type] ?? '🏅'} ${userLink(m.userId, m.displayName)} — ${value}`)
      }
    }
    for (const cup of ex.cups) lines.push(cupLine(cup))
  }

  for (const m of recap.partMatches) {
    const [a, b] = m.parts
    if (!a || !b) continue
    const score = (list: { partId: number; wins: number }[]) =>
      [a, b].map((p) => list.find((w) => w.partId === p.id)?.wins ?? 0).join(' : ')
    lines.push(
      '',
      `<b>Части клуба «${escapeHtml(m.clubName)}»</b>`,
      `«${escapeHtml(a.name)}» — «${escapeHtml(b.name)}»: Абсолют ${score(m.absolute)} · Прогресс ${score(m.progress)}`,
    )
  }

  lines.push('', `<a href="${escapeHtml(publicUrl(`/recap/${recap.week.key}`))}">Разбор недели →</a>`)
  return lines.join('\n')
}

/** Выкладывает итоги недели. Возвращает, чем кончилось, — это уходит в лог очереди. */
export async function publishWeekRecap(prisma: PrismaClient, week: string): Promise<string> {
  // Личного итога в группе нет: разбор считается ни для кого из участников.
  const recap = await getWeekRecap(prisma, week, 0)
  if (!recap) return `skipped: no such week ${week}`

  // Объявлять нечего — в ленте сайта у такой недели тоже нет блока итогов.
  const awarded = recap.exercises.some(
    (e) => e.medals.absolute.length > 0 || e.medals.progress.length > 0 || e.cups.length > 0,
  )
  if (!awarded && recap.partMatches.length === 0) return 'skipped: nothing awarded'

  const message = await call<TgMessage>('sendMessage', {
    chat_id:    env.TELEGRAM_CHANNEL_ID,
    text:       recapText(recap),
    parse_mode: 'HTML',
    // Ссылок в итогах много, и превью первой из них — страницы участника — заслонило бы сами итоги.
    link_preview_options: { is_disabled: true },
  })
  return `posted recap as message ${message.message_id}`
}

// ---------------------------------------------------------------------------
// Очередь
// ---------------------------------------------------------------------------

const EVENTS = {
  post:    'telegram.post_set',
  // Правка подписи одного поста. Новых таких событий не ставится — правку заменил пересчёт, —
  // но поставленные до него могли остаться в очереди.
  edit:    'telegram.edit_set',
  refresh: 'telegram.refresh_posts',
  remove:  'telegram.remove_post',
  recap:   'telegram.post_recap',
} as const

/** Что умеет доставлять очередь (см. jobs/outboxWorker). */
export const telegramOutboxHandlers: Record<string, (prisma: PrismaClient, payload: Prisma.JsonValue) => Promise<string>> = {
  [EVENTS.post]:    (prisma, p) => publishSet(prisma, (p as { setId: number }).setId),
  [EVENTS.edit]:    (prisma, p) => refreshPosts(prisma, { id: (p as { setId: number }).setId }),
  [EVENTS.refresh]: (prisma, p) => {
    const { userId, exerciseId, from } = p as { userId: number; exerciseId: number; from: string }
    // Перемена задевает свою неделю — «лучший за неделю», подходы за день — и всё, что после:
    // рекорд и уровень следующих подходов считаются по истории до них.
    return refreshPosts(prisma, { userId, exerciseId, performedOn: { gte: weekRange(new Date(from)).from } })
  },
  [EVENTS.remove]:  (_prisma, p) => {
    const { chatId, messageId, albumIds = [] } = p as { chatId: string; messageId: number; albumIds?: number[] }
    return removePost(chatId, [messageId, ...albumIds])
  },
  [EVENTS.recap]:   (prisma, p) => publishWeekRecap(prisma, (p as { week: string }).week),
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
 * Пересчёт подписей после перемены в подходах человека по упражнению: записал, удалил,
 * перенёс, снял администратор.
 *
 * Ставится всегда, даже если поста ещё нет. Публикация могла уже уйти со старыми отметками и
 * вот-вот записать номер поста; очередь идёт по порядку, так что пересчёт доходит после неё.
 * И даже если сам подход в группу не выкладывался: невыложенный подход тоже может забрать
 * «лучший за неделю» у выложенного.
 */
export function queuePostsRefresh(
  prisma: PrismaClient,
  log: FastifyBaseLogger,
  set: { userId: number; exerciseId: number; performedOn: Date },
): Promise<void> {
  return enqueue(prisma, log, EVENTS.refresh, {
    userId: set.userId, exerciseId: set.exerciseId, from: set.performedOn.toISOString().slice(0, 10),
  })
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

/** Во сколько итоги уходят в группу: во вторник в 06:00 по Гринвичу — это 09:00 по Москве. */
const RECAP_DELAY_MS = 6 * 60 * 60_000
const DAY_MS = 24 * 60 * 60_000

/**
 * Ставит в очередь итоги прошлой недели, когда пришло их время. Зовётся каждый час, после
 * пересчёта наград.
 *
 * Медали вручаются сразу после закрытия недели, но ещё сутки в неё можно дописать подход
 * (`weekOpenForSets`), и призёры за эти сутки могут смениться. Разбор на сайте это переживает —
 * он считается на лету, — а сообщение в группе прочитают таким, каким оно вышло. Поэтому итоги
 * уходят, когда неделя заморожена, и не ночью, а утром вторника.
 *
 * Итоги, опоздавшие больше чем на сутки, — сервер лежал или публикацию только что включили, —
 * не выкладываются: итоги позапрошлой недели читались бы в группе как свежая новость.
 */
export async function queueWeekRecap(prisma: PrismaClient, log: FastifyBaseLogger, now = new Date()): Promise<void> {
  if (!telegramEnabled()) return

  const lastWeek = new Date(now.getTime() - 7 * DAY_MS)
  if (weekOpenForSets(lastWeek, now)) return
  const postAt = weekEndsAt(lastWeek).getTime() + LATE_SET_GRACE_MS + RECAP_DELAY_MS
  if (now.getTime() < postAt || now.getTime() >= postAt + DAY_MS) return

  // Очередь и помнит, что итоги уже ушли: без этой проверки они уходили бы каждый час.
  const week = weekKey(lastWeek)
  const queued = await prisma.outboxEvent.findFirst({
    where:  { type: EVENTS.recap, payloadJson: { path: ['week'], equals: week } },
    select: { id: true },
  })
  if (!queued) await enqueue(prisma, log, EVENTS.recap, { week })
}
