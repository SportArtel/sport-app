import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireRole } from '../../common/auth/guards.js'
import { listUsers, banUser, unbanUser, changeRole, adminSoftDeleteUser, listAuditLogs } from './admin.controller.js'

export default async function adminRoutes(app: FastifyInstance) {
  const pre = '/api/v1/admin'

  app.get(`${pre}/users`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listUsers.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/ban`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: banUser.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/unban`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: unbanUser.bind(app) as RouteHandlerMethod,
  })
  app.patch(`${pre}/users/:userId/role`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('superuser'),
    handler: changeRole.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/soft-delete`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('superuser'),
    handler: adminSoftDeleteUser.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/audit-logs`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('superuser'),
    handler: listAuditLogs.bind(app) as RouteHandlerMethod,
  })
}
