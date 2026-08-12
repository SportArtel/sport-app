import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { getVotes } from './votes.controller.js'

/**
 * Голоса за турнирные результаты — только чтение.
 *
 * Голосование было частью турнира: участники подтверждали чужой результат до его закрытия.
 * Закрытых турниров это уже не касается, а новых не бывает, поэтому голосовать больше
 * негде. Старые голоса остаются видны на странице доказательства — из них состоит история
 * спора о результате.
 *
 * Живое обсуждение подходов теперь в реакциях и комментариях (`/sets/:setId/...`).
 */
export default async function votesRoutes(app: FastifyInstance) {
  const pre = '/api/v1'
  app.get(`${pre}/results/:resultId/votes`, {
    schema: { tags: ['votes'] },
    preHandler: requireAuth,
    handler: getVotes.bind(app) as RouteHandlerMethod,
  })
}
