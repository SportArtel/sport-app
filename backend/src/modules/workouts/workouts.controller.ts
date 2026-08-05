import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'

/**
 * Дневник тренировок — личные ежедневные записи вне турниров.
 *
 * Эти записи намеренно не участвуют ни в подсчёте уровня, ни в подсчёте турниров:
 * их никто не проверяет и видео к ним нет. Влияй они на уровень — его можно было бы
 * занижать десятком лёгких подходов ради дарового прироста в ближайшем турнире.
 * Поэтому дневник живёт отдельной таблицей, и сервис подсчёта о нём не знает.
 */

const MAX_REPS = 10_000

/** Календарный день без времени: дневник живёт по датам, а не по меткам времени. */
function parseDay(value: string | undefined): Date | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return isNaN(d.getTime()) ? null : d
}

const toDto = (w: { id: number; exerciseId: number; performedOn: Date; repetitions: number; note: string | null }) => ({
  id:          w.id,
  exerciseId:  w.exerciseId,
  performedOn: w.performedOn.toISOString().slice(0, 10),
  repetitions: w.repetitions,
  note:        w.note,
})

// GET /api/v1/me/workouts?exerciseId=&days=
export async function listMyWorkouts(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string; days?: string } }>, reply: FastifyReply) {
  const payload    = request.user as { sub: number }
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  const days = Math.min(Math.max(parseInt(request.query.days ?? '180', 10) || 180, 1), 3650)
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const items = await this.prisma.workoutEntry.findMany({
    where:   { userId: payload.sub, exerciseId, performedOn: { gte: from } },
    orderBy: { performedOn: 'asc' },
  })

  const reps = items.map((i) => i.repetitions)
  return sendOk(reply, {
    items: items.map(toDto),
    totals: {
      entries: items.length,
      best:    reps.length ? Math.max(...reps) : null,
      total:   reps.reduce((a, b) => a + b, 0),
      // Средний результат за период — ориентир для самого участника,
      // на турнирный уровень он не влияет.
      average: reps.length ? Math.round((reps.reduce((a, b) => a + b, 0) / reps.length) * 100) / 100 : null,
    },
  })
}

// PUT /api/v1/me/workouts
export async function saveMyWorkout(this: FastifyInstance, request: FastifyRequest<{ Body: { exerciseId?: number; performedOn?: string; repetitions?: number; note?: string } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const b = request.body

  if (!b.exerciseId) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')
  if (typeof b.repetitions !== 'number' || b.repetitions < 0 || b.repetitions > MAX_REPS) {
    return Errors.VALIDATION_ERROR(reply, `repetitions must be between 0 and ${MAX_REPS}`)
  }

  const performedOn = parseDay(b.performedOn) ?? parseDay(new Date().toISOString().slice(0, 10))!
  // Записать тренировку задним числом можно, наперёд — нет.
  const today = parseDay(new Date().toISOString().slice(0, 10))!
  if (performedOn > today) return Errors.VALIDATION_ERROR(reply, 'Нельзя записать тренировку будущей датой')

  const exercise = await this.prisma.exercise.findFirst({ where: { id: b.exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  const existing = await this.prisma.workoutEntry.findUnique({
    where: { userId_exerciseId_performedOn: { userId: payload.sub, exerciseId: b.exerciseId, performedOn } },
  })

  // Одна запись на упражнение в день: повторная отправка правит существующую.
  const saved = await this.prisma.workoutEntry.upsert({
    where:  { userId_exerciseId_performedOn: { userId: payload.sub, exerciseId: b.exerciseId, performedOn } },
    create: { userId: payload.sub, exerciseId: b.exerciseId, performedOn, repetitions: b.repetitions, note: b.note ?? null },
    update: { repetitions: b.repetitions, note: b.note ?? null },
  })

  return existing ? sendOk(reply, toDto(saved)) : sendCreated(reply, toDto(saved))
}

// DELETE /api/v1/me/workouts/:workoutId
export async function deleteMyWorkout(this: FastifyInstance, request: FastifyRequest<{ Params: { workoutId: string } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.workoutId, 10)

  // Дневник — личная запись, удалять её можно свободно: на турниры она не влияет.
  const entry = await this.prisma.workoutEntry.findFirst({ where: { id, userId: payload.sub } })
  if (!entry) return Errors.WORKOUT_NOT_FOUND(reply)

  await this.prisma.workoutEntry.delete({ where: { id } })
  return sendNoContent(reply)
}
