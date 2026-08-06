import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import {
  createClubRequest, listMyClubRequests,
  adminListClubRequests, approveClubRequest, rejectClubRequest,
} from './clubRequests.controller.js'

export default async function clubRequestsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  const tags = { tags: ['clubs'], security: [{ bearerAuth: [] }] }
  const admin = { schema: tags, preHandler: requireRole('admin', 'superuser') }

  app.post(`${pre}/club-requests`,    { schema: tags, preHandler: requireAuth, handler: createClubRequest.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/club-requests/my`,  { schema: tags, preHandler: requireAuth, handler: listMyClubRequests.bind(app) as RouteHandlerMethod })

  app.get(`${pre}/admin/club-requests`,             { ...admin, handler: adminListClubRequests.bind(app) as RouteHandlerMethod })
  app.post(`${pre}/admin/club-requests/:id/approve`,{ ...admin, handler: approveClubRequest.bind(app) as RouteHandlerMethod })
  app.post(`${pre}/admin/club-requests/:id/reject`, { ...admin, handler: rejectClubRequest.bind(app) as RouteHandlerMethod })
}
