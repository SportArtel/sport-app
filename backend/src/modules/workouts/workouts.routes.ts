import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { listMyWorkouts, createMyWorkoutSet, deleteMyWorkoutSet } from './workouts.controller.js'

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

  app.delete(`${pre}/:workoutId`, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: deleteMyWorkoutSet.bind(app) as RouteHandlerMethod,
  })
}
