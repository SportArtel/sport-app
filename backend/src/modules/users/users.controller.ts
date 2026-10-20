import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { pointsForAward, ratingsFor } from '../../services/weeklyAwards.service.js'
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

  const rating = (await ratingsFor(this.prisma, [user.id])).get(user.id) ?? 0
  return sendOk(reply, svc.toOwnProfileDto(user, payload.role, rating))
}

// ---------------------------------------------------------------------------
// PATCH /api/v1/me
// ---------------------------------------------------------------------------

export async function patchMe(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { displayName?: string; avatarUrl?: string; city?: string; age?: number; telegramUsername?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const { displayName, avatarUrl, city, age, telegramUsername } = request.body

  if (displayName !== undefined) {
    const err = svc.validateDisplayName(displayName)
    if (err) return Errors.VALIDATION_ERROR(reply, err)
  }

  if (age !== undefined && age !== null && (age < 5 || age > 120)) {
    return Errors.VALIDATION_ERROR(reply, 'age must be between 5 and 120')
  }

  const data: { fullName?: string; avatarUrl?: string; city?: string | null; age?: number | null; telegramUsername?: string | null } = {}
  if (displayName !== undefined) data.fullName = displayName
  if (avatarUrl   !== undefined) data.avatarUrl = avatarUrl
  if (city        !== undefined) data.city = city || null
  if (age         !== undefined) data.age  = age || null
  if (telegramUsername !== undefined) {
    const parsed = svc.parseTelegramUsername(telegramUsername)
    if ('error' in parsed) return Errors.VALIDATION_ERROR(reply, parsed.error)
    data.telegramUsername = parsed.username
  }

  const user = await repo.updateUser(this.prisma, payload.sub, data)

  const rating = (await ratingsFor(this.prisma, [user.id])).get(user.id) ?? 0
  return sendOk(reply, svc.toOwnProfileDto(user, payload.role, rating))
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

  const rating = (await ratingsFor(this.prisma, [result.user.id])).get(result.user.id) ?? 0
  return sendOk(reply, svc.toOwnProfileDto(result.user, payload.role, rating))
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

  // Считаем по паре «вид награды + за что»: золото за силу и золото за прогресс — разные
  // достижения, и в рейтинге их надо видеть раздельно, а не одной кучей медалей.
  const rows = await this.prisma.achievement.groupBy({
    by: ['userId', 'type', 'category'],
    _count: { _all: true },
  })
  if (rows.length === 0) return sendOk(reply, { items: [] })

  type Counts = {
    absolute: { gold: number; silver: number; bronze: number }
    progress: { gold: number; silver: number; bronze: number }
    teamCup: number
    clubCup: number
    points: number
  }
  const blank = (): Counts => ({
    absolute: { gold: 0, silver: 0, bronze: 0 },
    progress: { gold: 0, silver: 0, bronze: 0 },
    teamCup: 0, clubCup: 0, points: 0,
  })

  const userMap = new Map<number, Counts>()
  for (const row of rows) {
    const entry = userMap.get(row.userId) ?? blank()
    const n = row._count._all
    const league = row.category === 'PROGRESS' ? entry.progress : entry.absolute

    if (row.type === 'GOLD')     league.gold   += n
    if (row.type === 'SILVER')   league.silver += n
    if (row.type === 'BRONZE')   league.bronze += n
    if (row.type === 'TEAM_CUP') entry.teamCup += n
    if (row.type === 'CLUB_CUP') entry.clubCup += n
    // Очки — общей функцией: профиль считает ими же, и разойтись две страницы не могут.
    entry.points += n * pointsForAward(row.type, row.category)

    userMap.set(row.userId, entry)
  }

  const users = await this.prisma.user.findMany({
    where:  { id: { in: [...userMap.keys()] }, deletedAt: null },
    select: { id: true, fullName: true, avatarUrl: true },
  })

  const items = users
    .map((u) => {
      const c = userMap.get(u.id)!
      return {
        id:          u.id,
        displayName: u.fullName,
        avatarUrl:   u.avatarUrl,
        rating:      c.points,
        absolute:    c.absolute,
        progress:    c.progress,
        teamCup:     c.teamCup,
        clubCup:     c.clubCup,
        achievementsSummary: {
          gold:    c.absolute.gold + c.progress.gold,
          silver:  c.absolute.silver + c.progress.silver,
          bronze:  c.absolute.bronze + c.progress.bronze,
          teamCup: c.teamCup + c.clubCup,
        },
      }
    })
    .sort((a, b) => b.rating - a.rating || a.displayName.localeCompare(b.displayName))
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

  const [ratings, awards] = await Promise.all([
    ratingsFor(this.prisma, [user.id]),
    svc.awardCounts(this.prisma, user.id),
  ])
  return sendOk(reply, svc.toPublicProfileDto(user, ratings.get(user.id) ?? 0, awards))
}
