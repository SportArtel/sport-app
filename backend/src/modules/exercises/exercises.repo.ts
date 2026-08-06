import type { PrismaClient, Measurement } from '@prisma/client'

export async function findExerciseById(prisma: PrismaClient, id: number) {
  return prisma.exercise.findFirst({ where: { id, deletedAt: null } })
}

export async function findExercises(
  prisma: PrismaClient,
  opts: { q?: string; isActive?: boolean; limit: number; cursor?: number },
) {
  const where: Record<string, unknown> = { deletedAt: null }
  if (opts.isActive !== undefined) where.isActive = opts.isActive
  if (opts.q) where.name = { contains: opts.q, mode: 'insensitive' }
  if (opts.cursor) where.id = { gt: opts.cursor }
  return prisma.exercise.findMany({
    where,
    take:    opts.limit + 1,
    orderBy: { id: 'asc' },
  })
}

export async function findExerciseByName(prisma: PrismaClient, name: string) {
  return prisma.exercise.findUnique({ where: { name } })
}

export async function createExercise(
  prisma: PrismaClient,
  data: { name: string; description?: string; rules?: string; isActive?: boolean; measurement?: Measurement },
) {
  return prisma.exercise.create({ data })
}

export async function updateExercise(
  prisma: PrismaClient,
  id: number,
  data: { name?: string; description?: string; rules?: string; isActive?: boolean; measurement?: Measurement },
) {
  return prisma.exercise.update({ where: { id }, data })
}

export async function softDeleteExercise(prisma: PrismaClient, id: number) {
  return prisma.exercise.update({ where: { id }, data: { deletedAt: new Date() } })
}
