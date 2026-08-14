import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { getLatestRecap, getRecap } from './recap.controller.js'

export default async function recapRoutes(app: FastifyInstance) {
  const pre = '/api/v1/recap'

  // Объявлен раньше `/:week`, иначе «latest» разбирался бы как ключ недели.
  app.get(`${pre}/latest`, {
    schema: { tags: ['recap'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getLatestRecap.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/:week`, {
    schema: { tags: ['recap'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getRecap.bind(app) as RouteHandlerMethod,
  })
}
