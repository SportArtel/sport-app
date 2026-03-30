import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { getVotes, upsertVote, deleteVote } from './votes.controller.js'

export default async function votesRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  app.get(`${pre}/results/:resultId/votes`, {
    schema: { tags: ['votes'] },
    preHandler: requireAuth,
    handler: getVotes.bind(app) as RouteHandlerMethod,
  })
  app.put(`${pre}/results/:resultId/vote`, {
    schema: { tags: ['votes'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: upsertVote.bind(app) as RouteHandlerMethod,
  })
  app.delete(`${pre}/results/:resultId/vote`, {
    schema: { tags: ['votes'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: deleteVote.bind(app) as RouteHandlerMethod,
  })
}
