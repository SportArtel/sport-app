import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'

function toDto(a: {
  id: number; type: string; category?: string
  tournamentId: number | null; weekKey?: string | null; exerciseId?: number | null
  awardedAt: Date; metaJson: unknown
}) {
  return {
    id:           a.id,
    type:         a.type,
    // Категория отвечает «за что»: золото за силу и золото за прогресс — разные награды.
    category:     a.category ?? 'ABSOLUTE',
    tournamentId: a.tournamentId,
    weekKey:      a.weekKey ?? null,
    exerciseId:   a.exerciseId ?? null,
    awardedAt:    a.awardedAt.toISOString(),
    meta:         a.metaJson,
  }
}

export async function getMyAchievements(this: FastifyInstance, request: FastifyRequest<{ Querystring: { type?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const limit   = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = { userId: payload.sub }
  if (request.query.type)   where.type = request.query.type
  if (request.query.cursor) where.id   = { gt: parseInt(request.query.cursor, 10) }
  const items = await this.prisma.achievement.findMany({
    where, take: limit + 1, orderBy: { awardedAt: 'desc' },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map(toDto),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function getTournamentAchievements(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const items = await this.prisma.achievement.findMany({
    where:   { tournamentId },
    include: { user: true },
    orderBy: { awardedAt: 'asc' },
  })
  return sendOk(reply, {
    items: items.map((a) => ({
      ...toDto(a),
      user: { id: a.user.id, displayName: a.user.fullName },
    })),
  })
}
