import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { listClubs, chooseMyClub } from './clubs.controller.js'

export default async function clubsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/clubs`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listClubs.bind(app) as RouteHandlerMethod,
  })

  app.put(`${pre}/me/club`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: chooseMyClub.bind(app) as RouteHandlerMethod,
  })
}
