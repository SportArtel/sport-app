import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { listFeed } from './feed.controller.js'

export default async function feedRoutes(app: FastifyInstance) {
  app.get('/api/v1/feed', {
    schema: { tags: ['feed'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listFeed.bind(app) as RouteHandlerMethod,
  })
}
