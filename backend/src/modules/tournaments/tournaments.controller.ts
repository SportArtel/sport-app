import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { ScoringMethod } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import * as repo from './tournaments.repo.js'
import * as svc  from './tournaments.service.js'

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

  // Compute live score per team
  const teams = t.teams
  if (teams.length >= 2) {
    const results = await this.prisma.result.findMany({ where: { tournamentId: id }, select: { teamId: true, finalRepetitions: true } })
    const teamA = teams.find((tm) => tm.ordinal === 0)
    const teamB = teams.find((tm) => tm.ordinal === 1)
    const rA = teamA ? results.filter((r) => r.teamId === teamA.id) : []
    const rB = teamB ? results.filter((r) => r.teamId === teamB.id) : []
    const sumA = rA.reduce((a, r) => a + r.finalRepetitions, 0)
    const sumB = rB.reduce((a, r) => a + r.finalRepetitions, 0)
    ;(detail as Record<string, unknown>).score = {
      teamA: { sum: sumA, avg: rA.length ? sumA / rA.length : 0 },
      teamB: { sum: sumB, avg: rB.length ? sumB / rB.length : 0 },
    }
  }

  return sendOk(reply, detail)
}

// POST /api/v1/tournaments
export async function createTournament(this: FastifyInstance, request: FastifyRequest<{ Body: { title: string; description?: string; exerciseId: number; startAt: string; endAt: string; submissionOpenAt: string; submissionCloseAt: string; scoringMethod?: string; teams: { name: string }[] } }>, reply: FastifyReply) {
  const b = request.body
  const startAt           = new Date(b.startAt)
  const endAt             = new Date(b.endAt)
  const submissionOpenAt  = new Date(b.submissionOpenAt)
  const submissionCloseAt = new Date(b.submissionCloseAt)
  if (endAt <= startAt) return Errors.VALIDATION_ERROR(reply, 'endAt must be after startAt')
  if (submissionCloseAt < submissionOpenAt) return Errors.VALIDATION_ERROR(reply, 'submissionCloseAt must be >= submissionOpenAt')
  const payload = request.user as { sub: number }
  const t = await repo.createTournament(this.prisma, {
    title: b.title, description: b.description, exerciseId: b.exerciseId,
    startAt, endAt, submissionOpenAt, submissionCloseAt,
    scoringMethod: (b.scoringMethod ?? 'SUM') as ScoringMethod,
    createdBy: payload.sub,
    teams: b.teams.map((tm, i) => ({ name: tm.name, ordinal: i })),
  })
  return sendCreated(reply, svc.toTournamentDetail(t))
}

// PATCH /api/v1/tournaments/:tournamentId
export async function patchTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { title?: string; description?: string; exerciseId?: number; startAt?: string; endAt?: string; submissionOpenAt?: string; submissionCloseAt?: string; scoringMethod?: string; status?: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const b = request.body
  const validStatuses = ['draft', 'registration_open', 'registration_closed', 'active', 'finished']
  if (b.status !== undefined && !validStatuses.includes(b.status)) return Errors.VALIDATION_ERROR(reply, 'Invalid status')
  const data: Record<string, unknown> = {}
  if (b.title !== undefined)            data.title            = b.title
  if (b.description !== undefined)      data.description      = b.description
  if (b.exerciseId !== undefined)       data.exerciseId       = b.exerciseId
  if (b.scoringMethod !== undefined)    data.scoringMethod    = b.scoringMethod as ScoringMethod
  if (b.startAt !== undefined)          data.startAt          = new Date(b.startAt)
  if (b.endAt !== undefined)            data.endAt            = new Date(b.endAt)
  if (b.submissionOpenAt !== undefined) data.submissionOpenAt = new Date(b.submissionOpenAt)
  if (b.submissionCloseAt !== undefined) data.submissionCloseAt = new Date(b.submissionCloseAt)
  if (b.status !== undefined)           data.status           = b.status
  await repo.updateTournament(this.prisma, id, data as Parameters<typeof repo.updateTournament>[2])
  const full = await repo.findTournamentById(this.prisma, id)
  return sendOk(reply, svc.toTournamentDetail(full!))
}

// DELETE /api/v1/tournaments/:tournamentId
export async function deleteTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  await repo.hardDeleteTournament(this.prisma, id)
  return sendNoContent(reply)
}

// POST /api/v1/tournaments/:tournamentId/registration/open
export async function openRegistration(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (!svc.canTransition(t.status, 'registration_open')) return Errors.INVALID_STATUS_TRANSITION(reply)
  await repo.updateTournament(this.prisma, id, { status: 'registration_open' })
  return sendOk(reply, { tournamentId: id, status: 'registration_open' })
}

// POST /api/v1/tournaments/:tournamentId/registration/close
export async function closeRegistration(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (!svc.canTransition(t.status, 'registration_closed')) return Errors.INVALID_STATUS_TRANSITION(reply)
  await repo.updateTournament(this.prisma, id, { status: 'registration_closed' })
  return sendOk(reply, { tournamentId: id, status: 'registration_closed' })
}

// POST /api/v1/tournaments/:tournamentId/start
export async function startTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { force?: boolean } }>, reply: FastifyReply) {
  const id    = parseInt(request.params.tournamentId, 10)
  const t     = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (!svc.canTransition(t.status, 'active')) return Errors.INVALID_STATUS_TRANSITION(reply)
  if (!request.body?.force && new Date() < t.startAt) return Errors.START_TIME_NOT_REACHED(reply)
  await repo.updateTournament(this.prisma, id, { status: 'active' })
  return sendOk(reply, { tournamentId: id, status: 'active' })
}

// POST /api/v1/tournaments/:tournamentId/finish
export async function finishTournament(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { force?: boolean; reason?: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.tournamentId, 10)
  const t  = await repo.findTournamentRaw(this.prisma, id)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (!svc.canTransition(t.status, 'finished')) return Errors.INVALID_STATUS_TRANSITION(reply)
  if (!request.body?.force && new Date() < t.endAt) return Errors.END_TIME_NOT_REACHED(reply)

  // Compute winner
  const teams = await this.prisma.team.findMany({ where: { tournamentId: id } })
  const results = await this.prisma.result.findMany({ where: { tournamentId: id } })

  let winnerTeamId: number | undefined
  if (teams.length === 2) {
    const scores = teams.map((team) => {
      const teamResults = results.filter((r) => r.teamId === team.id)
      const sum         = teamResults.reduce((a, r) => a + r.finalRepetitions, 0)
      const avg         = teamResults.length ? sum / teamResults.length : 0
      return { teamId: team.id, score: t.scoringMethod === 'SUM' ? sum : avg }
    })
    scores.sort((a, b) => b.score - a.score)
    winnerTeamId = scores[0].teamId
  }

  await this.prisma.$transaction(async (tx) => {
    await tx.tournament.update({
      where: { id },
      data:  { status: 'finished', finishedAt: new Date(), winnerTeamId: winnerTeamId ?? null },
    })
    // Award achievements
    if (winnerTeamId) {
      const winners = results.filter((r) => r.teamId === winnerTeamId)
      for (const r of winners) {
        await tx.achievement.upsert({
          where:  { userId_tournamentId_type: { userId: r.userId, tournamentId: id, type: 'TEAM_CUP' } },
          create: { userId: r.userId, tournamentId: id, type: 'TEAM_CUP' },
          update: {},
        })
      }
    }
    const sorted = [...results].sort((a, b) => b.finalRepetitions - a.finalRepetitions)
    const medals = ['GOLD', 'SILVER', 'BRONZE'] as const
    for (let i = 0; i < Math.min(3, sorted.length); i++) {
      await tx.achievement.upsert({
        where:  { userId_tournamentId_type: { userId: sorted[i].userId, tournamentId: id, type: medals[i] } },
        create: { userId: sorted[i].userId, tournamentId: id, type: medals[i] },
        update: {},
      })
    }
    await tx.outboxEvent.create({
      data: {
        type:         'tournament.finished',
        tournamentId: id,
        payloadJson:  { tournamentId: id, winnerTeamId: winnerTeamId ?? null },
      },
    })
  })

  return sendOk(reply, { tournamentId: id, status: 'finished', winnerTeamId: winnerTeamId ?? null })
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
    items: page.map((r) => ({
      user:             { id: r.user.id, displayName: r.user.fullName },
      teamId:           r.teamId,
      repetitions:      r.repetitions,
      finalRepetitions: r.finalRepetitions,
      resultId:         r.id,
    })),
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

// PATCH /api/v1/tournaments/:tournamentId/teams/:teamId
export async function patchTeam(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string; teamId: string }; Body: { name: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const teamId       = parseInt(request.params.teamId, 10)
  const t            = await repo.findTournamentRaw(this.prisma, tournamentId)
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status === 'active' || t.status === 'finished') return Errors.TEAM_IMMUTABLE(reply)
  const team = await repo.findTeamById(this.prisma, teamId, tournamentId)
  if (!team) return Errors.TEAM_NOT_FOUND(reply)
  const updated = await repo.updateTeam(this.prisma, teamId, { name: request.body.name })
  return sendOk(reply, { id: updated.id, name: updated.name, ordinal: updated.ordinal })
}
