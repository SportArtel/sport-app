import type { PrismaClient } from '@prisma/client'

export async function findParticipation(prisma: PrismaClient, tournamentId: number, userId: number) {
  return prisma.participation.findUnique({ where: { tournamentId_userId: { tournamentId, userId } } })
}

export async function createParticipation(prisma: PrismaClient, tournamentId: number, userId: number, teamId: number) {
  return prisma.participation.create({ data: { tournamentId, userId, teamId } })
}

export async function updateParticipation(prisma: PrismaClient, id: number, data: { teamId?: number; leftAt?: Date | null }) {
  return prisma.participation.update({ where: { id }, data })
}

export async function findParticipations(
  prisma: PrismaClient,
  tournamentId: number,
  opts: { teamId?: number; limit: number; cursor?: number },
) {
  const where: Record<string, unknown> = { tournamentId, leftAt: null }
  if (opts.teamId) where.teamId = opts.teamId
  if (opts.cursor) where.id     = { gt: opts.cursor }
  return prisma.participation.findMany({
    where,
    take:    opts.limit + 1,
    orderBy: { joinedAt: 'asc' },
    include: { user: true, team: true },
  })
}
