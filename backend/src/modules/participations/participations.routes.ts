import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { listParticipations, getMyParticipation } from './participations.controller.js'

/**
 * Участие в турнире — только чтение.
 *
 * Вступить, выйти и сменить команду больше нельзя: турниров, в которые можно вступить,
 * не существует. Осталось то, ради чего в архив и заходят, — посмотреть, за кого ты
 * выступал и кто был рядом.
 */
export default async function participationsRoutes(app: FastifyInstance) {
  const pre = '/api/v1/tournaments/:tournamentId'

  app.get(`${pre}/participations/me`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: getMyParticipation.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/participations`, {
    schema: { tags: ['participations'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listParticipations.bind(app) as RouteHandlerMethod,
  })
}
