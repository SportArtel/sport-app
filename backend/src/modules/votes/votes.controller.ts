import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { VoteType } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendNoContent } from '../../common/http/reply.js'


export async function getVotes(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string } }>, reply: FastifyReply) {
  const resultId = parseInt(request.params.resultId, 10)
  const payload  = request.user as { sub: number } | undefined

  const votes = await this.prisma.vote.findMany({
    where: { resultId },
    include: { user: { select: { id: true, fullName: true, avatarUrl: true } } },
  })

  const myVote = payload ? votes.find((v) => v.userId === payload.sub) : undefined
  const likes    = votes.filter((v) => v.type === 'LIKE')
  const dislikes = votes.filter((v) => v.type === 'DISLIKE')

  return sendOk(reply, {
    myVote: myVote ? { type: myVote.type, reasonCode: myVote.reasonCode } : null,
    counts: { likes: likes.length, dislikes: dislikes.length },
    voters: likes.map((v) => ({
      id: v.user.id,
      displayName: v.user.fullName,
      avatarUrl: v.user.avatarUrl,
    })),
  })
}
