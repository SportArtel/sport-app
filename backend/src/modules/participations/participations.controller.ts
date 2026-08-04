import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import * as repo from './participations.repo.js'

/**
 * Записи в турнир больше не существует: участие создаётся при первой отправке результата,
 * команду назначает система (docs/logics.md 2.3). Эндпоинты оставлены, чтобы старые клиенты
 * получали внятную причину, а не 404.
 */
export async function joinTournament(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  return Errors.REGISTRATION_NOT_REQUIRED(reply)
}

/** Назначение команды необратимо — иначе выход и повторный вход стали бы способом его переиграть. */
export async function leaveTournament(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  return Errors.PARTICIPATION_IMMUTABLE(reply)
}

export async function switchTeam(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  return Errors.PARTICIPATION_IMMUTABLE(reply)
}

export async function getMyParticipation(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const p = await repo.findParticipation(this.prisma, tournamentId, payload.sub)
  if (!p || p.leftAt) return Errors.NOT_PARTICIPATING(reply)
  const team = await this.prisma.team.findUnique({ where: { id: p.teamId } })
  return sendOk(reply, {
    id: p.id, tournamentId: p.tournamentId, userId: p.userId,
    teamId: p.teamId, joinedAt: p.joinedAt.toISOString(),
    team:      team ? { id: team.id, name: team.name, ordinal: team.ordinal } : null,
    baseline:  p.baseline === null ? null : Number(p.baseline),
    baselineN: p.baselineN,
    weight:    Number(p.weight),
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
      user: { id: p.user.id, displayName: p.user.fullName, avatarUrl: p.user.avatarUrl },
      joinedAt: p.joinedAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
