import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireRole } from '../../common/auth/guards.js'
import {
  listUsers, banUser, unbanUser, changeRole, adminSoftDeleteUser, listAuditLogs,
  getDashboardStats, getDashboardActivity,
  listAdminTournaments, duplicateTournament,
  getAdminUser, getUserParticipations, getUserResults, getUserAchievements,
  adminUploadUserAvatar,
  adminCreateParticipation, adminRemoveParticipation, adminUpdateParticipation,
} from './admin.controller.js'
import {
  listSchedules, createSchedule, patchSchedule, setScheduleActive, runScheduleNow, deleteSchedule,
} from './schedules.controller.js'

export default async function adminRoutes(app: FastifyInstance) {
  const pre = '/api/v1/admin'
  const adminGuard = requireRole('admin', 'superuser')

  // Dashboard
  app.get(`${pre}/dashboard/stats`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getDashboardStats.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/dashboard/activity`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getDashboardActivity.bind(app) as RouteHandlerMethod,
  })

  // Admin tournaments
  app.get(`${pre}/tournaments`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: listAdminTournaments.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/tournaments/:tournamentId/duplicate`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: duplicateTournament.bind(app) as RouteHandlerMethod,
  })

  // Конвейер регулярных турниров
  app.get(`${pre}/tournament-schedules`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: listSchedules.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/tournament-schedules`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: createSchedule.bind(app) as RouteHandlerMethod,
  })
  app.patch(`${pre}/tournament-schedules/:scheduleId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: patchSchedule.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/tournament-schedules/:scheduleId/start`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: setScheduleActive(true).bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/tournament-schedules/:scheduleId/stop`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: setScheduleActive(false).bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/tournament-schedules/:scheduleId/run-now`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: runScheduleNow.bind(app) as RouteHandlerMethod,
  })
  app.delete(`${pre}/tournament-schedules/:scheduleId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: deleteSchedule.bind(app) as RouteHandlerMethod,
  })

  // Admin participation management
  app.post(`${pre}/tournaments/:tournamentId/participations`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminCreateParticipation.bind(app) as RouteHandlerMethod,
  })
  app.delete(`${pre}/tournaments/:tournamentId/participations/:participationId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminRemoveParticipation.bind(app) as RouteHandlerMethod,
  })
  app.patch(`${pre}/tournaments/:tournamentId/participations/:participationId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminUpdateParticipation.bind(app) as RouteHandlerMethod,
  })

  // Users
  app.get(`${pre}/users`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: listUsers.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/users/:userId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getAdminUser.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/users/:userId/participations`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getUserParticipations.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/users/:userId/results`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getUserResults.bind(app) as RouteHandlerMethod,
  })
  app.get(`${pre}/users/:userId/achievements`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: getUserAchievements.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/avatar`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminUploadUserAvatar.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/ban`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: banUser.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/users/:userId/unban`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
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

  // Audit
  app.get(`${pre}/audit-logs`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('superuser'),
    handler: listAuditLogs.bind(app) as RouteHandlerMethod,
  })
}
