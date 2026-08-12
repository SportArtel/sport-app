import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireRole } from '../../common/auth/guards.js'
import { getResultById, listResults } from './results.controller.js'

/**
 * Турнирные результаты — только чтение.
 *
 * Отправить результат, заменить у него видео или поправить засчитанное больше нельзя:
 * турниров, в которые это отправлялось, не бывает. Подходы записываются в дневник
 * (`/me/workouts`), и там же живут все правила про видео.
 *
 * Чтение остаётся: страница доказательства показывает результат с его видео и голосами,
 * а из результатов считаются уровни и личные рекорды — стереть их значило бы обнулить
 * людям историю до перехода на недельное соревнование.
 */
export default async function resultsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/results/:resultId`, {
    schema: { tags: ['results'] },
    handler: getResultById.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/tournaments/:tournamentId/results`, {
    schema: { tags: ['results'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: listResults.bind(app) as RouteHandlerMethod,
  })
}
