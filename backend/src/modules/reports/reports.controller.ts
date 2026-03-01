import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated } from '../../common/http/reply.js'

export async function createReport(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string }; Body: { reasonCode: string; comment?: string } }>, reply: FastifyReply) {
  const resultId = parseInt(request.params.resultId, 10)
  const payload  = request.user as { sub: number }
  const result   = await this.prisma.result.findUnique({ where: { id: resultId } })
  if (!result) return Errors.RESULT_NOT_FOUND(reply)
  const existing = await this.prisma.report.findFirst({
    where: { resultId, reporterId: payload.sub, status: 'pending' },
  })
  if (existing) return Errors.REPORT_ALREADY_EXISTS(reply)
  const r = await this.prisma.report.create({
    data: { resultId, reporterId: payload.sub, reasonCode: request.body.reasonCode, comment: request.body.comment },
  })
  return sendCreated(reply, { id: r.id, status: r.status, createdAt: r.createdAt.toISOString() })
}

export async function listAdminReports(this: FastifyInstance, request: FastifyRequest<{ Querystring: { status?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  if (request.query.status) where.status = request.query.status
  if (request.query.cursor) where.id     = { gt: parseInt(request.query.cursor, 10) }
  const items = await this.prisma.report.findMany({
    where,
    take:    limit + 1,
    orderBy: { createdAt: 'desc' },
    include: { reporter: true, result: true },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((r) => ({
      id: r.id, status: r.status, reasonCode: r.reasonCode,
      reporter: r.reporter ? { id: r.reporter.id, displayName: r.reporter.fullName } : null,
      result:   { id: r.result.id, userId: r.result.userId },
      createdAt: r.createdAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function getAdminReport(this: FastifyInstance, request: FastifyRequest<{ Params: { reportId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.reportId, 10)
  const r  = await this.prisma.report.findUnique({
    where:   { id },
    include: { reporter: true, result: true },
  })
  if (!r) return Errors.REPORT_NOT_FOUND(reply)
  return sendOk(reply, {
    id: r.id, status: r.status, reasonCode: r.reasonCode, comment: r.comment,
    reporter: r.reporter ? { id: r.reporter.id, displayName: r.reporter.fullName } : null,
    result:   { id: r.result.id, userId: r.result.userId, tournamentId: r.result.tournamentId },
    createdAt: r.createdAt.toISOString(),
  })
}

export async function reviewReport(this: FastifyInstance, request: FastifyRequest<{ Params: { reportId: string }; Body: { decision: string; resolution?: string; actions?: { type: string; resultId: number; finalRepetitions: number; reason: string }[] } }>, reply: FastifyReply) {
  const id      = parseInt(request.params.reportId, 10)
  const payload = request.user as { sub: number }
  const r       = await this.prisma.report.findUnique({ where: { id }, include: { result: true } })
  if (!r) return Errors.REPORT_NOT_FOUND(reply)
  if (r.status !== 'pending') return Errors.REPORT_ALREADY_REVIEWED(reply)

  await this.prisma.$transaction(async (tx) => {
    await tx.report.update({
      where: { id },
      data:  { status: 'reviewed', reviewedAt: new Date(), reviewedBy: payload.sub, resolution: request.body.resolution },
    })
    for (const action of request.body.actions ?? []) {
      if (action.type === 'ADJUST_RESULT') {
        await tx.result.update({
          where: { id: action.resultId },
          data:  { finalRepetitions: action.finalRepetitions, adjustedAt: new Date(), adjustedBy: payload.sub, adjustReason: action.reason },
        })
      }
    }
  })

  const updated = await this.prisma.report.findUnique({ where: { id } })
  return sendOk(reply, { id: updated!.id, status: updated!.status, resolution: updated!.resolution })
}
