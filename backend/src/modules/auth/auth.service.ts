import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { env } from '../../config/env.js'
import { COOKIE_REFRESH_TOKEN } from '../../config/constants.js'
import type { JwtPayload } from '../../common/auth/jwt.js'
import * as repo from './auth.repo.js'
import type { UserRow } from './auth.repo.js'

// ---------------------------------------------------------------------------
// Provider config
// ---------------------------------------------------------------------------

export const SUPPORTED_PROVIDERS = ['google', 'telegram'] as const
export type OAuthProvider = (typeof SUPPORTED_PROVIDERS)[number]

export function isSupportedProvider(p: string): p is OAuthProvider {
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(p)
}

// ---------------------------------------------------------------------------
// Google OAuth
// ---------------------------------------------------------------------------

const GOOGLE_AUTH_URL  = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO  = 'https://www.googleapis.com/oauth2/v3/userinfo'

export function buildGoogleAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id:     env.GOOGLE_CLIENT_ID,
    redirect_uri:  env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope:         'openid email profile',
    state,
    access_type:   'online',
  })
  return `${GOOGLE_AUTH_URL}?${params.toString()}`
}

async function exchangeGoogleCode(code: string): Promise<{
  providerUserId: string
  email: string | null
  displayName: string
  avatarUrl: string | null
}> {
  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id:     env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri:  env.GOOGLE_REDIRECT_URI,
      grant_type:    'authorization_code',
    }),
  })

  if (!tokenRes.ok) {
    throw new OAuthExchangeError('Google token exchange failed')
  }

  const tokens = (await tokenRes.json()) as { access_token: string }

  const infoRes = await fetch(GOOGLE_USERINFO, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })

  if (!infoRes.ok) {
    throw new OAuthExchangeError('Google userinfo fetch failed')
  }

  const info = (await infoRes.json()) as {
    sub: string
    email?: string
    name?: string
    picture?: string
  }

  return {
    providerUserId: info.sub,
    email:          info.email ?? null,
    displayName:    info.name ?? 'Google User',
    avatarUrl:      info.picture ?? null,
  }
}

// ---------------------------------------------------------------------------
// Telegram Login Widget
// ---------------------------------------------------------------------------

export function verifyTelegramAuth(data: Record<string, string>): boolean {
  if (!env.TELEGRAM_BOT_TOKEN) return false

  const { hash, ...rest } = data
  if (!hash) return false

  // Check auth_date freshness (max 1 day)
  const authDate = parseInt(rest.auth_date ?? '0', 10)
  if (Date.now() / 1000 - authDate > 86400) return false

  const checkString = Object.keys(rest)
    .sort()
    .map((k) => `${k}=${rest[k]}`)
    .join('\n')

  const secretKey = crypto
    .createHash('sha256')
    .update(env.TELEGRAM_BOT_TOKEN)
    .digest()

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(checkString)
    .digest('hex')

  return expectedHash === hash
}

function parseTelegramData(data: Record<string, string>): {
  providerUserId: string
  email: null
  displayName: string
  avatarUrl: string | null
  telegramUsername: string | null
} {
  const parts = [data.first_name, data.last_name].filter(Boolean)
  return {
    providerUserId:   data.id,
    email:            null,
    displayName:      parts.length ? parts.join(' ') : (data.username ?? 'Telegram User'),
    avatarUrl:        data.photo_url ?? null,
    // Ник подписывает видео человека в телеграм-канале (см. telegram.service).
    telegramUsername: data.username ?? null,
  }
}

// ---------------------------------------------------------------------------
// State management (opaque nonce stored in signed cookie)
// ---------------------------------------------------------------------------

export function generateState(): string {
  return crypto.randomBytes(16).toString('hex')
}

// ---------------------------------------------------------------------------
// Вход из android-приложения
// ---------------------------------------------------------------------------

/**
 * Вход, начатый в приложении, помечается прямо в state.
 *
 * Метка едет к провайдеру и возвращается от него нетронутой — другого способа узнать в
 * обработчике ответа, куда возвращать человека, нет: ответ приходит в браузер, а начинали
 * вход в приложении, и общей у них не будет даже cookie.
 *
 * В той же метке едет challenge — отпечаток секрета, который приложение держит у себя
 * (PKCE, RFC 7636). Ссылку `org.duckdns.sportapp://auth?code=…` может перехватить любое
 * приложение, объявившее ту же схему, а обменять код на сессию сможет только владелец секрета.
 */
const APP_STATE_PREFIX = 'app.'
/** SHA-256 в base64url без хвоста `=` — ровно 43 знака. */
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/

export function isValidChallenge(challenge: string | undefined): challenge is string {
  return !!challenge && CHALLENGE_RE.test(challenge)
}

export function generateAppState(challenge: string): string {
  return `${APP_STATE_PREFIX}${challenge}.${generateState()}`
}

/** challenge входа из приложения; null — вход начат на сайте. */
export function appChallengeOf(state?: string): string | null {
  if (!state?.startsWith(APP_STATE_PREFIX)) return null
  const challenge = state.slice(APP_STATE_PREFIX.length).split('.')[0]
  return CHALLENGE_RE.test(challenge) ? challenge : null
}

/**
 * Сессия, ожидающая, когда приложение её заберёт.
 *
 * Вход заканчивается в браузере, а нужен в приложении, и переслать токены ссылкой нельзя:
 * ссылка осядет в истории браузера вместе с ключами от аккаунта. Поэтому наружу уходит разовый
 * код на две минуты, а токены остаются здесь и отдаются один раз — по запросу самого приложения.
 *
 * Хранится в памяти процесса намеренно. Запись живёт минуты: человек в этот момент стоит перед
 * экраном и при перезапуске сервера просто войдёт ещё раз, а таблица в базе ради двух минут —
 * это миграция, чистильщик и ещё одно место, где лежат ключи.
 */
type Handoff = {
  accessToken: string
  refreshTokenRaw: string
  hint: string
  challenge: string
  expiresAt: number
}

const handoffs = new Map<string, Handoff>()
const HANDOFF_TTL_MS = 2 * 60 * 1000

export function createHandoff(data: Omit<Handoff, 'expiresAt'>): string {
  // Заодно выметаем просроченные: таймер ради пары записей не нужен, а вход — единственный
  // момент, когда сюда вообще заглядывают.
  const now = Date.now()
  for (const [key, value] of handoffs) if (value.expiresAt <= now) handoffs.delete(key)

  const code = crypto.randomBytes(32).toString('hex')
  handoffs.set(code, { ...data, expiresAt: now + HANDOFF_TTL_MS })
  return code
}

/**
 * Отдаёт сессию и тут же забывает её. Код сгорает при любом исходе, в том числе при неверном
 * verifier: иначе к перехваченному коду можно было бы подбирать секрет.
 */
export function takeHandoff(code: string, verifier: string): Handoff | null {
  const found = handoffs.get(code)
  if (!found) return null
  handoffs.delete(code)
  if (found.expiresAt <= Date.now()) return null
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  return challenge === found.challenge ? found : null
}

// ---------------------------------------------------------------------------
// Core: handle OAuth callback → upsert user → issue tokens
// ---------------------------------------------------------------------------

export class OAuthExchangeError extends Error {}
export class UserDeletedError   extends Error {}

export async function handleOAuthCallback(
  app: FastifyInstance,
  provider: OAuthProvider,
  code: string,
): Promise<{ user: UserRow; accessToken: string; refreshTokenRaw: string; isNew: boolean; oauthName: string }> {
  let identity: {
    providerUserId: string
    email: string | null
    displayName: string
    avatarUrl: string | null
  }

  if (provider === 'google') {
    identity = await exchangeGoogleCode(code)
  } else {
    throw new OAuthExchangeError('Use handleTelegramCallback for Telegram')
  }

  return _issueTokensForIdentity(app, provider, identity)
}

export async function handleTelegramCallback(
  app: FastifyInstance,
  data: Record<string, string>,
): Promise<{ user: UserRow; accessToken: string; refreshTokenRaw: string; isNew: boolean; oauthName: string }> {
  if (!verifyTelegramAuth(data)) {
    throw new OAuthExchangeError('Invalid Telegram signature')
  }
  const identity = parseTelegramData(data)
  return _issueTokensForIdentity(app, 'telegram', identity)
}

async function _issueTokensForIdentity(
  app: FastifyInstance,
  provider: OAuthProvider,
  identity: {
    providerUserId: string
    email: string | null
    displayName: string
    avatarUrl: string | null
    telegramUsername?: string | null
  },
): Promise<{ user: UserRow; accessToken: string; refreshTokenRaw: string; isNew: boolean; oauthName: string }> {
  const { user, isNew } = await repo.upsertUserFromOAuth(app.prisma, { provider, ...identity })

  if (user.deletedAt) throw new UserDeletedError()

  const role = user.roles[0]?.role.name ?? 'user'
  const accessToken = buildAccessToken(app, user, role)
  const refreshTokenRaw = await createAndStoreRefreshToken(app, user.id)

  return { user, accessToken, refreshTokenRaw, isNew, oauthName: identity.displayName }
}

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------

export function buildAccessToken(
  app: FastifyInstance,
  user: UserRow,
  role: string,
): string {
  const payload: JwtPayload = {
    sub:       user.id,
    role,
    deletedAt: user.deletedAt?.toISOString() ?? null,
    bannedAt:  user.bannedAt?.toISOString() ?? null,
  }
  return app.jwt.sign(payload, { expiresIn: env.JWT_ACCESS_TTL_SEC })
}

export async function createAndStoreRefreshToken(
  app: FastifyInstance,
  userId: number,
): Promise<string> {
  const raw  = crypto.randomBytes(40).toString('hex')
  const hash = crypto.createHash('sha256').update(raw).digest('hex')

  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SEC * 1000)

  await repo.createRefreshToken(app.prisma, {
    userId,
    tokenHash: hash,
    expiresAt,
    userAgent: null,
    ip:        null,
  })

  return raw
}

/**
 * Срок refresh-токена скользящий: месяц считается от последнего захода, а не от входа.
 *
 * Раньше токен жил ровно 30 дней со входа и не продлевался — через месяц выкидывало и того, кто
 * заходит каждый день: на сайте его уводило на вход, а в приложении подход вставал с «сессия
 * истекла». Теперь кто заходит хоть раз в месяц, не разлогинится никогда, а брошенная сессия
 * (потерянный телефон, чужой компьютер) всё равно истечёт через месяц тишины.
 *
 * Продлеваем не чаще раза в сутки: токен обновляется каждые 15 минут, и писать в базу на каждое
 * обновление незачем. Сайту продлеваем и cookie — иначе браузер выбросил бы её через месяц после
 * входа, сколько бы ни продлевалась запись в базе. Приложение хранит токен у себя, ему хватает базы.
 */
const RENEW_AT_MOST_EVERY_MS = 24 * 60 * 60 * 1000

export async function renewRefreshToken(
  app: FastifyInstance,
  reply: import('fastify').FastifyReply,
  stored: { id: number; expiresAt: Date },
  rawToken: string,
  viaCookie: boolean,
): Promise<void> {
  const term = env.JWT_REFRESH_TTL_SEC * 1000
  const now = Date.now()
  if (stored.expiresAt.getTime() > now + term - RENEW_AT_MOST_EVERY_MS) return
  await repo.extendRefreshToken(app.prisma, stored.id, new Date(now + term))
  if (viaCookie) setRefreshCookie(app, reply, rawToken)
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex')
}

// ---------------------------------------------------------------------------
// Cookie helpers
// ---------------------------------------------------------------------------

export function setRefreshCookie(
  app: FastifyInstance,
  reply: import('fastify').FastifyReply,
  rawToken: string,
): void {
  reply.setCookie(COOKIE_REFRESH_TOKEN, rawToken, {
    httpOnly: true,
    secure:   env.NODE_ENV === 'production',
    sameSite: 'lax',
    path:     '/api/v1/auth',
    maxAge:   env.JWT_REFRESH_TTL_SEC,
  })
}

export function clearRefreshCookie(
  reply: import('fastify').FastifyReply,
): void {
  reply.clearCookie(COOKIE_REFRESH_TOKEN, { path: '/api/v1/auth' })
}

// ---------------------------------------------------------------------------
// User DTO
// ---------------------------------------------------------------------------

export function toUserDto(user: UserRow, role: string) {
  return {
    id:          user.id,
    role,
    deletedAt:   user.deletedAt?.toISOString() ?? null,
    displayName: user.fullName,
    avatarUrl:   user.avatarUrl,
  }
}
