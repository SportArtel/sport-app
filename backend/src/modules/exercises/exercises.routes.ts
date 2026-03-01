import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { ExerciseResponseSchema, ExercisesListResponseSchema, CreateExerciseBodySchema, PatchExerciseBodySchema } from './exercises.schemas.js'
import { listExercises, getExercise, createExercise, patchExercise, deleteExercise } from './exercises.controller.js'

export default async function exercisesRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/exercises`, {
    schema: { tags: ['exercises'], response: { 200: ExercisesListResponseSchema } },
    handler: listExercises.bind(app) as RouteHandlerMethod,
  })

  app.get(`${pre}/exercises/:exerciseId`, {
    schema: { tags: ['exercises'], response: { 200: ExerciseResponseSchema } },
    handler: getExercise.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/admin/exercises`, {
    schema: { tags: ['exercises'], security: [{ bearerAuth: [] }], body: CreateExerciseBodySchema, response: { 201: ExerciseResponseSchema } },
    preHandler: requireRole('admin', 'superuser'),
    handler: createExercise.bind(app) as RouteHandlerMethod,
  })

  app.patch(`${pre}/admin/exercises/:exerciseId`, {
    schema: { tags: ['exercises'], security: [{ bearerAuth: [] }], body: PatchExerciseBodySchema, response: { 200: ExerciseResponseSchema } },
    preHandler: requireRole('admin', 'superuser'),
    handler: patchExercise.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/admin/exercises/:exerciseId`, {
    schema: { tags: ['exercises'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('superuser'),
    handler: deleteExercise.bind(app) as RouteHandlerMethod,
  })
}
