import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { WorkoutSet } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { writeAudit } from '../../common/audit.js'
import { saveAndConvertVideo, getVideoUrl, deleteVideo } from '../../services/video.service.js'
import { weekEndsAt, weekKey, weekRange } from '../../services/week.service.js'
import { ensureWeeklyTeam } from '../../services/weeklyTeam.service.js'

/**
 * Подходы участника — по одному на каждую попытку, с обязательным видео.
 *
 * Подход создаётся вместе с видео одним запросом: раздели их на два шага, и в базе завелись бы
 * подходы без доказательства, которые нельзя ни зачесть, ни оспорить.
 *
 * В зачёт недели идёт лучший подход. Именно это правило делает безопасной запись всего подряд:
 * лишние лёгкие подходы недельный максимум не уменьшают.
 */

const MAX_REPS = 10_000

function parseDay(value: string | undefined | null): Date | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return isNaN(d.getTime()) ? null : d
}

const toDto = (s: WorkoutSet) => ({
  id:          s.id,
  exerciseId:  s.exerciseId,
  performedOn: s.performedOn.toISOString().slice(0, 10),
  repetitions: s.repetitions,
  note:        s.note,
  videoUrl:    s.videoDeletedAt ? null : s.videoUrl,
  videoExpired: s.videoDeletedAt !== null,
  /** Подход снят администратором: в зачёт не идёт, но автор его видит — с причиной. */
  removed:       s.deletedAt !== null,
  removedReason: s.deletedReason,
})

/**
 * Дни с подходами: главная цифра дня — лучший подход, объём — вторая.
 *
 * Снятые администратором подходы в дне видны, но в цифры не входят: автор должен понимать,
 * почему исчезло видео, и при этом видеть тот же зачёт, что видят остальные.
 */
function groupByDay(sets: WorkoutSet[]) {
  const byDay = new Map<string, WorkoutSet[]>()
  for (const s of sets) {
    const key = s.performedOn.toISOString().slice(0, 10)
    byDay.set(key, [...(byDay.get(key) ?? []), s])
  }
  return [...byDay.entries()]
    .map(([date, daySets]) => {
      const counted = daySets.filter((s) => s.deletedAt === null)
      return {
        date,
        best:   counted.length ? Math.max(...counted.map((s) => s.repetitions)) : 0,
        volume: counted.reduce((a, s) => a + s.repetitions, 0),
        sets:   [...daySets].sort((a, b) => b.repetitions - a.repetitions).map(toDto),
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

// GET /api/v1/me/workouts?exerciseId=&days=
export async function listMyWorkouts(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string; days?: string } }>, reply: FastifyReply) {
  const payload    = request.user as { sub: number }
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  const days = Math.min(Math.max(parseInt(request.query.days ?? '180', 10) || 180, 1), 3650)
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  // Снятые администратором подходы забираем вместе с остальными: в своём дневнике человек
  // должен увидеть, что видео убрали и почему, — иначе оно просто исчезает без объяснения.
  // В цифры они не входят.
  const sets = await this.prisma.workoutSet.findMany({
    where:   { userId: payload.sub, exerciseId, performedOn: { gte: from } },
    orderBy: { performedOn: 'asc' },
  })
  const counted = sets.filter((s) => s.deletedAt === null)

  const grouped = groupByDay(sets)
  const { from: weekFrom, to: weekTo } = weekRange(new Date())
  const thisWeek = counted.filter((s) => s.performedOn >= weekFrom && s.performedOn <= weekTo)

  return sendOk(reply, {
    days: grouped,
    totals: {
      sets:       counted.length,
      trainings:  grouped.filter((d) => d.sets.some((s) => !s.removed)).length,
      best:       counted.length ? Math.max(...counted.map((s) => s.repetitions)) : null,
      volume:     counted.reduce((a, s) => a + s.repetitions, 0),
    },
    // Что уйдёт в зачёт этой недели, если ничего лучше не сделать.
    currentWeek: {
      key:   weekKey(new Date()),
      from:  weekFrom.toISOString().slice(0, 10),
      to:    weekTo.toISOString().slice(0, 10),
      // Точный момент закрытия недели по Гринвичу: интерфейс покажет его в местном времени
      // участника, потому что участники из разных стран и граница у всех своя.
      endsAt: weekEndsAt(new Date()).toISOString(),
      best:  thisWeek.length ? Math.max(...thisWeek.map((s) => s.repetitions)) : null,
      sets:  thisWeek.length,
    },
  })
}

// POST /api/v1/me/workouts  (multipart: video + поля)
export async function createMyWorkoutSet(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const payload = request.user as { sub: number }

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  const file = await request.file()
  if (!file) return Errors.VIDEO_REQUIRED(reply)
  if (!file.mimetype.startsWith('video/')) return Errors.VALIDATION_ERROR(reply, 'Файл должен быть видео')

  // Поля идут в multipart вместе с файлом.
  const fields = file.fields as Record<string, { value?: string } | undefined>
  const exerciseId  = parseInt(fields.exerciseId?.value ?? '', 10)
  const repetitions = parseInt(fields.repetitions?.value ?? '', 10)
  const note        = fields.note?.value?.slice(0, 200) || null

  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')
  if (isNaN(repetitions) || repetitions < 0 || repetitions > MAX_REPS) {
    return Errors.VALIDATION_ERROR(reply, `repetitions must be between 0 and ${MAX_REPS}`)
  }

  const today       = parseDay(new Date().toISOString().slice(0, 10))!
  const performedOn = parseDay(fields.performedOn?.value) ?? today
  if (performedOn > today) return Errors.VALIDATION_ERROR(reply, 'Нельзя записать подход будущей датой')

  const exercise = await this.prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  // Сначала запись, потом файл: имя файла привязано к id подхода.
  const created = await this.prisma.workoutSet.create({
    data: {
      userId: payload.sub, exerciseId, performedOn, repetitions, note,
      videoUrl: '',
      // Срок хранения не проставляем: видео храним бессрочно, место расширяем по мере роста.
      // Поле оставлено на случай, если политика хранения понадобится позже.
    },
  })

  try {
    const meta = await saveAndConvertVideo(file, created.id)
    // Отправка с телефона обрывается на молчаливом ожидании ответа, поэтому в логе нужны
    // обе половины: сколько шло тело запроса и сколько после этого работал ffmpeg.
    request.log.info({ workoutSetId: created.id, ...meta.stats }, 'Workout video processed')
    const saved = await this.prisma.workoutSet.update({
      where: { id: created.id },
      data:  { videoUrl: getVideoUrl(meta.fileName), videoDurationSec: meta.durationSec },
    })

    // Команда назначается при первом подходе недели и дальше не меняется. Транзакция
    // сериализует одновременные первые отправки, иначе обе увидят одинаковые суммы
    // и уедут в одну команду.
    const week = weekKey(performedOn)
    const assignment = await this.prisma.$transaction((tx) =>
      ensureWeeklyTeam(tx, payload.sub, exerciseId, week))

    return sendCreated(reply, { ...toDto(saved), week, team: assignment.team })
  } catch (err) {
    // Подход без видео существовать не должен — откатываем запись.
    await this.prisma.workoutSet.delete({ where: { id: created.id } }).catch(() => {})
    if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
      return reply.status(413).send({ status: 413, code: 'FILE_TOO_LARGE', detail: 'Видео больше 500 МБ' })
    }
    request.log.error(err, 'Workout video upload failed')
    return reply.status(500).send({ status: 500, code: 'UPLOAD_FAILED', detail: 'Не удалось обработать видео' })
  }
}

// DELETE /api/v1/me/workouts/:workoutId
export async function deleteMyWorkoutSet(this: FastifyInstance, request: FastifyRequest<{ Params: { workoutId: string } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.workoutId, 10)

  const set = await this.prisma.workoutSet.findFirst({ where: { id, userId: payload.sub, deletedAt: null } })
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  if (set.videoUrl) {
    const fileName = set.videoUrl.split('/').pop()
    if (fileName) await deleteVideo(fileName).catch(() => {})
  }
  await this.prisma.workoutSet.delete({ where: { id } })
  return sendNoContent(reply)
}

/**
 * DELETE /api/v1/admin/sets/:setId  { reason }
 *
 * Снятие чужого подхода администратором.
 *
 * Отличается от удаления своего тремя вещами, и каждая из них — про то, что решение
 * принимает не автор:
 *
 *   1. Запись остаётся (мягкое снятие). Спор возможен только тогда, когда видно, что именно
 *      сняли; после `DELETE` разговаривать не о чем.
 *   2. Причина обязательна. Без неё автору нечего ответить, а через месяц — нечего разбирать.
 *   3. Действие попадает в журнал администратора.
 *
 * Файл видео при этом всё равно стирается: каталог раздаётся статикой, и «скрытый» ролик
 * остался бы доступен по прямой ссылке. Поэтому снятие обратимо только на бумаге — запись
 * восстановить можно, доказательство нет, и ручки «вернуть» здесь намеренно нет.
 */
export async function adminDeleteWorkoutSet(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { setId: string }; Body: { reason?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.setId, 10)
  if (isNaN(id)) return Errors.WORKOUT_NOT_FOUND(reply)

  const reason = request.body?.reason?.trim().slice(0, 500)
  if (!reason) return Errors.VALIDATION_ERROR(reply, 'Нужна причина снятия')

  const set = await this.prisma.workoutSet.findFirst({ where: { id, deletedAt: null } })
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  const now = new Date()
  const fileName = set.videoUrl ? set.videoUrl.split('/').pop() : null
  if (fileName) await deleteVideo(fileName).catch(() => {})

  await this.prisma.workoutSet.update({
    where: { id },
    data: {
      deletedAt:      now,
      deletedById:    payload.sub,
      deletedReason:  reason,
      videoDeletedAt: set.videoDeletedAt ?? now,
    },
  })

  await writeAudit(this.prisma, request, {
    action:       'workout_set.remove',
    resourceType: 'workout_set',
    resourceId:   id,
    beforeJson: {
      userId:      set.userId,
      exerciseId:  set.exerciseId,
      performedOn: set.performedOn.toISOString().slice(0, 10),
      repetitions: set.repetitions,
      videoUrl:    set.videoUrl,
    },
    afterJson: { deletedAt: now.toISOString(), reason },
  })

  // Недельные медали выдаются один раз при закрытии недели и назад не отзываются
  // (`awardWeek` только доначисляет). Снятый подход закрытой недели пересчитает таблицу,
  // но не медали: администратор должен узнать об этом сразу, а не из вопроса призёра,
  // у которого место изменилось, а награда — нет.
  const week = weekKey(set.performedOn)
  const awardsGranted = await this.prisma.achievement.count({
    where: { weekKey: week, exerciseId: set.exerciseId },
  })

  return sendOk(reply, {
    id,
    week,
    /** Медали за эту неделю уже розданы — их придётся пересматривать руками. */
    awardsGranted: awardsGranted > 0,
  })
}
