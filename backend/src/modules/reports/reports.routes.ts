import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { createReport, listAdminReports, getAdminReport, reviewReport } from './reports.controller.js'

export default async function reportsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  app.post(`${pre}/results/:resultId/reports`, {
    schema: { tags: ['reports'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: createReport.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/admin/reports`, {
    schema: { tags: ['reports'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listAdminReports.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/admin/reports/:reportId`, {
    schema: { tags: ['reports'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: getAdminReport.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/admin/reports/:reportId/review`, {
    schema: { tags: ['reports'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: reviewReport.bind(app) as RouteHandlerMethod,
  })
}
