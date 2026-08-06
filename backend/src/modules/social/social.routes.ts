import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { setReaction, listComments, addComment, deleteComment, reportSet } from './social.controller.js'

export default async function socialRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  const auth = { schema: { tags: ['social'], security: [{ bearerAuth: [] }] }, preHandler: requireAuth }

  app.put(`${pre}/sets/:setId/reaction`,  { ...auth, handler: setReaction.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/sets/:setId/comments`,  { ...auth, handler: listComments.bind(app) as RouteHandlerMethod })
  app.post(`${pre}/sets/:setId/comments`, { ...auth, handler: addComment.bind(app) as RouteHandlerMethod })
  app.delete(`${pre}/comments/:commentId`,{ ...auth, handler: deleteComment.bind(app) as RouteHandlerMethod })
  app.post(`${pre}/sets/:setId/report`,   { ...auth, handler: reportSet.bind(app) as RouteHandlerMethod })
}
