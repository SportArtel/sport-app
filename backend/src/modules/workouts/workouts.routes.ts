import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import { listMyWorkouts, saveMyWorkout, deleteMyWorkout } from './workouts.controller.js'

export default async function workoutsRoutes(app: FastifyInstance) {
  const pre = '/api/v1/me/workouts'

  app.get(pre, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: listMyWorkouts.bind(app) as RouteHandlerMethod,
  })

  app.put(pre, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: saveMyWorkout.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/:workoutId`, {
    schema: { tags: ['workouts'], security: [{ bearerAuth: [] }] },
    preHandler: requireAuth,
    handler: deleteMyWorkout.bind(app) as RouteHandlerMethod,
  })
}
