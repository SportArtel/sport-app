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
  request: FastifyRequest<{ Params: { provider: string }; Querystring: { redirect_uri?: string; state?: string; client?: string } }>,
  reply: FastifyReply,
) {
  const { provider } = request.params

  if (!svc.isSupportedProvider(provider)) {
    return Errors.INVALID_PROVIDER(reply)
  }

  // Вход из приложения помечаем прямо в state: обработчик ответа провайдера по этой метке
  // поймёт, что возвращать человека надо в приложение, а не на страницу сайта.
  const state = request.query.client === 'app'
    ? svc.markStateForApp(svc.generateState())
    : svc.generateState()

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

    // Вход из приложения заканчивается не здесь. Cookie с refresh-токеном сейчас попала бы
    // в браузер, которым открывали вход, — а нужна она в приложении, и хранилища у них разные.
    // Поэтому наружу уходит разовый код, а сессию заберёт само приложение (см. `authHandoff`).
    if (svc.isAppState(state)) {
      const code = svc.createHandoff({
        accessToken, refreshTokenRaw, hint: isNew && oauthName ? oauthName : '',
      })
      return reply.redirect(`${env.APP_DEEP_LINK}?code=${code}`)
    }

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    const back = svc.isAppState(state) ? env.APP_DEEP_LINK : `${env.FRONTEND_URL}/auth`
    if (err instanceof svc.UserDeletedError)   return reply.redirect(`${back}?error=deleted`)
    if (err instanceof svc.OAuthExchangeError) return reply.redirect(`${back}?error=oauth`)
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
  const fromApp = svc.isAppState(state)

  try {
    const { user, accessToken, refreshTokenRaw, isNew, oauthName } =
      await svc.handleTelegramCallback(this, telegramData)

    if (fromApp) {
      const code = svc.createHandoff({
        accessToken, refreshTokenRaw, hint: isNew && oauthName ? oauthName : '',
      })
      return reply.redirect(`${env.APP_DEEP_LINK}?code=${code}`)
    }

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    const back = fromApp ? env.APP_DEEP_LINK : `${env.FRONTEND_URL}/auth`
    if (err instanceof svc.UserDeletedError)   return reply.redirect(`${back}?error=deleted`)
    if (err instanceof svc.OAuthExchangeError) return reply.redirect(`${back}?error=telegram`)
    throw err
  }
}

// ---------------------------------------------------------------------------
// GET /auth/handoff?code=
// ---------------------------------------------------------------------------

/**
 * Забрать сессию, оставленную входом из приложения.
 *
 * Зовёт это не приложение напрямую, а его же WebView — и в этом весь смысл. Cookie с
 * refresh-токеном ставится тому, кто сделал запрос, поэтому поставить её надо изнутри
 * страницы: тогда дальше всё работает ровно как в браузере, без второго механизма
 * обновления токена и без ключей, живущих в нативном хранилище.
 *
 * Код одноразовый и живёт две минуты. Не подошёл — человек просто входит заново.
 */
export async function authHandoff(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: { code?: string } }>,
  reply: FastifyReply,
) {
  const session = request.query.code ? svc.takeHandoff(request.query.code) : null
  if (!session) return reply.redirect(`${env.FRONTEND_URL}/auth?error=oauth`)

  svc.setRefreshCookie(this, reply, session.refreshTokenRaw)

  const params = new URLSearchParams({ token: session.accessToken })
  if (session.hint) params.set('hint', session.hint)
  return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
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
