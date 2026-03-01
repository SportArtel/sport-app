import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import * as repo from './users.repo.js'
import * as svc from './users.service.js'

// ---------------------------------------------------------------------------
// GET /api/v1/me
// ---------------------------------------------------------------------------

export async function getMe(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const user    = await repo.findUserById(this.prisma, payload.sub)

  if (!user) return Errors.UNAUTHORIZED(reply)

  return sendOk(reply, svc.toOwnProfileDto(user, payload.role))
}

// ---------------------------------------------------------------------------
// PATCH /api/v1/me
// ---------------------------------------------------------------------------

export async function patchMe(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { displayName?: string; avatarUrl?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const { displayName, avatarUrl } = request.body

  if (displayName !== undefined) {
    const err = svc.validateDisplayName(displayName)
    if (err) return Errors.VALIDATION_ERROR(reply, err)
  }

  const data: { fullName?: string; avatarUrl?: string } = {}
  if (displayName !== undefined) data.fullName  = displayName
  if (avatarUrl   !== undefined) data.avatarUrl = avatarUrl

  const user = await repo.updateUser(this.prisma, payload.sub, data)

  return sendOk(reply, svc.toOwnProfileDto(user, payload.role))
}

// ---------------------------------------------------------------------------
// DELETE /api/v1/me
// ---------------------------------------------------------------------------

export async function deleteMe(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }

  await repo.softDeleteUser(this.prisma, payload.sub)

  return reply.status(202).send({ status: 'delete_scheduled' })
}

// ---------------------------------------------------------------------------
// GET /api/v1/users/:userId
// ---------------------------------------------------------------------------

export async function getUserById(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { userId: string } }>,
  reply: FastifyReply,
) {
  const id   = parseInt(request.params.userId, 10)
  if (isNaN(id)) return Errors.USER_NOT_FOUND(reply)

  const user = await repo.findUserById(this.prisma, id)
  if (!user) return Errors.USER_NOT_FOUND(reply)

  return sendOk(reply, svc.toPublicProfileDto(user))
}
