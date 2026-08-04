import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { ScoringMethod, TournamentSchedule } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { addDays, renderTitle, runSchedule } from '../../services/tournamentSchedule.service.js'

type ScheduleWithExercise = TournamentSchedule & { exercise?: { id: number; name: string } | null }

function toDto(s: ScheduleWithExercise) {
  const endAt = new Date(s.nextStartAt.getTime() + s.durationMinutes * 60 * 1000)
  return {
    id:              s.id,
    title:           s.title,
    description:     s.description,
    exerciseId:      s.exerciseId,
    exerciseName:    s.exercise?.name ?? null,
    scoringMethod:   s.scoringMethod,
    teamAName:       s.teamAName,
    teamBName:       s.teamBName,
    intervalDays:    s.intervalDays,
    durationMinutes: s.durationMinutes,
    createAheadDays: s.createAheadDays,
    nextStartAt:     s.nextStartAt.toISOString(),
    nextEndAt:       endAt.toISOString(),
    /// Как будет называться следующий турнир — чтобы админ увидел шаблон в действии.
    nextTitle:       renderTitle(s.title, s.nextStartAt, endAt),
    /// Когда конвейер создаст следующий турнир.
    nextCreateAt:    addDays(s.nextStartAt, -s.createAheadDays).toISOString(),
    isActive:        s.isActive,
    lastTournamentId: s.lastTournamentId,
    lastRunAt:       s.lastRunAt?.toISOString() ?? null,
    createdAt:       s.createdAt.toISOString(),
  }
}

type Body = {
  title?: string; description?: string | null; exerciseId?: number
  scoringMethod?: string; teamAName?: string; teamBName?: string
  intervalDays?: number; durationMinutes?: number; createAheadDays?: number
  nextStartAt?: string; isActive?: boolean
}

export async function listSchedules(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const items = await this.prisma.tournamentSchedule.findMany({
    where:   { deletedAt: null },
    include: { exercise: { select: { id: true, name: true } } },
    orderBy: { id: 'desc' },
  })
  return sendOk(reply, { items: items.map(toDto) })
}

export async function createSchedule(this: FastifyInstance, request: FastifyRequest<{ Body: Body }>, reply: FastifyReply) {
  const b = request.body
  if (!b.title)                      return Errors.VALIDATION_ERROR(reply, 'title is required')
  if (!b.exerciseId)                 return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')
  if (!b.nextStartAt)                return Errors.VALIDATION_ERROR(reply, 'nextStartAt is required')
  if (!b.durationMinutes || b.durationMinutes <= 0) return Errors.VALIDATION_ERROR(reply, 'durationMinutes must be positive')
  if (b.intervalDays !== undefined && b.intervalDays < 1) return Errors.VALIDATION_ERROR(reply, 'intervalDays must be at least 1')

  const exercise = await this.prisma.exercise.findFirst({ where: { id: b.exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  const payload = request.user as { sub: number }
  const created = await this.prisma.tournamentSchedule.create({
    data: {
      title:           b.title,
      description:     b.description ?? null,
      exerciseId:      b.exerciseId,
      scoringMethod:   (b.scoringMethod ?? 'DEVIATION_SUM') as ScoringMethod,
      teamAName:       b.teamAName || 'Команда A',
      teamBName:       b.teamBName || 'Команда B',
      intervalDays:    b.intervalDays ?? 7,
      durationMinutes: b.durationMinutes,
      createAheadDays: b.createAheadDays ?? 7,
      nextStartAt:     new Date(b.nextStartAt),
      isActive:        b.isActive ?? true,
      createdBy:       payload.sub,
    },
    include: { exercise: { select: { id: true, name: true } } },
  })
  return sendCreated(reply, toDto(created))
}

export async function patchSchedule(this: FastifyInstance, request: FastifyRequest<{ Params: { scheduleId: string }; Body: Body }>, reply: FastifyReply) {
  const id = parseInt(request.params.scheduleId, 10)
  const existing = await this.prisma.tournamentSchedule.findFirst({ where: { id, deletedAt: null } })
  if (!existing) return Errors.SCHEDULE_NOT_FOUND(reply)

  const b = request.body
  const data: Record<string, unknown> = {}
  if (b.title !== undefined)           data.title           = b.title
  if (b.description !== undefined)     data.description     = b.description
  if (b.exerciseId !== undefined)      data.exerciseId      = b.exerciseId
  if (b.scoringMethod !== undefined)   data.scoringMethod   = b.scoringMethod as ScoringMethod
  if (b.teamAName !== undefined)       data.teamAName       = b.teamAName
  if (b.teamBName !== undefined)       data.teamBName       = b.teamBName
  if (b.intervalDays !== undefined)    data.intervalDays    = b.intervalDays
  if (b.durationMinutes !== undefined) data.durationMinutes = b.durationMinutes
  if (b.createAheadDays !== undefined) data.createAheadDays = b.createAheadDays
  if (b.nextStartAt !== undefined)     data.nextStartAt     = new Date(b.nextStartAt)
  if (b.isActive !== undefined)        data.isActive        = b.isActive

  const updated = await this.prisma.tournamentSchedule.update({
    where:   { id },
    data,
    include: { exercise: { select: { id: true, name: true } } },
  })
  return sendOk(reply, toDto(updated))
}

/** Остановка и запуск конвейера — то же поле isActive, но отдельными действиями для ясности. */
export function setScheduleActive(active: boolean) {
  return async function (this: FastifyInstance, request: FastifyRequest<{ Params: { scheduleId: string } }>, reply: FastifyReply) {
    const id = parseInt(request.params.scheduleId, 10)
    const existing = await this.prisma.tournamentSchedule.findFirst({ where: { id, deletedAt: null } })
    if (!existing) return Errors.SCHEDULE_NOT_FOUND(reply)
    const updated = await this.prisma.tournamentSchedule.update({
      where:   { id },
      data:    { isActive: active },
      include: { exercise: { select: { id: true, name: true } } },
    })
    return sendOk(reply, toDto(updated))
  }
}

/** Создать следующий турнир немедленно, не дожидаясь планировщика. */
export async function runScheduleNow(this: FastifyInstance, request: FastifyRequest<{ Params: { scheduleId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.scheduleId, 10)
  const schedule = await this.prisma.tournamentSchedule.findFirst({ where: { id, deletedAt: null } })
  if (!schedule) return Errors.SCHEDULE_NOT_FOUND(reply)

  // Игнорируем createAheadDays: админ явно попросил создать сейчас. Ровно один турнир —
  // иначе снятое ограничение по сроку создало бы сразу всю ленту вперёд.
  const result = await runSchedule(this.prisma, { ...schedule, createAheadDays: 100000 }, new Date(), 1)
  return sendOk(reply, {
    created: result.created.map((c) => ({ ...c, startAt: c.startAt.toISOString() })),
    skipped: result.skipped,
  })
}

export async function deleteSchedule(this: FastifyInstance, request: FastifyRequest<{ Params: { scheduleId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.scheduleId, 10)
  const existing = await this.prisma.tournamentSchedule.findFirst({ where: { id, deletedAt: null } })
  if (!existing) return Errors.SCHEDULE_NOT_FOUND(reply)
  // Мягкое удаление: уже созданные этим расписанием турниры остаются нетронутыми.
  await this.prisma.tournamentSchedule.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } })
  return sendNoContent(reply)
}
