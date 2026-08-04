import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { storeAvatarUpload } from '../users/users.service.js'

function toUserDto(u: { id: number; fullName: string; avatarUrl: string | null; rating: number | null; status: string; bannedAt: Date | null; banReason: string | null; deletedAt: Date | null; roles: { role: { name: string } }[] }) {
  const role = u.roles[0]?.role.name ?? 'user'
  return { id: u.id, displayName: u.fullName, avatarUrl: u.avatarUrl, rating: u.rating, status: u.status, role, banReason: u.banReason }
}

function toUserDetailDto(u: { id: number; email: string; fullName: string; avatarUrl: string | null; rating: number | null; status: string; bannedAt: Date | null; banReason: string | null; deletedAt: Date | null; createdAt: Date; roles: { role: { name: string } }[] }) {
  const role = u.roles[0]?.role.name ?? 'user'
  return {
    id: u.id, email: u.email, displayName: u.fullName, avatarUrl: u.avatarUrl,
    rating: u.rating, status: u.status, role, banReason: u.banReason,
    bannedAt: u.bannedAt?.toISOString() ?? null,
    deletedAt: u.deletedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  }
}

export async function listUsers(this: FastifyInstance, request: FastifyRequest<{ Querystring: { status?: string; role?: string; q?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  if (request.query.status) where.status = request.query.status
  if (request.query.q)      where.fullName = { contains: request.query.q, mode: 'insensitive' }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }
  let users = await this.prisma.user.findMany({
    where,
    take:    limit + 1,
    orderBy: { id: 'asc' },
    include: { roles: { include: { role: true } } },
  })
  if (request.query.role) users = users.filter((u) => u.roles.some((r) => r.role.name === request.query.role))
  const hasMore = users.length > limit
  const page    = hasMore ? users.slice(0, limit) : users
  return sendOk(reply, {
    items: page.map(toUserDto),
    page:  { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function banUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Body: { reason: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  if (u.bannedAt) return reply.status(409).send({ code: 'USER_ALREADY_BANNED', detail: 'User is already banned' })
  const updated = await this.prisma.user.update({
    where: { id },
    data:  { bannedAt: new Date(), banReason: request.body.reason, status: 'banned' },
    include: { roles: { include: { role: true } } },
  })
  return sendOk(reply, toUserDto(updated))
}

export async function unbanUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  const updated = await this.prisma.user.update({
    where: { id },
    data:  { bannedAt: null, banReason: null, status: 'active' },
    include: { roles: { include: { role: true } } },
  })
  return sendOk(reply, toUserDto(updated))
}

export async function changeRole(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Body: { role: string } }>, reply: FastifyReply) {
  const id    = parseInt(request.params.userId, 10)
  const u     = await this.prisma.user.findUnique({ where: { id } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  const validRoles = ['user', 'admin', 'superuser']
  if (!validRoles.includes(request.body.role)) return Errors.VALIDATION_ERROR(reply, 'Invalid role')
  if (request.body.role === 'user') {
    await this.prisma.userRole.deleteMany({ where: { userId: id } })
  } else {
    const role = await this.prisma.role.findFirst({ where: { name: request.body.role } })
    if (!role) return Errors.VALIDATION_ERROR(reply, 'Role not found in DB')
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id } }),
      this.prisma.userRole.create({ data: { userId: id, roleId: role.id } }),
    ])
  }
  const updated = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  return sendOk(reply, toUserDto(updated!))
}

export async function adminSoftDeleteUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  await this.prisma.user.update({ where: { id }, data: { deletedAt: new Date(), status: 'deleted' } })
  return reply.status(202).send({ status: 'delete_scheduled' })
}

export async function listAuditLogs(this: FastifyInstance, request: FastifyRequest<{ Querystring: { actorUserId?: string; action?: string; resourceType?: string; resourceId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  if (request.query.actorUserId)  where.actorUserId  = parseInt(request.query.actorUserId, 10)
  if (request.query.action)       where.action       = request.query.action
  if (request.query.resourceType) where.resourceType = request.query.resourceType
  if (request.query.resourceId)   where.resourceId   = request.query.resourceId
  if (request.query.cursor)       where.id           = { gt: parseInt(request.query.cursor, 10) }
  const items = await this.prisma.auditLog.findMany({
    where, take: limit + 1, orderBy: { createdAt: 'desc' },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((l) => ({
      id: l.id, actorUserId: l.actorUserId, action: l.action,
      resourceType: l.resourceType, resourceId: l.resourceId,
      createdAt: l.createdAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

// ---- Dashboard ----

export async function getDashboardStats(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const now         = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const [totalUsers, newUsersLast7Days, pendingReportsCount] = await Promise.all([
    this.prisma.user.count({ where: { deletedAt: null } }),
    this.prisma.user.count({ where: { deletedAt: null, createdAt: { gte: sevenDaysAgo } } }),
    this.prisma.report.count({ where: { status: 'pending' } }),
  ])

  return sendOk(reply, { totalUsers, newUsersLast7Days, pendingReportsCount })
}

export async function getDashboardActivity(this: FastifyInstance, request: FastifyRequest<{ Querystring: { days?: string } }>, reply: FastifyReply) {
  const days = Math.min(Math.max(parseInt(request.query.days ?? '14', 10) || 14, 1), 90)
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const results = await this.prisma.result.findMany({
    where: { submittedAt: { gte: since } },
    select: { submittedAt: true },
  })

  const counts: Record<string, number> = {}
  for (const r of results) {
    const day = r.submittedAt.toISOString().slice(0, 10)
    counts[day] = (counts[day] || 0) + 1
  }

  // Fill in missing days with 0
  const items: { date: string; count: number }[] = []
  const current = new Date(since)
  current.setUTCHours(0, 0, 0, 0)
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  while (current <= today) {
    const key = current.toISOString().slice(0, 10)
    items.push({ date: key, count: counts[key] || 0 })
    current.setUTCDate(current.getUTCDate() + 1)
  }

  return sendOk(reply, { items })
}

// ---- Admin tournaments ----

export async function listAdminTournaments(this: FastifyInstance, request: FastifyRequest<{ Querystring: { status?: string; exerciseId?: string; from?: string; to?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  // Admin sees all including draft & soft-deleted
  if (request.query.status)     where.status     = request.query.status
  if (request.query.exerciseId) where.exerciseId = parseInt(request.query.exerciseId, 10)
  if (request.query.from || request.query.to) {
    const startFilter: Record<string, Date> = {}
    if (request.query.from) startFilter.gte = new Date(request.query.from)
    if (request.query.to)   startFilter.lte = new Date(request.query.to)
    where.startAt = startFilter
  }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }

  const items = await this.prisma.tournament.findMany({
    where,
    take:    limit + 1,
    orderBy: { startAt: 'desc' },
    include: {
      exercise: true,
      teams: { include: { _count: { select: { participations: true } } } },
      _count: { select: { participations: true } },
    },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((t) => ({
      id:            t.id,
      title:         t.title,
      status:        t.status,
      exerciseName:  t.exercise.name,
      exerciseId:    t.exercise.id,
      startAt:       t.startAt.toISOString(),
      endAt:         t.endAt.toISOString(),
      teamsCount:    t.teams.length,
      participantsCount: t._count.participations,
      deletedAt:     t.deletedAt?.toISOString() ?? null,
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function duplicateTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await this.prisma.tournament.findUnique({
    where:   { id },
    include: { teams: true },
  })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)

  const payload = request.user as { sub: number }
  const dup = await this.prisma.tournament.create({
    data: {
      title:             `${t.title} (копия)`,
      description:       t.description,
      exerciseId:        t.exerciseId,
      status:            'draft',
      scoringMethod:     t.scoringMethod,
      startAt:           t.startAt,
      endAt:             t.endAt,
      submissionOpenAt:  t.submissionOpenAt,
      submissionCloseAt: t.submissionCloseAt,
      createdBy:         payload.sub,
      teams: { create: t.teams.map((tm) => ({ name: tm.name, ordinal: tm.ordinal })) },
    },
    include: { exercise: true, teams: { include: { _count: { select: { participations: true } } } } },
  })

  return sendCreated(reply, {
    id:            dup.id,
    title:         dup.title,
    status:        dup.status,
    exerciseName:  dup.exercise.name,
    startAt:       dup.startAt.toISOString(),
  })
}

// ---- Admin user detail ----

export async function getAdminUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({
    where:   { id },
    include: { roles: { include: { role: true } } },
  })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  return sendOk(reply, toUserDetailDto(u))
}

export async function adminUploadUserAvatar(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id } })
  if (!u || u.deletedAt) return Errors.USER_NOT_FOUND(reply)

  const result = await storeAvatarUpload(this.prisma, request, id)
  if ('error' in result) return Errors.VALIDATION_ERROR(reply, result.error)

  const updated = await this.prisma.user.findUnique({
    where:   { id },
    include: { roles: { include: { role: true } } },
  })
  return sendOk(reply, toUserDetailDto(updated!))
}

export async function getUserParticipations(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Querystring: { limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const userId = parseInt(request.params.userId, 10)
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = { userId }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }

  const items = await this.prisma.participation.findMany({
    where,
    take:    limit + 1,
    orderBy: { joinedAt: 'desc' },
    include: {
      tournament: { select: { id: true, title: true, status: true } },
      team:       { select: { id: true, name: true, ordinal: true } },
    },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((p) => ({
      id:         p.id,
      tournament: p.tournament,
      team:       p.team,
      joinedAt:   p.joinedAt.toISOString(),
      leftAt:     p.leftAt?.toISOString() ?? null,
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function getUserResults(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Querystring: { limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const userId = parseInt(request.params.userId, 10)
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = { userId }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }

  const items = await this.prisma.result.findMany({
    where,
    take:    limit + 1,
    orderBy: { submittedAt: 'desc' },
    include: {
      tournament: { select: { id: true, title: true, status: true } },
      team:       { select: { id: true, name: true } },
    },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((r) => ({
      id:               r.id,
      tournament:       r.tournament,
      team:             r.team,
      repetitions:      r.repetitions,
      finalRepetitions: r.finalRepetitions,
      submittedAt:      r.submittedAt.toISOString(),
      adjustedAt:       r.adjustedAt?.toISOString() ?? null,
      adjustReason:     r.adjustReason,
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

// ---- Admin participation management ----

export async function adminCreateParticipation(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { userId: number; teamId: number } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const { userId, teamId } = request.body

  const tournament = await this.prisma.tournament.findUnique({ where: { id: tournamentId } })
  if (!tournament) return Errors.TOURNAMENT_NOT_FOUND(reply)

  const team = await this.prisma.team.findUnique({ where: { id: teamId } })
  if (!team || team.tournamentId !== tournamentId) return Errors.TEAM_NOT_FOUND(reply)

  const existing = await this.prisma.participation.findUnique({
    where: { tournamentId_userId: { tournamentId, userId } },
  })
  if (existing && !existing.leftAt) return Errors.ALREADY_PARTICIPATING(reply)

  const participation = await this.prisma.participation.create({
    data: { tournamentId, userId, teamId },
  })

  return sendCreated(reply, {
    id: participation.id, userId: participation.userId,
    teamId: participation.teamId, joinedAt: participation.joinedAt.toISOString(),
  })
}

export async function adminRemoveParticipation(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string; participationId: string } }>, reply: FastifyReply) {
  const tournamentId    = parseInt(request.params.tournamentId, 10)
  const participationId = parseInt(request.params.participationId, 10)

  const participation = await this.prisma.participation.findUnique({ where: { id: participationId } })
  if (!participation || participation.tournamentId !== tournamentId) return Errors.PARTICIPATION_NOT_FOUND(reply)

  await this.prisma.participation.update({
    where: { id: participationId },
    data:  { leftAt: new Date() },
  })

  return sendNoContent(reply)
}

export async function adminUpdateParticipation(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string; participationId: string }; Body: { teamId: number } }>, reply: FastifyReply) {
  const tournamentId    = parseInt(request.params.tournamentId, 10)
  const participationId = parseInt(request.params.participationId, 10)

  const participation = await this.prisma.participation.findUnique({ where: { id: participationId } })
  if (!participation || participation.tournamentId !== tournamentId) return Errors.PARTICIPATION_NOT_FOUND(reply)

  const team = await this.prisma.team.findUnique({ where: { id: request.body.teamId } })
  if (!team || team.tournamentId !== tournamentId) return Errors.TEAM_NOT_FOUND(reply)

  const updated = await this.prisma.participation.update({
    where: { id: participationId },
    data:  { teamId: request.body.teamId },
  })

  return sendOk(reply, { id: updated.id, teamId: updated.teamId })
}

export async function getUserAchievements(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Querystring: { limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const userId = parseInt(request.params.userId, 10)
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = { userId }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }

  const items = await this.prisma.achievement.findMany({
    where,
    take:    limit + 1,
    orderBy: { awardedAt: 'desc' },
    include: {
      tournament: { select: { id: true, title: true } },
    },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((a) => ({
      id:           a.id,
      type:         a.type,
      tournament:   a.tournament,
      awardedAt:    a.awardedAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
