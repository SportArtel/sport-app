import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { getExerciseStats, listStatsExercises, getWeeklyStandings } from './stats.controller.js'

export default async function statsRoutes(app: FastifyInstance) {
  const pre = '/api/v1/stats'

  app.get(`${pre}/exercises`, {
    schema: { tags: ['stats'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listStatsExercises.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/weekly`, {
    schema: { tags: ['stats'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getWeeklyStandings.bind(app) as RouteHandlerMethod,
  })

  app.get(pre, {
    schema: { tags: ['stats'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getExerciseStats.bind(app) as RouteHandlerMethod,
  })
}
