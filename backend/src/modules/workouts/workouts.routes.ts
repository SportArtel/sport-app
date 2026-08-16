import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import {
  listMyWorkouts, createMyWorkoutSet, moveMyWorkoutSet, deleteMyWorkoutSet, adminDeleteWorkoutSet,
} from './workouts.controller.js'

export default async function workoutsRoutes(app: FastifyInstance) {
  const pre = '/api/v1/me/workouts'

  app.get(pre, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listMyWorkouts.bind(app) as RouteHandlerMethod,
  })

  // Подход и его видео приходят одним multipart-запросом: разделив их, мы завели бы
  // в базе подходы без доказательства.
  app.post(pre, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: createMyWorkoutSet.bind(app) as RouteHandlerMethod,
  })

  // Перенос подхода в другое упражнение. Отдельно от записи: видео уже на сервере, и
  // повторять его отправку ради исправленного поля незачем.
  app.patch(`${pre}/:workoutId`, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: moveMyWorkoutSet.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/:workoutId`, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: deleteMyWorkoutSet.bind(app) as RouteHandlerMethod,
  })

  // Снятие чужого подхода. Живёт в модуле подходов, а не в админском: операция та же самая,
  // разница только в том, кто её делает и что после неё остаётся в базе.
  app.delete('/api/v1/admin/sets/:setId', {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler: adminDeleteWorkoutSet.bind(app) as RouteHandlerMethod,
  })
}
