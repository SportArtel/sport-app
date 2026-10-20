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
  request: FastifyRequest<{
    Params: { provider: string }
    Querystring: { redirect_uri?: string; state?: string; client?: string; challenge?: string }
  }>,
  reply: FastifyReply,
) {
  const { provider } = request.params

  if (!svc.isSupportedProvider(provider)) {
    return Errors.INVALID_PROVIDER(reply)
  }

  // Вход из приложения: страница входа открыта в браузере поверх него и передаёт сюда метку
  // и отпечаток секрета приложения. Без отпечатка код входа отдать будет некому.
  let state: string
  if (request.query.client === 'app') {
    if (!svc.isValidChallenge(request.query.challenge)) {
      return Errors.VALIDATION_ERROR(reply, 'challenge is required for app login')
    }
    state = svc.generateAppState(request.query.challenge)
  } else {
    state = svc.generateState()
  }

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
  const challenge = svc.appChallengeOf(state)

  // Отказ на экране Google тоже приходит сюда, только без кода. Вход из приложения возвращаем
  // в приложение: иначе человек остался бы в браузере перед строкой JSON.
  if (!code) {
    return challenge ? reply.redirect(`${env.APP_DEEP_LINK}?error=oauth`) : Errors.OAUTH_CODE_INVALID(reply)
  }

  // Validate state cookie
  const cookieState = request.cookies?.[COOKIE_OAUTH_STATE]
  if (cookieState && state && cookieState !== state) {
    return challenge ? reply.redirect(`${env.APP_DEEP_LINK}?error=oauth`) : Errors.OAUTH_CODE_INVALID(reply)
  }

  try {
    const { user, accessToken, refreshTokenRaw, isNew, oauthName } =
      await svc.handleOAuthCallback(this, 'google', code)

    if (challenge) {
      return returnToApp(reply, { accessToken, refreshTokenRaw, hint: isNew ? oauthName : '', challenge })
    }

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    const back = challenge ? env.APP_DEEP_LINK : `${env.FRONTEND_URL}/auth`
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
  const challenge = svc.appChallengeOf(state)
  const back = challenge ? env.APP_DEEP_LINK : `${env.FRONTEND_URL}/auth`

  const cookieState = request.cookies?.[COOKIE_OAUTH_STATE]
  if (cookieState && state && cookieState !== state) {
    return reply.redirect(`${back}?error=telegram`)
  }

  try {
    const { user, accessToken, refreshTokenRaw, isNew, oauthName } =
      await svc.handleTelegramCallback(this, telegramData)

    if (challenge) {
      return returnToApp(reply, { accessToken, refreshTokenRaw, hint: isNew ? oauthName : '', challenge })
    }

    svc.setRefreshCookie(this, reply, refreshTokenRaw)

    const params = new URLSearchParams({ token: accessToken })
    if (isNew && oauthName) params.set('hint', oauthName)
    return reply.redirect(`${env.FRONTEND_URL}/auth/callback?${params.toString()}`)
  } catch (err) {
    if (err instanceof svc.UserDeletedError)   return reply.redirect(`${back}?error=deleted`)
    if (err instanceof svc.OAuthExchangeError) return reply.redirect(`${back}?error=telegram`)
    throw err
  }
}

/**
 * Конец входа, начатого в приложении.
 *
 * Cookie с refresh-токеном досталась бы браузеру, в котором шёл вход, а сессия нужна
 * приложению — хранилища у них разные. Поэтому наружу уходит разовый код, а токены приложение
 * заберёт само (см. `authHandoff`).
 */
function returnToApp(
  reply: FastifyReply,
  session: { accessToken: string; refreshTokenRaw: string; hint: string; challenge: string },
) {
  const code = svc.createHandoff(session)
  return reply.redirect(`${env.APP_DEEP_LINK}?code=${code}`)
}

// ---------------------------------------------------------------------------
// POST /auth/handoff  { code, verifier }
// ---------------------------------------------------------------------------

/**
 * Приложение забирает сессию по разовому коду из ссылки возврата.
 *
 * Токены уходят в теле ответа, а не в cookie: refresh-токен приложение хранит у себя и само
 * присылает его при обновлении. `hint` — имя из аккаунта провайдера для анкеты нового участника.
 */
export async function authHandoff(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { code: string; verifier: string } }>,
  reply: FastifyReply,
) {
  const session = svc.takeHandoff(request.body.code, request.body.verifier)
  if (!session) return Errors.HANDOFF_INVALID(reply)

  return sendOk(reply, {
    accessToken:  session.accessToken,
    refreshToken: session.refreshTokenRaw,
    expiresInSec: env.JWT_ACCESS_TTL_SEC,
    hint:         session.hint,
  })
}

/**
 * Refresh-токен запроса. Сайт держит его в httpOnly-cookie, приложение — у себя и присылает
 * в теле: cookie у него нет, а браузер, в котором шёл вход, давно закрыт.
 */
function refreshTokenOf(request: FastifyRequest): string | undefined {
  const fromBody = (request.body as { refreshToken?: unknown } | undefined)?.refreshToken
  return request.cookies?.[COOKIE_REFRESH_TOKEN] ?? (typeof fromBody === 'string' && fromBody ? fromBody : undefined)
}

// ---------------------------------------------------------------------------
// POST /auth/token/refresh
// ---------------------------------------------------------------------------

export async function tokenRefresh(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const rawToken = refreshTokenOf(request)
  if (!rawToken) return Errors.REFRESH_INVALID(reply)

  const hash   = svc.hashToken(rawToken)
  const stored = await repo.findActiveRefreshToken(this.prisma, hash)

  if (!stored) return Errors.REFRESH_INVALID(reply)

  const user = stored.user
  if (user.deletedAt) return Errors.USER_DELETED(reply)

  await svc.renewRefreshToken(this, reply, stored, rawToken, rawToken === request.cookies?.[COOKIE_REFRESH_TOKEN])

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
  const rawToken = refreshTokenOf(request)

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
