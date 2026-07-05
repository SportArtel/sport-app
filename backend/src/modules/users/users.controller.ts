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
  request: FastifyRequest<{ Body: { displayName?: string; avatarUrl?: string; city?: string; age?: number } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const { displayName, avatarUrl, city, age } = request.body

  if (displayName !== undefined) {
    const err = svc.validateDisplayName(displayName)
    if (err) return Errors.VALIDATION_ERROR(reply, err)
  }

  if (age !== undefined && age !== null && (age < 5 || age > 120)) {
    return Errors.VALIDATION_ERROR(reply, 'age must be between 5 and 120')
  }

  const data: { fullName?: string; avatarUrl?: string; city?: string | null; age?: number | null } = {}
  if (displayName !== undefined) data.fullName = displayName
  if (avatarUrl   !== undefined) data.avatarUrl = avatarUrl
  if (city        !== undefined) data.city = city || null
  if (age         !== undefined) data.age  = age || null

  const user = await repo.updateUser(this.prisma, payload.sub, data)

  return sendOk(reply, svc.toOwnProfileDto(user, payload.role))
}

// ---------------------------------------------------------------------------
// POST /api/v1/me/avatar
// ---------------------------------------------------------------------------

export async function uploadAvatar(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }

  const result = await svc.storeAvatarUpload(this.prisma, request, payload.sub)
  if ('error' in result) return Errors.VALIDATION_ERROR(reply, result.error)

  return sendOk(reply, svc.toOwnProfileDto(result.user, payload.role))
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
// GET /api/v1/users/top
// ---------------------------------------------------------------------------

export async function getTopUsers(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: { limit?: string } }>,
  reply: FastifyReply,
) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '50', 10) || 50, 1), 100)

  // Aggregate achievement counts per user
  const rows = await this.prisma.achievement.groupBy({
    by: ['userId', 'type'],
    _count: { type: true },
  })

  // Build map userId -> counts
  const userMap = new Map<number, { gold: number; silver: number; bronze: number; teamCup: number }>()
  for (const row of rows) {
    if (!userMap.has(row.userId)) userMap.set(row.userId, { gold: 0, silver: 0, bronze: 0, teamCup: 0 })
    const entry = userMap.get(row.userId)!
    if (row.type === 'GOLD')     entry.gold     += row._count.type
    if (row.type === 'SILVER')   entry.silver   += row._count.type
    if (row.type === 'BRONZE')   entry.bronze   += row._count.type
    if (row.type === 'TEAM_CUP') entry.teamCup  += row._count.type
  }

  if (userMap.size === 0) return sendOk(reply, { items: [] })

  const userIds = Array.from(userMap.keys())
  const users = await this.prisma.user.findMany({
    where: { id: { in: userIds }, deletedAt: null },
    select: { id: true, fullName: true, avatarUrl: true },
  })

  const items = users
    .map((u) => {
      const counts = userMap.get(u.id)!
      return {
        id: u.id,
        displayName: u.fullName,
        avatarUrl: u.avatarUrl,
        gold: counts.gold,
        silver: counts.silver,
        bronze: counts.bronze,
        teamCup: counts.teamCup,
        score: counts.gold * 3 + counts.silver * 2 + counts.bronze + counts.teamCup,
      }
    })
    .sort((a, b) => b.score - a.score || b.gold - a.gold || b.silver - a.silver)
    .slice(0, limit)

  return sendOk(reply, { items })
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
