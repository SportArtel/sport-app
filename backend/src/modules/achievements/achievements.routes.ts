import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { getMyAchievements, getTournamentAchievements } from './achievements.controller.js'

export default async function achievementsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  app.get(`${pre}/me/achievements`, {
    schema: { tags: ['achievements'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getMyAchievements.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/tournaments/:tournamentId/achievements`, {
    schema: { tags: ['achievements'] },
    handler: getTournamentAchievements.bind(app) as RouteHandlerMethod,
  })
}
