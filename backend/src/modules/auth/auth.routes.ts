import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import {
  OAuthStartQuerySchema,
  OAuthCallbackQuerySchema,
  TelegramCallbackQuerySchema,
  AuthTokenResponseSchema,
  RefreshResponseSchema,
} from './auth.schemas.js'
import {
  oauthStart,
  googleCallback,
  telegramCallback,
  tokenRefresh,
  logout,
  getMe,
  devLogin,
} from './auth.controller.js'

export default async function authRoutes(app: FastifyInstance) {
  const prefix = '/api/v1/auth'

  // GET /auth/oauth/:provider/start
  app.get(`${prefix}/oauth/:provider/start`, {
    schema: {
      tags:       ['auth'],
      params:     { type: 'object', properties: { provider: { type: 'string' } } },
      querystring: OAuthStartQuerySchema,
    },
    handler: oauthStart.bind(app),
  })

  // GET /auth/oauth/google/callback
  app.get(`${prefix}/oauth/google/callback`, {
    schema: {
      tags:        ['auth'],
      querystring: OAuthCallbackQuerySchema,
    },
    handler: googleCallback.bind(app),
  })

  // GET /auth/oauth/telegram/callback
  app.get(`${prefix}/oauth/telegram/callback`, {
    schema: {
      tags:        ['auth'],
      querystring: TelegramCallbackQuerySchema,
    },
    handler: telegramCallback.bind(app),
  })

  // POST /auth/token/refresh
  app.post(`${prefix}/token/refresh`, {
    schema: {
      tags:     ['auth'],
      response: { 200: RefreshResponseSchema },
    },
    handler: tokenRefresh.bind(app),
  })

  // POST /auth/logout  (authenticated)
  app.post(`${prefix}/logout`, {
    schema: {
      tags:     ['auth'],
      security: [{ bearerAuth: [] }],
    },
    preHandler: requireAuth,
    handler:    logout.bind(app),
  })

  // POST /auth/dev/login  (development only — blocked in production by handler)
  app.post(`${prefix}/dev/login`, {
    schema: { tags: ['auth'] },
    handler: devLogin.bind(app),
  })

  // GET /auth/me  (authenticated)
  app.get(`${prefix}/me`, {
    schema: {
      tags:     ['auth'],
      security: [{ bearerAuth: [] }],
    },
    preHandler: requireAuth,
    handler:    getMe.bind(app),
  })
}
