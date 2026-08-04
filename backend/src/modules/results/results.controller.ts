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
 * Отправка результата — она же вступление в турнир.
 *
 * Предварительной записи нет: если участия ещё нет, оно создаётся здесь же, и команда
 * назначается автоматически по ожидаемой силе составов (docs/logics.md 2.3). Всё это делается
 * в одной транзакции с блокировкой турнира, иначе две одновременные отправки увидят одинаковые
 * суммы и уедут в одну и ту же команду.
 *
 * Повторная отправка засчитывается, если результат больше предыдущего: за неделю человек
 * тренируется и может улучшиться. Только вверх — понижение позволяло бы занижать свой уровень
 * ради лёгкого прироста в следующих турнирах.
 *
 * Улучшение не трогает команду и снимок уровня: они зафиксированы первой отправкой.
 */
export async function submitResult(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { repetitions: number; video?: VideoInput } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status !== 'active') return Errors.TOURNAMENT_NOT_ACTIVE(reply)
  const now = new Date()
  if (now < t.submissionOpenAt || now > t.submissionCloseAt) return Errors.SUBMISSION_WINDOW_CLOSED(reply)

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  // baseline считается вне транзакции: он смотрит только на завершённые турниры,
  // поэтому отправляемый сейчас результат в него попасть не может.
  const snapshot = await computeBaseline(this.prisma, payload.sub, t.exerciseId)

  const outcome = await this.prisma.$transaction(async (tx) => {
    await lockTournament(tx, tournamentId)

    let p = await tx.participation.findUnique({ where: { tournamentId_userId: { tournamentId, userId: payload.sub } } })
    if (!p) {
      const teamId = await pickTeamForJoin(tx, tournamentId, payload.sub)
      if (teamId === null) return { error: 'NO_TEAMS' as const }
      p = await tx.participation.create({
        data: {
          tournamentId, userId: payload.sub, teamId,
          baseline:           snapshot.baseline,
          assignmentBaseline: snapshot.assignmentBaseline,
          baselineN:          snapshot.baselineN,
          weight:             snapshot.weight,
        },
      })
    }

    const existing = await tx.result.findUnique({ where: { participationId: p.id } })

    if (existing) {
      // Исправленный модератором результат обратно не поднимаем: разбирается администратор.
      if (existing.adjustedAt) return { error: 'ADJUSTED' as const }
      if (request.body.repetitions <= existing.repetitions) {
        return { error: 'NOT_AN_IMPROVEMENT' as const, current: existing.repetitions }
      }
      const result = await tx.result.update({
        where: { id: existing.id },
        data:  {
          repetitions:      request.body.repetitions,
          finalRepetitions: request.body.repetitions,
          submittedAt:      new Date(),
          ...(request.body.video ? videoFields(request.body.video) : {}),
        },
      })
      return { result, participation: p, improvedFrom: existing.repetitions }
    }

    const result = await tx.result.create({
      data: {
        tournamentId, participationId: p.id, userId: payload.sub, teamId: p.teamId,
        repetitions:      request.body.repetitions,
        finalRepetitions: request.body.repetitions,
        ...(request.body.video ? videoFields(request.body.video) : {}),
      },
    })
    return { result, participation: p, improvedFrom: null }
  })

  if ('error' in outcome) {
    if (outcome.error === 'NO_TEAMS') return Errors.TEAM_NOT_FOUND(reply)
    if (outcome.error === 'ADJUSTED') return Errors.RESULT_ADJUSTED(reply)
    return Errors.NOT_AN_IMPROVEMENT(reply, outcome.current ?? 0)
  }

  const team = await this.prisma.team.findUnique({ where: { id: outcome.participation.teamId } })
  const body = {
    ...toResultDto(outcome.result),
    team: team ? { id: team.id, name: team.name, ordinal: team.ordinal } : null,
    // Снимок уровня берётся из участия: при улучшении он остался от первой отправки.
    baseline:     outcome.participation.baseline === null ? null : Number(outcome.participation.baseline),
    baselineN:    outcome.participation.baselineN,
    improvedFrom: outcome.improvedFrom,
  }
  return outcome.improvedFrom === null ? sendCreated(reply, body) : sendOk(reply, body)
}

export async function getMyResult(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const p = await this.prisma.participation.findUnique({ where: { tournamentId_userId: { tournamentId, userId: payload.sub } } })
  if (!p) return Errors.NOT_PARTICIPATING(reply)
  const r = await repo.findResultByParticipation(this.prisma, p.id)
  if (!r) return Errors.RESULT_NOT_FOUND(reply)
  return sendOk(reply, toResultDto(r))
}

export async function updateMyVideo(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string }; Body: { video: VideoInput } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  const now = new Date()
  if (now > t.submissionCloseAt) return Errors.SUBMISSION_WINDOW_CLOSED(reply)
  const p = await this.prisma.participation.findUnique({ where: { tournamentId_userId: { tournamentId, userId: payload.sub } } })
  if (!p) return Errors.NOT_PARTICIPATING(reply)
  const r = await repo.findResultByParticipation(this.prisma, p.id)
  if (!r) return Errors.RESULT_NOT_FOUND(reply)
  const updated = await repo.updateResultVideo(this.prisma, r.id, {
    ...videoFields(request.body.video),
    isVideoEdited: true,
    videoEditedAt: new Date(),
  })
  return sendOk(reply, toResultDto(updated))
}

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

export async function uploadVideo(this: FastifyInstance, request: FastifyRequest<{ Params: { tournamentId: string } }>, reply: FastifyReply) {
  const tournamentId = parseInt(request.params.tournamentId, 10)
  const payload      = request.user as { sub: number }
  const t = await this.prisma.tournament.findFirst({ where: { id: tournamentId, deletedAt: null } })
  if (!t) return Errors.TOURNAMENT_NOT_FOUND(reply)
  if (t.status !== 'active') return Errors.TOURNAMENT_IMMUTABLE(reply)
  const now = new Date()
  if (now > t.submissionCloseAt) return Errors.SUBMISSION_WINDOW_CLOSED(reply)
  const p = await this.prisma.participation.findUnique({ where: { tournamentId_userId: { tournamentId, userId: payload.sub } } })
  if (!p || p.leftAt) return Errors.NOT_PARTICIPATING(reply)
  const r = await repo.findResultByParticipation(this.prisma, p.id)
  if (!r) return Errors.RESULT_NOT_FOUND(reply)

  const file = await request.file()
  if (!file) return reply.status(400).send({ status: 400, code: 'NO_FILE', detail: 'No video file provided' })
  if (!file.mimetype.startsWith('video/')) return reply.status(400).send({ status: 400, code: 'INVALID_TYPE', detail: 'File must be a video' })

  try {
    // Delete old video if exists
    if (r.videoUrl) {
      const oldFileName = r.videoUrl.split('/').pop()
      if (oldFileName) await deleteVideo(oldFileName)
    }

    const meta = JSON.parse(await saveAndConvertVideo(file, r.id))
    const videoUrl = getVideoUrl(meta.fileName)

    const updated = await repo.updateResultVideo(this.prisma, r.id, {
      videoUrl,
      videoDurationSec: meta.durationSec,
      videoUploadedAt: new Date(),
      isVideoEdited: !!r.videoUrl,
      videoEditedAt: r.videoUrl ? new Date() : undefined,
    })
    return sendOk(reply, { ...toResultDto(updated), videoUrl })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
      return reply.status(413).send({ status: 413, code: 'FILE_TOO_LARGE', detail: 'Video file exceeds 500 MB limit' })
    }
    request.log.error(err, 'Video upload failed')
    return reply.status(500).send({ status: 500, code: 'UPLOAD_FAILED', detail: 'Video processing failed' })
  }
}

export async function adminAdjustResult(this: FastifyInstance, request: FastifyRequest<{ Params: { resultId: string }; Body: { finalRepetitions: number; reason: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.resultId, 10)
  const r  = await repo.findResultById(this.prisma, id)
  if (!r) return Errors.RESULT_NOT_FOUND(reply)
  const t = await this.prisma.tournament.findFirst({ where: { id: r.tournamentId } })
  if (t?.status === 'finished') return Errors.TOURNAMENT_FINISHED(reply)
  if (request.body.finalRepetitions > r.repetitions) return Errors.FINAL_EXCEEDS_ORIGINAL(reply)
  const payload = request.user as { sub: number }
  const updated = await this.prisma.result.update({
    where: { id },
    data:  {
      finalRepetitions: request.body.finalRepetitions,
      adjustedAt:       new Date(),
      adjustedBy:       payload.sub,
      adjustReason:     request.body.reason,
    },
  })
  return sendOk(reply, {
    id: updated.id, repetitions: updated.repetitions,
    finalRepetitions: updated.finalRepetitions,
    adjustedAt: updated.adjustedAt?.toISOString(),
    adjustedBy: updated.adjustedBy,
    adjustReason: updated.adjustReason,
  })
}
