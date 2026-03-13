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
} {
  const parts = [data.first_name, data.last_name].filter(Boolean)
  return {
    providerUserId: data.id,
    email:          null,
    displayName:    parts.length ? parts.join(' ') : (data.username ?? 'Telegram User'),
    avatarUrl:      data.photo_url ?? null,
  }
}

// ---------------------------------------------------------------------------
// State management (opaque nonce stored in signed cookie)
// ---------------------------------------------------------------------------

export function generateState(): string {
  return crypto.randomBytes(16).toString('hex')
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
// Dev superuser (development only)
// ---------------------------------------------------------------------------

const DEV_EMAIL = 'dev-superuser@localhost'

export async function getOrCreateDevSuperuser(
  app: FastifyInstance,
): Promise<{ user: UserRow; accessToken: string; refreshTokenRaw: string }> {
  const prisma = app.prisma

  let user = await prisma.user.findFirst({
    where: { email: DEV_EMAIL },
    include: { roles: { include: { role: true } } },
  })

  if (!user) {
    const superRole = await prisma.role.findFirst({ where: { name: 'superuser' } })
    user = await prisma.user.create({
      data: {
        email: DEV_EMAIL,
        passwordHash: '',
        fullName: 'Dev Superuser',
        ...(superRole ? { roles: { create: { roleId: superRole.id } } } : {}),
      },
      include: { roles: { include: { role: true } } },
    })
  }

  const role = user.roles[0]?.role.name ?? 'superuser'
  const accessToken = buildAccessToken(app, user, role)
  const refreshTokenRaw = await createAndStoreRefreshToken(app, user.id)

  return { user, accessToken, refreshTokenRaw }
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
