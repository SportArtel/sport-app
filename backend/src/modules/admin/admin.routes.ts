import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireRole } from '../../common/auth/guards.js'
import {
  listUsers, banUser, unbanUser, changeRole, adminSoftDeleteUser, listAuditLogs,
  getDashboardStats, getDashboardActivity,
  listAdminTournaments,
  getAdminUser, getUserParticipations, getUserResults, getUserAchievements,
  adminUploadUserAvatar, adminSetTelegramUsername,
} from './admin.controller.js'
import {
  adminListClubs, adminCreateClub, adminPatchClub, adminDeleteClub, adminUploadClubLogo,
} from './clubs.controller.js'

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
  // Дублирования турнира больше нет: копировать нечего в мир, где турниров не создают.

  // Клубы
  app.get(`${pre}/clubs`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminListClubs.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/clubs`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminCreateClub.bind(app) as RouteHandlerMethod,
  })
  app.patch(`${pre}/clubs/:clubId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminPatchClub.bind(app) as RouteHandlerMethod,
  })
  app.post(`${pre}/clubs/:clubId/logo`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminUploadClubLogo.bind(app) as RouteHandlerMethod,
  })
  app.delete(`${pre}/clubs/:clubId`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminDeleteClub.bind(app) as RouteHandlerMethod,
  })

  // Ручного управления составом турнира больше нет: составы семнадцати завершённых турниров
  // менять незачем, а восемнадцатого не будет.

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
  app.patch(`${pre}/users/:userId/telegram`, {
    schema: { tags: ['admin'], security: [{ bearerAuth: [] }] },
    preHandler: adminGuard,
    handler: adminSetTelegramUsername.bind(app) as RouteHandlerMethod,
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
