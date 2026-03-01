import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { VoteType } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendNoContent } from '../../common/http/reply.js'


export async function upsertVote(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string }; Body: { type: string; reasonCode?: string; comment?: string } }>, reply: FastifyReply) {
  const resultId = parseInt(request.params.resultId, 10)
  const payload  = request.user as { sub: number }
  const result   = await this.prisma.result.findUnique({ where: { id: resultId } })
  if (!result) return Errors.RESULT_NOT_FOUND(reply)
  if (result.userId === payload.sub) return Errors.CANNOT_VOTE_OWN(reply)
  if (request.body.type === 'DISLIKE' && !request.body.reasonCode) {
    return Errors.VALIDATION_ERROR(reply, 'reasonCode is required for DISLIKE')
  }
  const vote = await this.prisma.vote.upsert({
    where:  { resultId_userId: { resultId, userId: payload.sub } },
    create: { resultId, userId: payload.sub, type: request.body.type as VoteType, reasonCode: request.body.reasonCode, comment: request.body.comment },
    update: { type: request.body.type as VoteType, reasonCode: request.body.reasonCode, comment: request.body.comment },
  })
  // Auto-create report on DISLIKE
  if (request.body.type === 'DISLIKE' && request.body.reasonCode) {
    await this.prisma.report.upsert({
      where:  { resultId_reporterId_status: { resultId, reporterId: payload.sub, status: 'pending' } } as never,
      create: { resultId, reporterId: payload.sub, reasonCode: request.body.reasonCode, comment: request.body.comment },
      update: {},
    }).catch(() => { /* ignore duplicate */ })
  }
  const counts = await this.prisma.vote.groupBy({
    by: ['type'], where: { resultId }, _count: true,
  })
  const likesCount    = counts.find((c) => c.type === 'LIKE')?._count ?? 0
  const dislikesCount = counts.find((c) => c.type === 'DISLIKE')?._count ?? 0
  return sendOk(reply, {
    resultId,
    myVote: { type: vote.type, reasonCode: vote.reasonCode },
    counts: { likes: likesCount, dislikes: dislikesCount },
  })
}

export async function deleteVote(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string } }>, reply: FastifyReply) {
  const resultId = parseInt(request.params.resultId, 10)
  const payload  = request.user as { sub: number }
  await this.prisma.vote.deleteMany({ where: { resultId, userId: payload.sub } })
  return sendNoContent(reply)
}
