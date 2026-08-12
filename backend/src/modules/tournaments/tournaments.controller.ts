import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { ScoringMethod } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import * as repo from './tournaments.repo.js'
import * as svc  from './tournaments.service.js'
import { deviationOf, round2, scoreTournament, toScoringRows } from '../../services/scoring.service.js'

// GET /api/v1/tournaments
export async function listTournaments(this: FastifyInstance, request: FastifyRequest<{ Querystring: { status?: string; exerciseId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const items = await repo.findTournaments(this.prisma, {
    status:     request.query.status,
    exerciseId: request.query.exerciseId ? parseInt(request.query.exerciseId, 10) : undefined,
    limit,
    cursor:     request.query.cursor ? parseInt(request.query.cursor, 10) : undefined,
  })
  return sendOk(reply, svc.buildPage(items, svc.toTournamentSummary, (t) => t.id, limit))
}

// GET /api/v1/tournaments/:tournamentId
export async function getTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  if (isNaN(id)) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const t = await repo.findTournamentById(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const detail = svc.toTournamentDetail(t)

  // Живой счёт по командам — с той же формулой, по которой турнир будет завершён,
  // чтобы таблица во время недели не расходилась с итогом.
  const teamA = t.teams.find((tm) => tm.ordinal === 0)
  const teamB = t.teams.find((tm) => tm.ordinal === 1)
  if (teamA && teamB) {
    const results = await this.prisma.result.findMany({
      where:   { tournamentId: id },
      select:  { teamId: true, finalRepetitions: true, participation: { select: { baseline: true, weight: true } } },
    })
    const score = scoreTournament(t.scoringMethod, [teamA.id, teamB.id], toScoringRows(results))
    const [a, b] = score.teams
    ;(detail as Record<string, unknown>).score = {
      teamA: { sum: a.rawSum, avg: a.membersCount ? a.rawSum / a.membersCount : 0, expected: a.expected, score: a.score },
      teamB: { sum: b.rawSum, avg: b.membersCount ? b.rawSum / b.membersCount : 0, expected: b.expected, score: b.score },
      handicap:       score.handicap,
      handicapTeamId: score.handicapTeamId,
      appliedMethod:  score.appliedMethod,
      isCalibration:  score.isCalibration,
      leaderTeamId:   score.winnerTeamId,
    }
  }

  return sendOk(reply, detail)
}

// GET /api/v1/tournaments/:tournamentId/leaderboard
export async function getLeaderboard(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Querystring: { teamId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '50', 10) || 50, 1), 100)
  const items = await repo.findLeaderboard(this.prisma, id, {
    teamId: request.query.teamId ? parseInt(request.query.teamId, 10) : undefined,
    limit,
    cursor: request.query.cursor ? parseInt(request.query.cursor, 10) : undefined,
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((r) => {
      const p        = r.participation
      const baseline = p?.baseline == null ? null : Number(p.baseline)
      const weight   = p ? Number(p.weight) : 0
      return {
        user:             { id: r.user.id, displayName: r.user.fullName, avatarUrl: r.user.avatarUrl },
        teamId:           r.teamId,
        repetitions:      r.repetitions,
        finalRepetitions: r.finalRepetitions,
        resultId:         r.id,
        // Разбор подсчёта: уровень участника, его прирост и учтён ли он в счёте команды.
        baseline,
        baselineN:        p?.baselineN ?? 0,
        inScoring:        weight > 0,
        contribution:     round2(deviationOf({ teamId: r.teamId, finalRepetitions: r.finalRepetitions, baseline, weight })),
      }
    }),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

// GET /api/v1/tournaments/:tournamentId/teams
export async function getTeams(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const teams = await this.prisma.team.findMany({
    where:   { tournamentId: id },
    include: { _count: { select: { participations: true } } },
  })
  return sendOk(reply, {
    items: teams.map((tm) => ({ id: tm.id, name: tm.name, membersCount: tm._count.participations })),
  })
}
