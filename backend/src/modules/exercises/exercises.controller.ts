import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { Measurement } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import * as repo from './exercises.repo.js'
import * as svc  from './exercises.service.js'

export async function listExercises(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: { q?: string; isActive?: string; limit?: string; cursor?: string } }>,
  reply: FastifyReply,
) {
  const limit    = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const cursor   = request.query.cursor ? parseInt(request.query.cursor, 10) : undefined
  const isActive = request.query.isActive !== undefined ? request.query.isActive === 'true' : undefined
  const items    = await repo.findExercises(this.prisma, { q: request.query.q, isActive, limit, cursor })
  return sendOk(reply, svc.buildPage(items, limit))
}

export async function getExercise(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { exerciseId: string } }>,
  reply: FastifyReply,
) {
  const id = parseInt(request.params.exerciseId, 10)
  if (isNaN(id)) return Errors.EXERCISE_NOT_FOUND(reply)
  const ex = await repo.findExerciseById(this.prisma, id)
  if (!ex) return Errors.EXERCISE_NOT_FOUND(reply)
  return sendOk(reply, svc.toExerciseDto(ex))
}

export async function createExercise(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { name: string; description?: string; rules?: string; isActive?: boolean; measurement?: Measurement } }>,
  reply: FastifyReply,
) {
  const existing = await repo.findExerciseByName(this.prisma, request.body.name)
  if (existing) return Errors.EXERCISE_NAME_TAKEN(reply)
  const ex = await repo.createExercise(this.prisma, request.body)
  return sendCreated(reply, svc.toExerciseDto(ex))
}

export async function patchExercise(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { exerciseId: string }; Body: { name?: string; description?: string; rules?: string; isActive?: boolean; measurement?: Measurement } }>,
  reply: FastifyReply,
) {
  const id = parseInt(request.params.exerciseId, 10)
  if (isNaN(id)) return Errors.EXERCISE_NOT_FOUND(reply)
  const ex = await repo.findExerciseById(this.prisma, id)
  if (!ex) return Errors.EXERCISE_NOT_FOUND(reply)
  if (request.body.name && request.body.name !== ex.name) {
    const dup = await repo.findExerciseByName(this.prisma, request.body.name)
    if (dup) return Errors.EXERCISE_NAME_TAKEN(reply)
  }
  const updated = await repo.updateExercise(this.prisma, id, request.body)
  return sendOk(reply, svc.toExerciseDto(updated))
}

export async function deleteExercise(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { exerciseId: string } }>,
  reply: FastifyReply,
) {
  const id = parseInt(request.params.exerciseId, 10)
  if (isNaN(id)) return Errors.EXERCISE_NOT_FOUND(reply)
  const ex = await repo.findExerciseById(this.prisma, id)
  if (!ex) return Errors.EXERCISE_NOT_FOUND(reply)
  await repo.softDeleteExercise(this.prisma, id)
  return sendNoContent(reply)
}
