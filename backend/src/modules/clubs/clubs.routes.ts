import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import {
  listClubs, chooseMyClub, showClubWeek, createSubclub, deleteSubclub,
} from './clubs.controller.js'

export default async function clubsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/clubs`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listClubs.bind(app) as RouteHandlerMethod,
  })

  // Неделя клуба: состав, результаты каждого и счёт частей.
  app.get(`${pre}/clubs/:clubId/week`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: showClubWeek.bind(app) as RouteHandlerMethod,
  })

  // Части клуба заводит администратор: название — то, за что болеют, и раздавать право
  // его менять всем участникам значит получить состав, который переименовывается еженедельно.
  app.post(`${pre}/admin/clubs/:clubId/subclubs`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: createSubclub.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/admin/subclubs/:subclubId`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: deleteSubclub.bind(app) as RouteHandlerMethod,
  })

  app.put(`${pre}/me/club`, {
    schema: { tags: ['clubs'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: chooseMyClub.bind(app) as RouteHandlerMethod,
  })
}
