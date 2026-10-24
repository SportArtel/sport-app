import { createHmac, timingSafeEqual } from 'crypto'
import type { FastifyBaseLogger } from 'fastify'
import type { Prisma, PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { TelegramError, call, escapeHtml, publicUrl, resultLine, telegramEnabled, userLink } from './telegram.service.js'

/**
 * Отклики из группы — реакции и комментарии под постами подходов — личным сообщением автору.
 *
 * Пост выкладывает бот, и Telegram считает автором его: сердечко в списке чатов и уведомление
 * об ответе достаются боту, а человек, чей это подход, о них не узнаёт. Пока видео выкладывали
 * руками, эти сердечки и были наградой за выложенный подход. Теперь бот видит реакции и ответы
 * под своими постами (реакции — только пока он администратор группы) и пересказывает их автору
 * в личке.
 *
 * Первым написать человеку бот не может: Telegram пускает его только в чат, который человек
 * открыл сам кнопкой «Запустить». Поэтому подключение начинается на сайте: кнопка в профиле
 * открывает бота со ссылкой, по которой он узнаёт, кто пришёл. Вошедших на сайт через Telegram
 * бот узнаёт и без ссылки — по номеру аккаунта. Отказаться можно в любой момент: /stop или
 * «Остановить бота» в Telegram.
 *
 * Сообщения автору уходят через ту же очередь, что и посты (jobs/outboxWorker): Telegram бывает
 * недоступен, а на всплеск сообщений в один чат просит подождать.
 */

type TgUser = { id: number; is_bot: boolean; first_name: string; last_name?: string }
type TgChat = { id: number; type: string; title?: string; username?: string }
type TgReaction = { type: 'emoji'; emoji: string } | { type: 'custom_emoji'; custom_emoji_id: string } | { type: 'paid' }

type TgMessage = {
  message_id: number
  chat: TgChat
  from?: TgUser
  text?: string
  caption?: string
  sticker?: { emoji?: string }
  photo?: unknown
  video?: unknown
  video_note?: unknown
  voice?: unknown
  animation?: unknown
  audio?: unknown
  document?: unknown
  reply_to_message?: { message_id: number }
}

/** Событие из getUpdates — в той части, которую мы разбираем. */
export type TgUpdate = {
  update_id: number
  message?: TgMessage
  message_reaction?: {
    chat: TgChat
    message_id: number
    user?: TgUser
    /** Вместо user, если реакцию поставили от имени группы или канала. */
    actor_chat?: TgChat
    old_reaction: TgReaction[]
    new_reaction: TgReaction[]
  }
  my_chat_member?: { chat: TgChat; new_chat_member: { status: string } }
}

/** Какие события просим у Telegram. Реакции без явной просьбы он не присылает. */
export const ALLOWED_UPDATES = ['message', 'message_reaction', 'my_chat_member']

/** Длинный комментарий в пересказе обрезаем: целиком он есть по ссылке. */
const MAX_COMMENT = 600

// ---------------------------------------------------------------------------
// Бот
// ---------------------------------------------------------------------------

/**
 * Описание — первое, что человек видит в пустом чате с ботом, до «Запустить». Поэтому оно
 * говорит, зачем бот и что нажать. Тексты живут здесь, а не в @BotFather: правка там
 * перезапишется при следующем запуске сайта.
 */
const BOT_DESCRIPTION =
  'Пишу вам, когда под постами ваших подходов в группе ставят реакции или оставляют ' +
  'комментарии. Посты выкладываю я, поэтому Telegram сообщает о них мне, а не вам.\n\n' +
  'Нажмите «Запустить», чтобы подключиться. Отключить можно в любой момент командой /stop.'
const BOT_SHORT_DESCRIPTION = 'Реакции и комментарии к вашим подходам из группы — личным сообщением.'
const BOT_COMMANDS = [
  { command: 'start', description: 'Получать реакции и комментарии' },
  { command: 'stop',  description: 'Больше не присылать' },
]

/** Имя бота для ссылки подключения. Узнаём у Telegram при запуске сайта. */
let botUsername: string | null = null

export const botReady = () => botUsername !== null

/**
 * Готовит бота к разговору с участниками: узнаёт своё имя, задаёт описание и меню команд,
 * проверяет, что он администратор группы.
 */
export async function prepareBot(log: FastifyBaseLogger): Promise<void> {
  const me = await call<{ id: number; username?: string }>('getMe', {})
  botUsername = me.username ?? null

  await call('setMyDescription', { description: BOT_DESCRIPTION })
  await call('setMyShortDescription', { short_description: BOT_SHORT_DESCRIPTION })
  // Только в личке: в группе /start и /stop бота путались бы с командами других ботов.
  await call('setMyCommands', { commands: BOT_COMMANDS, scope: { type: 'all_private_chats' } })

  const member = await call<{ status: string }>('getChatMember', { chat_id: env.TELEGRAM_CHANNEL_ID, user_id: me.id })
  if (member.status !== 'administrator' && member.status !== 'creator') {
    log.warn({ status: member.status }, 'Telegram bot is not an admin of the group: reactions will not arrive')
  }
}

/**
 * Подключён ли бот у человека и ссылка, чтобы подключить. null — публикация в Telegram
 * выключена, и подключать нечего.
 */
export function telegramNotifyStatus(user: { id: number; telegramNotifyChatId: string | null }) {
  if (!telegramEnabled()) return null
  return {
    connected:  user.telegramNotifyChatId !== null,
    // Пока сайт после запуска не дозвонился до Telegram, имени бота нет, а с ним и ссылки.
    connectUrl: botUsername ? `https://t.me/${botUsername}?start=${startToken(user.id)}` : null,
  }
}

/**
 * Ссылка подключения несёт номер человека на сайте с подписью: без подписи любой, подставив
 * чужой номер, получал бы чужие отклики. Подпись — ключом сайта, поэтому хранить ничего не
 * нужно, а подделать её нельзя.
 */
function startToken(userId: number): string {
  return `${userId}_${signature(userId)}`
}

function signature(userId: number): string {
  return createHmac('sha256', env.JWT_SECRET).update(`telegram-notify:${userId}`).digest('base64url').slice(0, 24)
}

/** Номер человека из ссылки подключения, если подпись верна. */
function userIdFromToken(token: string): number | null {
  const match = /^(\d+)_([\w-]+)$/.exec(token)
  if (!match) return null
  const userId   = Number(match[1])
  const expected = Buffer.from(signature(userId))
  const given    = Buffer.from(match[2])
  return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null
}

// ---------------------------------------------------------------------------
// События от Telegram
// ---------------------------------------------------------------------------

/** Разбирает одно событие из getUpdates (см. jobs/telegramUpdates). */
export async function handleUpdate(prisma: PrismaClient, log: FastifyBaseLogger, update: TgUpdate): Promise<void> {
  if (update.message_reaction) return onReaction(prisma, log, update.message_reaction)
  if (update.my_chat_member) return onBotStatus(prisma, log, update.my_chat_member)

  const message = update.message
  if (!message) return
  if (message.chat.type === 'private') return onPrivateMessage(prisma, log, message)
  // Ответ на пост — это и есть комментарий: веток обсуждения у группы нет.
  if (message.reply_to_message) return onReply(prisma, log, message, message.reply_to_message.message_id)
}

/**
 * Реакция под постом. Пишем только о поставленной: снятую автор бы и не заметил, а «Иван
 * убрал ❤️» читалось бы как упрёк.
 */
async function onReaction(
  prisma: PrismaClient,
  log: FastifyBaseLogger,
  r: NonNullable<TgUpdate['message_reaction']>,
): Promise<void> {
  const before = r.old_reaction.map(reactionKey)
  const added  = r.new_reaction.filter((x) => !before.includes(reactionKey(x)))
  const fromId = r.user?.id ?? r.actor_chat?.id
  const from   = r.user ? userName(r.user) : r.actor_chat?.title
  if (added.length === 0 || fromId === undefined || !from) return

  const owner = await connectedOwner(prisma, log, r.chat.id, r.message_id, 'reaction')
  // Свою реакцию на свой пост пересказывать незачем.
  if (!owner || owner.chatId === String(fromId)) return

  // Свои эмодзи (custom_emoji) бот в сообщении показать не может — о них скажем словом.
  const icons = added.map((x) => (x.type === 'emoji' ? x.emoji : x.type === 'paid' ? '⭐' : '')).join('')
  await queueOnce(prisma, EVENTS.reaction, {
    setId: owner.setId, fromId, from, icons, link: messageLink(r.chat, r.message_id),
  }, ['setId', 'fromId', 'icons'])
}

async function onReply(prisma: PrismaClient, log: FastifyBaseLogger, message: TgMessage, postId: number): Promise<void> {
  const author = message.from
  // Анонимный администратор пишет от имени группы, и Telegram подставляет вместо него бота.
  if (!author || author.is_bot) return

  const owner = await connectedOwner(prisma, log, message.chat.id, postId, 'comment')
  if (!owner || owner.chatId === String(author.id)) return

  await queueOnce(prisma, EVENTS.comment, {
    setId: owner.setId, messageId: message.message_id, from: userName(author),
    text: commentText(message), link: messageLink(message.chat, message.message_id),
  }, ['setId', 'messageId'])
}

/** Личка с ботом: подключение, отключение и подсказка на всё остальное. */
async function onPrivateMessage(prisma: PrismaClient, log: FastifyBaseLogger, message: TgMessage): Promise<void> {
  if (!message.from || message.from.is_bot) return
  const chatId = String(message.chat.id)
  const text   = message.text?.trim() ?? ''

  if (/^\/stop(@\w+)?$/i.test(text)) {
    await disconnect(prisma, chatId)
    log.info({ chatId }, 'Telegram notifications stopped with /stop')
    return say(chatId, STOPPED)
  }

  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/i.exec(text)
  if (start) {
    const userId = (start[1] ? userIdFromToken(start[1]) : null) ?? await telegramLoginUserId(prisma, message.from.id)
    const linked = userId !== null && (await prisma.user.updateMany({
      where: { id: userId, deletedAt: null },
      data:  { telegramNotifyChatId: chatId },
    })).count > 0
    if (linked) log.info({ userId, chatId }, 'Telegram notifications connected')
    return say(chatId, linked ? await connectedText(prisma, userId) : unknownText())
  }

  const connected = await prisma.user.count({ where: { telegramNotifyChatId: chatId } })
  return say(chatId, connected > 0 ? HELP : unknownText())
}

/**
 * Человек остановил или заблокировал бота — писать ему больше нельзя. В группе то же событие
 * значит, что бота разжаловали или убрали: тогда реакции перестанут приходить, и это должно
 * быть видно в логе.
 */
async function onBotStatus(
  prisma: PrismaClient,
  log: FastifyBaseLogger,
  u: NonNullable<TgUpdate['my_chat_member']>,
): Promise<void> {
  const status = u.new_chat_member.status
  if (u.chat.type !== 'private') {
    const fine = status === 'administrator' || status === 'creator'
    log[fine ? 'info' : 'warn']({ chatId: u.chat.id, status }, 'Telegram bot status in a group changed')
    return
  }
  if (status !== 'kicked') return
  await disconnect(prisma, String(u.chat.id))
  log.info({ chatId: u.chat.id }, 'Telegram notifications stopped: the bot was blocked')
}

/**
 * Ответ на подключение называет аккаунт на сайте. Аккаунтов у человека бывает несколько:
 * скажем, вход через Google, которым он записывает подходы, и забытый вход через Telegram. На
 * «Запустить» без ссылки с сайта бот узнаёт второй — и человек ждал бы откликов, которые на
 * этот аккаунт не придут. Поэтому, если постов этого аккаунта в группе нет, бот так и говорит.
 */
async function connectedText(prisma: PrismaClient, userId: number): Promise<string> {
  const [user, posts] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true } }),
    prisma.workoutSet.count({ where: { userId, deletedAt: null, telegramMessageId: { not: null } } }),
  ])
  const noPosts = posts > 0 ? '' :
    '\n\nТолько постов с подходами этого аккаунта в группе пока нет. Если вы записываете ' +
    'подходы, войдя на сайт по-другому — например, через Google, — откройте профиль под тем ' +
    `входом и нажмите там «Подключить бота». <a href="${escapeHtml(publicUrl('/profile'))}">Открыть профиль</a>`
  return `Готово! Подключил ваш аккаунт на сайте — ${userLink(userId, user.fullName)}. Теперь буду ` +
    'писать сюда, когда под постами ваших подходов в группе ставят реакции или оставляют ' +
    `комментарии.${noPosts}\n\nНе нужно — отправьте /stop.`
}
const STOPPED = 'Хорошо, больше не пишу. Передумаете — отправьте /start.'
const HELP =
  'Я пишу сюда, когда под постами ваших подходов в группе ставят реакции или оставляют ' +
  'комментарии. Отключить — /stop.'
const unknownText = () =>
  'Не могу понять, кто вы на сайте. Откройте свой профиль и нажмите там «Подключить бота» — ' +
  'тогда я буду писать сюда о реакциях и комментариях под вашими постами.\n\n' +
  `<a href="${escapeHtml(publicUrl('/profile'))}">Открыть профиль</a>`

// ---------------------------------------------------------------------------
// Кто автор и куда писать
// ---------------------------------------------------------------------------

/**
 * Чей подход выложен этим сообщением группы — если автор подключил бота. Пост из нескольких
 * фото — это несколько сообщений, и отклик может прийти под любым из них.
 *
 * Отклик под постом того, кто бота не подключил, пропадает, но след о нём остаётся в логе: по
 * жалобе «бот молчит» видно, что Telegram отклик прислал и дело в подключении.
 */
async function connectedOwner(
  prisma: PrismaClient,
  log: FastifyBaseLogger,
  chatId: number,
  messageId: number,
  what: 'reaction' | 'comment',
) {
  const set = await prisma.workoutSet.findFirst({
    where: {
      telegramChatId: String(chatId),
      OR:             [{ telegramMessageId: messageId }, { telegramAlbumIds: { has: messageId } }],
      deletedAt:      null,
    },
    select: { id: true, userId: true, user: { select: { telegramNotifyChatId: true, deletedAt: true } } },
  })
  if (!set || set.user.deletedAt) return null
  const ownerChat = set.user.telegramNotifyChatId
  if (!ownerChat) {
    log.info({ setId: set.id, userId: set.userId, what }, 'Telegram feedback skipped: the set owner has not connected the bot')
    return null
  }
  return { setId: set.id, chatId: ownerChat }
}

/** Человек, который входит на сайт этим аккаунтом Telegram: его бот узнаёт и без ссылки. */
async function telegramLoginUserId(prisma: PrismaClient, telegramId: number): Promise<number | null> {
  const identity = await prisma.oauthIdentity.findUnique({
    where:  { provider_providerUserId: { provider: 'telegram', providerUserId: String(telegramId) } },
    select: { userId: true },
  })
  return identity?.userId ?? null
}

async function disconnect(prisma: PrismaClient, chatId: string): Promise<void> {
  await prisma.user.updateMany({ where: { telegramNotifyChatId: chatId }, data: { telegramNotifyChatId: null } })
}

function say(chatId: string, text: string): Promise<void> {
  return call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
}

const userName = (u: TgUser) => [u.first_name, u.last_name].filter(Boolean).join(' ')

const reactionKey = (r: TgReaction) => (r.type === 'emoji' ? r.emoji : r.type === 'custom_emoji' ? r.custom_emoji_id : r.type)

/** Ссылка на сообщение группы: у публичной — по её имени, у закрытой — по номеру, для участников. */
function messageLink(chat: TgChat, messageId: number): string {
  return chat.username
    ? `https://t.me/${chat.username}/${messageId}`
    : `https://t.me/c/${String(chat.id).replace(/^-100/, '')}/${messageId}`
}

/** Текст комментария; у стикера, фото и прочего — что это было, и подпись, если есть. */
function commentText(m: TgMessage): string {
  const kind = m.sticker ? `стикер ${m.sticker.emoji ?? ''}`.trim()
    : m.photo ? 'фото'
    : m.video ? 'видео'
    : m.video_note ? 'видеосообщение'
    : m.voice ? 'голосовое сообщение'
    : m.animation ? 'GIF'
    : m.audio ? 'аудио'
    : m.document ? 'файл'
    : ''
  const text = (m.text ?? m.caption ?? '').trim()
  const full = kind && text ? `[${kind}] ${text}` : kind ? `[${kind}]` : text || '[сообщение]'
  return full.length > MAX_COMMENT ? `${full.slice(0, MAX_COMMENT - 1)}…` : full
}

// ---------------------------------------------------------------------------
// Сообщения автору
// ---------------------------------------------------------------------------

const EVENTS = {
  reaction: 'telegram.notify_reaction',
  comment:  'telegram.notify_comment',
} as const

/**
 * Ставит сообщение автору в очередь, если о том же ещё не писали. Telegram присылает событие
 * повторно, если сайт упал, не успев его подтвердить, а реакцию можно снять и поставить снова —
 * второе сообщение о том же было бы шумом.
 */
async function queueOnce(
  prisma: PrismaClient,
  type: string,
  payload: Record<string, string | number>,
  keys: string[],
): Promise<void> {
  const seen = await prisma.outboxEvent.findFirst({
    where:  { type, AND: keys.map((key) => ({ payloadJson: { path: [key], equals: payload[key] } })) },
    select: { id: true },
  })
  if (!seen) await prisma.outboxEvent.create({ data: { type, payloadJson: payload } })
}

const SET_FOR_NOTICE = {
  select: {
    deletedAt: true, repetitions: true, freeName: true, freeResult: true,
    exercise:  { select: { name: true, measurement: true } },
    user:      { select: { telegramNotifyChatId: true } },
  },
} satisfies Prisma.WorkoutSetDefaultArgs

type SetForNotice = Prisma.WorkoutSetGetPayload<typeof SET_FOR_NOTICE>

/** «Отжимания — 23 повторения» ссылкой на сам пост или комментарий в группе. */
const postLink = (link: string, set: SetForNotice) => `<a href="${escapeHtml(link)}">«${resultLine(set)}»</a>`

/**
 * Пишет автору подхода — если он всё ещё этого ждёт: подход не удалён, бот не остановлен.
 * Возвращает, чем кончилось, — это уходит в лог очереди.
 */
async function tellOwner(prisma: PrismaClient, setId: number, text: (set: SetForNotice) => string): Promise<string> {
  const set = await prisma.workoutSet.findUnique({ where: { id: setId }, ...SET_FOR_NOTICE })
  if (!set || set.deletedAt) return 'skipped: set is gone'
  const chatId = set.user.telegramNotifyChatId
  if (!chatId) return 'skipped: the owner stopped the bot'

  try {
    await say(chatId, text(set))
  } catch (err) {
    // 403 — человек заблокировал бота или удалил аккаунт в Telegram: писать больше некуда,
    // и повторять незачем.
    if (!(err instanceof TelegramError && err.code === 403)) throw err
    await disconnect(prisma, chatId)
    return `skipped and disconnected: ${err.message}`
  }
  return 'sent to the owner'
}

type ReactionEvent = { setId: number; from: string; icons: string; link: string }
type CommentEvent  = { setId: number; from: string; text: string; link: string }

/** Что умеет доставлять очередь (см. jobs/outboxWorker). */
export const telegramFeedbackHandlers: Record<string, (prisma: PrismaClient, payload: Prisma.JsonValue) => Promise<string>> = {
  [EVENTS.reaction]: (prisma, p) => {
    const e = p as ReactionEvent
    return tellOwner(prisma, e.setId, (set) =>
      `${escapeHtml(e.from)} ставит ${e.icons ? escapeHtml(e.icons) : 'реакцию'} вашему подходу ${postLink(e.link, set)}`)
  },
  [EVENTS.comment]: (prisma, p) => {
    const e = p as CommentEvent
    return tellOwner(prisma, e.setId, (set) =>
      `${escapeHtml(e.from)} комментирует ваш подход ${postLink(e.link, set)}:\n<blockquote>${escapeHtml(e.text)}</blockquote>`)
  },
}
