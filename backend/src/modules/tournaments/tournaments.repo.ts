import type { PrismaClient, TournamentStatus, ScoringMethod } from '@prisma/client'

const tournamentInclude = {
  exercise: true,
  teams:    true,
} as const

export async function findTournaments(
  prisma: PrismaClient,
  opts: { status?: string; exerciseId?: number; limit: number; cursor?: number },
) {
  const where: Record<string, unknown> = { deletedAt: null, status: { not: 'draft' } }
  if (opts.status)     where.status     = opts.status
  if (opts.exerciseId) where.exerciseId = opts.exerciseId
  if (opts.cursor)     where.id         = { gt: opts.cursor }
  return prisma.tournament.findMany({
    where,
    take:    opts.limit + 1,
    orderBy: { startAt: 'asc' },
    include: { exercise: true, teams: { include: { _count: { select: { participations: true } } } } },
  })
}

export async function findTournamentById(prisma: PrismaClient, id: number) {
  return prisma.tournament.findFirst({
    where:   { id, deletedAt: null },
    include: { exercise: true, teams: { include: { _count: { select: { participations: true } } } } },
  })
}

export async function findTournamentRaw(prisma: PrismaClient, id: number) {
  return prisma.tournament.findFirst({ where: { id, deletedAt: null } })
}

export async function createTournament(
  prisma: PrismaClient,
  data: {
    title: string; description?: string; exerciseId: number
    startAt: Date; endAt: Date; submissionOpenAt: Date; submissionCloseAt: Date
    scoringMethod: ScoringMethod; createdBy?: number
    teams: { name: string; ordinal: number }[]
  },
) {
  const { teams, ...rest } = data
  return prisma.tournament.create({
    data: {
      ...rest,
      teams: { create: teams.map((t, i) => ({ name: t.name, ordinal: i })) },
    },
    include: { exercise: true, teams: { include: { _count: { select: { participations: true } } } } },
  })
}

export async function updateTournament(
  prisma: PrismaClient,
  id: number,
  data: { title?: string; description?: string; status?: TournamentStatus; winnerTeamId?: number; finishedAt?: Date; exerciseId?: number; startAt?: Date; endAt?: Date; submissionOpenAt?: Date; submissionCloseAt?: Date; scoringMethod?: ScoringMethod },
) {
  return prisma.tournament.update({ where: { id }, data })
}

export async function hardDeleteTournament(prisma: PrismaClient, id: number) {
  await prisma.$transaction([
    prisma.achievement.deleteMany({ where: { tournamentId: id } }),
    prisma.report.deleteMany({ where: { result: { tournamentId: id } } }),
    prisma.vote.deleteMany({ where: { result: { tournamentId: id } } }),
    prisma.result.deleteMany({ where: { tournamentId: id } }),
    prisma.participation.deleteMany({ where: { tournamentId: id } }),
    prisma.outboxEvent.deleteMany({ where: { tournamentId: id } }),
    prisma.team.deleteMany({ where: { tournamentId: id } }),
    prisma.tournament.delete({ where: { id } }),
  ])
}

export async function findTeamById(prisma: PrismaClient, teamId: number, tournamentId: number) {
  return prisma.team.findFirst({ where: { id: teamId, tournamentId } })
}

export async function updateTeam(prisma: PrismaClient, id: number, data: { name: string }) {
  return prisma.team.update({ where: { id }, data })
}

export async function findLeaderboard(
  prisma: PrismaClient,
  tournamentId: number,
  opts: { teamId?: number; limit: number; cursor?: number },
) {
  const where: Record<string, unknown> = { tournamentId }
  if (opts.teamId) where.teamId = opts.teamId
  if (opts.cursor) where.id     = { gt: opts.cursor }
  return prisma.result.findMany({
    where,
    take:    opts.limit + 1,
    orderBy: { finalRepetitions: 'desc' },
    // Участие нужно, чтобы показать разбор подсчёта: уровень участника и его прирост.
    include: { user: true, participation: { select: { baseline: true, baselineN: true, weight: true } } },
  })
}
