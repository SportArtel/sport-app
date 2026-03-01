import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { joinTournament, leaveTournament, switchTeam, listParticipations, getMyParticipation } from './participations.controller.js'

export default async function participationsRoutes(app: FastifyInstance) {
  const pre = '/api/v1/tournaments/:tournamentId'

  app.get(`${pre}/participations/me`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getMyParticipation.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/participations`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: joinTournament.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/participations/me`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: leaveTournament.bind(app) as RouteHandlerMethod,
  })

  app.patch(`${pre}/participations/me`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: switchTeam.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/participations`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listParticipations.bind(app) as RouteHandlerMethod,
  })
}
