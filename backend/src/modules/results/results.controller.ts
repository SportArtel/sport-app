import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated } from '../../common/http/reply.js'
import * as repo from './results.repo.js'
import { saveAndConvertVideo, getVideoUrl, deleteVideo } from '../../services/video.service.js'
import { computeBaseline, lockTournament, pickTeamForJoin } from '../../services/scoring.service.js'

type VideoInput = {
  provider?: string; externalId?: string; url?: string
  durationSec?: number; uploadedAt?: string; contentHash?: string
}

function videoFields(v: VideoInput) {
  return {
    videoProvider:    v.provider,
    videoExternalId:  v.externalId,
    videoUrl:         v.url,
    videoDurationSec: v.durationSec,
    videoUploadedAt:  v.uploadedAt ? new Date(v.uploadedAt) : undefined,
    videoContentHash: v.contentHash,
  }
}

function toResultDto(r: Awaited<ReturnType<typeof repo.findResultById>>) {
  if (!r) return null
  return {
    id: r.id, tournamentId: r.tournamentId, userId: r.userId, teamId: r.teamId,
    repetitions: r.repetitions, finalRepetitions: r.finalRepetitions,
    isVideoEdited: r.isVideoEdited, submittedAt: r.submittedAt.toISOString(),
  }
}

export async function getResultById(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.resultId, 10)
  if (isNaN(id)) return Errors.RESULT_NOT_FOUND(reply)
  const r = await this.prisma.result.findUnique({
    where: { id },
    include: { user: true },
  })
  if (!r) return Errors.RESULT_NOT_FOUND(reply)
  return sendOk(reply, {
    id: r.id,
    tournamentId: r.tournamentId,
    userId: r.userId,
    teamId: r.teamId,
    repetitions: r.repetitions,
    finalRepetitions: r.finalRepetitions,
    isVideoEdited: r.isVideoEdited,
    videoUrl: r.videoUrl,
    submittedAt: r.submittedAt.toISOString(),
    user: { id: r.user.id, displayName: r.user.fullName, avatarUrl: r.user.avatarUrl },
  })
}

/**
 * Отправка результата в турнир закрыта.
 *
 * Турниры больше не проводятся: соревнование считается по неделям автоматически, а результат
 * недели складывается из записанных подходов. Эндпоинт оставлен, чтобы старые клиенты получали
 * внятную причину, а не 404, и знали, куда идти.
 */

export async function listResults(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Querystring: { teamId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const items = await repo.findResults(this.prisma, tournamentId, {
    teamId: request.query.teamId ? parseInt(request.query.teamId, 10) : undefined,
    limit,
    cursor: request.query.cursor ? parseInt(request.query.cursor, 10) : undefined,
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((r) => ({
      id: r.id, userId: r.userId, teamId: r.teamId,
      user: { id: r.user.id, displayName: r.user.fullName },
      repetitions: r.repetitions, finalRepetitions: r.finalRepetitions,
      isVideoEdited: r.isVideoEdited, submittedAt: r.submittedAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
