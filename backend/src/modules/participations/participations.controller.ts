import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import * as repo from './participations.repo.js'

export async function joinTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { teamId: number } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status !== 'upcoming') return Errors.TOURNAMENT_NOT_OPEN(reply)
  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt) return Errors.USER_BANNED(reply)
  const team = await this.prisma.team.findFirst({ where: { id: request.body.teamId, tournamentId } })
  if (!team) return Errors.TEAM_NOT_FOUND(reply)
  const existing = await repo.findParticipation(this.prisma, tournamentId, payload.sub)
  if (existing && !existing.leftAt) return Errors.ALREADY_PARTICIPATING(reply)
  if (existing && existing.leftAt) {
    const p = await repo.updateParticipation(this.prisma, existing.id, { teamId: request.body.teamId, leftAt: null })
    return sendOk(reply, {
      id: p.id, tournamentId: p.tournamentId, userId: p.userId,
      teamId: p.teamId, joinedAt: p.joinedAt.toISOString(),
    })
  }
  const p = await repo.createParticipation(this.prisma, tournamentId, payload.sub, request.body.teamId)
  return sendCreated(reply, {
    id: p.id, tournamentId: p.tournamentId, userId: p.userId,
    teamId: p.teamId, joinedAt: p.joinedAt.toISOString(),
  })
}

export async function leaveTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status === 'active' || t.status === 'finished') return Errors.CANNOT_LEAVE(reply)
  const p = await repo.findParticipation(this.prisma, tournamentId, payload.sub)
  if (!p) return Errors.NOT_PARTICIPATING(reply)
  await repo.updateParticipation(this.prisma, p.id, { leftAt: new Date() })
  return sendNoContent(reply)
}

export async function switchTeam(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { teamId: number } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status === 'active' || t.status === 'finished') return Errors.CANNOT_SWITCH(reply)
  const p = await repo.findParticipation(this.prisma, tournamentId, payload.sub)
  if (!p) return Errors.NOT_PARTICIPATING(reply)
  const team = await this.prisma.team.findFirst({ where: { id: request.body.teamId, tournamentId } })
  if (!team) return Errors.TEAM_NOT_FOUND(reply)
  const updated = await repo.updateParticipation(this.prisma, p.id, { teamId: request.body.teamId })
  return sendOk(reply, { id: updated.id, teamId: updated.teamId })
}

export async function getMyParticipation(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const p = await repo.findParticipation(this.prisma, tournamentId, payload.sub)
  if (!p || p.leftAt) return Errors.NOT_PARTICIPATING(reply)
  return sendOk(reply, {
    id: p.id, tournamentId: p.tournamentId, userId: p.userId,
    teamId: p.teamId, joinedAt: p.joinedAt.toISOString(),
  })
}

export async function listParticipations(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Querystring: { teamId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const limit        = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const items = await repo.findParticipations(this.prisma, tournamentId, {
    teamId: request.query.teamId ? parseInt(request.query.teamId, 10) : undefined,
    limit,
    cursor: request.query.cursor ? parseInt(request.query.cursor, 10) : undefined,
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((p) => ({
      id: p.id, userId: p.userId, teamId: p.teamId,
      user: { id: p.user.id, displayName: p.user.fullName },
      joinedAt: p.joinedAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
