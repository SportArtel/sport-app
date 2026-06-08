import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendNoContent } from '../../common/http/reply.js'
import { COOKIE_REFRESH_TOKEN, COOKIE_OAUTH_STATE } from '../../config/constants.js'
import { env } from '../../config/env.js'
import * as repo from './auth.repo.js'
import * as svc from './auth.service.js'

// ---------------------------------------------------------------------------
// GET /auth/oauth/:provider/start
// ---------------------------------------------------------------------------

export async function oauthStart(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { provider: string }; Querystring: { redirect_uri?: string; state?: string } }>,
  reply: FastifyReply,
) {
  const { provider } = request.params

  if (!svc.isSupportedProvider(provider)) {
    return Errors.INVALID_PROVIDER(reply)
  }

  const state = svc.generateState()

  // Store state in a short-lived signed cookie so we can verify on callback
  reply.setCookie(COOKIE_OAUTH_STATE, state, {
    httpOnly: true,
    secure:   env.NODE_ENV === 'production',
    sameSite: 'lax',
    path:     '/',
    maxAge:   600,
  })

  let authUrl: string

  if (provider === 'google') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return Errors.OAUTH_PROVIDER_NOT_CONFIGURED(reply)
    }
    authUrl = svc.buildGoogleAuthUrl(state)
  } else {
    if (!env.TELEGRAM_BOT_USERNAME || !env.TELEGRAM_BOT_TOKEN) {
      return Errors.OAUTH_PROVIDER_NOT_CONFIGURED(reply)
    }
    // Telegram uses Login Widget — we return the bot username so the frontend
    // can render the widget; no server-side redirect URL needed.
    return sendOk(reply, {
      provider:    'telegram',
      botUsername: env.TELEGRAM_BOT_USERNAME,
      state,
    })
  }

  return sendOk(reply, { authUrl, state })
}

// ---------------------------------------------------------------------------
// GET /auth/oauth/google/callback
// ---------------------------------------------------------------------------

export async function googleCallback(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: { code?: string; state?: string } }>,
  reply: FastifyReply,
) {
  const { code, state } = request.query

  if (!code) return Errors.OAUTH_CODE_INVALID(reply)

  // Validate state cookie
  const cookieState = request.cookies?.[COOKIE_OAUTH_STATE]
  if (cookieState && state && cookieState !== state) {
    return Errors.OAUTH_CODE_INVALID(reply)
  }

  try {
    const { user, accessToken, refreshTokenRaw, isNew, oauthName } =
      await svc.handleOAuthCallback(this, 'google', code)

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    if (err instanceof svc.UserDeletedError)   return reply.redirect(`${env.FRONTEND_URL}/auth?error=deleted`)
    if (err instanceof svc.OAuthExchangeError) return reply.redirect(`${env.FRONTEND_URL}/auth?error=oauth`)
    throw err
  }
}

// ---------------------------------------------------------------------------
// GET /auth/oauth/telegram/callback
// Telegram Login Widget redirects here with data as query params
// ---------------------------------------------------------------------------

export async function telegramCallback(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: Record<string, string> }>,
  reply: FastifyReply,
) {
  const { state, ...telegramData } = request.query

  const cookieState = request.cookies?.[COOKIE_OAUTH_STATE]
  if (cookieState && state && cookieState !== state) {
    return reply.redirect(`${env.FRONTEND_URL}/auth?error=telegram`)
  }

  try {
    const { user, accessToken, refreshTokenRaw, isNew, oauthName } =
      await svc.handleTelegramCallback(this, telegramData)

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    if (err instanceof svc.UserDeletedError)   return reply.redirect(`${env.FRONTEND_URL}/auth?error=deleted`)
    if (err instanceof svc.OAuthExchangeError) return reply.redirect(`${env.FRONTEND_URL}/auth?error=telegram`)
    throw err
  }
}

// ---------------------------------------------------------------------------
// POST /auth/token/refresh
// ---------------------------------------------------------------------------

export async function tokenRefresh(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const rawToken = request.cookies?.[COOKIE_REFRESH_TOKEN]
  if (!rawToken) return Errors.REFRESH_INVALID(reply)

  const hash   = svc.hashToken(rawToken)
  const stored = await repo.findActiveRefreshToken(this.prisma, hash)

  if (!stored) return Errors.REFRESH_INVALID(reply)

  const user = stored.user
  if (user.deletedAt) return Errors.USER_DELETED(reply)

  const role        = user.roles[0]?.role.name ?? 'user'
  const accessToken = svc.buildAccessToken(this, user, role)

  return sendOk(reply, {
    accessToken,
    expiresInSec: env.JWT_ACCESS_TTL_SEC,
  })
}

// ---------------------------------------------------------------------------
// POST /auth/logout
// ---------------------------------------------------------------------------

export async function logout(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const rawToken = request.cookies?.[COOKIE_REFRESH_TOKEN]

  if (rawToken) {
    const hash = svc.hashToken(rawToken)
    await repo.revokeRefreshToken(this.prisma, hash)
  }

  svc.clearRefreshCookie(reply)
  return sendNoContent(reply)
}

// ---------------------------------------------------------------------------
// POST /auth/dev/login  (development only)
// ---------------------------------------------------------------------------

export async function devLogin(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { email: string } }>,
  reply: FastifyReply,
) {
  if (env.NODE_ENV === 'production') return reply.status(403).send({ error: 'Forbidden' })

  const { email } = request.body ?? {}
  if (!email) return reply.status(400).send({ error: 'email is required' })

  try {
    const { accessToken, refreshTokenRaw } = await svc.devLoginByEmail(this, email)
    svc.setRefreshCookie(this, reply, refreshTokenRaw)
    return sendOk(reply, { accessToken, expiresInSec: env.JWT_ACCESS_TTL_SEC })
  } catch (err) {
    if (err instanceof svc.UserDeletedError) return Errors.USER_DELETED(reply)
    return reply.status(404).send({ error: 'User not found' })
  }
}

// ---------------------------------------------------------------------------
// GET /auth/me
// ---------------------------------------------------------------------------

export async function getMe(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const user    = await repo.findUserById(this.prisma, payload.sub)

  if (!user) return Errors.UNAUTHORIZED(reply)

  return sendOk(reply, svc.toUserDto(user, payload.role))
}
