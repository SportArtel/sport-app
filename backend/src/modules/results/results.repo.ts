import type { PrismaClient } from '@prisma/client'

export async function findResultByParticipation(prisma: PrismaClient, participationId: number) {
  return prisma.result.findUnique({ where: { participationId } })
}

export async function findResultById(prisma: PrismaClient, id: number) {
  return prisma.result.findUnique({ where: { id } })
}

export async function createResult(
  prisma: PrismaClient,
  data: {
    tournamentId: number; participationId: number; userId: number; teamId: number
    repetitions: number
    videoProvider?: string; videoExternalId?: string; videoUrl?: string
    videoDurationSec?: number; videoUploadedAt?: Date; videoContentHash?: string
  },
) {
  return prisma.result.create({
    data: { ...data, finalRepetitions: data.repetitions },
  })
}

export async function updateResultVideo(
  prisma: PrismaClient,
  id: number,
  data: {
    videoProvider?: string; videoExternalId?: string; videoUrl?: string
    videoDurationSec?: number; videoUploadedAt?: Date; videoContentHash?: string
    isVideoEdited?: boolean; videoEditedAt?: Date
  },
) {
  return prisma.result.update({ where: { id }, data })
}

export async function findResults(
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
    include: { user: true },
  })
}
