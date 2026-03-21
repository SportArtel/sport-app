import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { getResultById, submitResult, getMyResult, updateMyVideo, uploadVideo, listResults, adminAdjustResult } from './results.controller.js'

export default async function resultsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/results/:resultId`, {
    schema: { tags: ['results'] },
    handler: getResultById.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/results`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: submitResult.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/tournaments/:tournamentId/results/me`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getMyResult.bind(app) as RouteHandlerMethod,
  })

  app.patch(`${pre}/tournaments/:tournamentId/results/me/video`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: updateMyVideo.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/results/me/upload`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: uploadVideo.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/tournaments/:tournamentId/results`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listResults.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/admin/results/:resultId/adjust`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: adminAdjustResult.bind(app) as RouteHandlerMethod,
  })
}
