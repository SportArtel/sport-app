import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { WorkoutSet } from '@prisma/client'
import type { SavedMultipartFile } from '@fastify/multipart'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { writeAudit } from '../../common/audit.js'
import {
  convertVideo, convertPhoto, receivingDir, getVideoUrl, deleteVideo, VideoTrackLostError, PhotoUnreadableError,
} from '../../services/video.service.js'
import { dayLabel, earliestSetDay, weekEndsAt, weekKey, weekLabel, weekOpenForSets, weekRange } from '../../services/week.service.js'
import { reconcileAwardsSince } from '../../services/weeklyAwards.service.js'
import {
  queuePostRemoval, queuePostsRefresh, queueSetPost, telegramChannelUrl, telegramEnabled,
} from '../../services/telegram.service.js'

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

/** Фото на подход из «Разного». Столько же Telegram кладёт в один альбом. */
const MAX_PHOTOS = 10

/** Все файлы подхода — видео или фото, сколько бы их ни было. */
async function deleteSetFiles(set: { videoUrl: string; photoUrls: string[] }): Promise<void> {
  for (const url of new Set([set.videoUrl, ...set.photoUrls].filter(Boolean))) {
    const fileName = url.split('/').pop()
    if (fileName) await deleteVideo(fileName).catch(() => {})
  }
}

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
  freeName:    s.freeName,
  freeResult:  s.freeResult,
  /** `photo` — к подходу из «Разного» приложены фото, а не видео. */
  mediaKind:   s.mediaKind,
  /** Все фото подхода по порядку. У видео — пусто. */
  photoUrls:   s.videoDeletedAt ? [] : s.photoUrls,
  videoUrl:    s.videoDeletedAt ? null : s.videoUrl,
  videoExpired: s.videoDeletedAt !== null,
  /** Подход снят администратором: в зачёт не идёт, но автор его видит — с причиной. */
  removed:       s.deletedAt !== null,
  removedReason: s.deletedReason,
  /** Неделя подхода ещё открыта: его можно удалить или перенести. См. `weekOpenForSets`. */
  editable:      s.deletedAt === null && weekOpenForSets(s.performedOn),
})

/**
 * Почему подход этой даты больше не меняется. Отказ называет неделю и что делать вместо:
 * голое «нельзя» человек принял бы за сбой и пошёл бы повторять.
 */
function weekClosed(day: Date, what: 'record' | 'delete' | 'move'): string {
  const week = `Неделя ${weekLabel(day)} закрыта`
  if (what === 'record') return `${week} — подходы в неё больше не записываются. Записать можно с ${dayLabel(earliestSetDay())}.`
  if (what === 'delete') return `${week} — её подходы больше не удаляются. Если подход нужно снять, напишите через «Связь».`
  return `${week} — её подходы больше не переносятся в другое упражнение.`
}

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
  const me = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { postToTelegram: true } })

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
      // Самый ранний день, на который сейчас можно записать подход: неделя идёт плюс сутки
      // после закрытия прошлой — дальше прошлые недели заморожены.
      openFrom: earliestSetDay().toISOString().slice(0, 10),
      best:  thisWeek.length ? Math.max(...thisWeek.map((s) => s.repetitions)) : null,
      sets:  thisWeek.length,
    },
    // Куда уходят подходы. null — публикация выключена, и форма о ней не спрашивает.
    // postToTelegram — как человек оставил галочку «выложить» в прошлый раз: так форма её и
    // ставит (см. createMyWorkoutSet).
    telegramChannel: telegramEnabled()
      ? { url: telegramChannelUrl(), postToTelegram: me?.postToTelegram ?? true }
      : null,
  })
}

// POST /api/v1/me/workouts  (multipart: поля + одно видео или, в «Разном», до 10 фото)
export async function createMyWorkoutSet(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const payload = request.user as { sub: number }

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  // Файлы принимаются целиком и сразу все: к «Разному» их бывает до десяти. Временные копии
  // библиотека сама удалит, когда ответ уйдёт.
  const receiveStartedAt = Date.now()
  let files: SavedMultipartFile[]
  try {
    files = await request.saveRequestFiles({ tmpdir: await receivingDir(), limits: { files: MAX_PHOTOS } })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'FST_FILES_LIMIT') return Errors.VALIDATION_ERROR(reply, `Фото — не больше ${MAX_PHOTOS} на подход`)
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send({ status: 413, code: 'FILE_TOO_LARGE', detail: 'Файл больше 500 МБ' })
    }
    throw err
  }
  const receiveMs = Date.now() - receiveStartedAt
  if (files.length === 0) return Errors.VIDEO_REQUIRED(reply)

  // Фото — только в «Разное», и это проверяется ниже, когда упражнение уже известно.
  const photos = files.filter((f) => f.mimetype.startsWith('image/'))
  const isPhoto = photos.length > 0
  if (files.some((f) => !f.mimetype.startsWith('video/') && !f.mimetype.startsWith('image/'))) {
    return Errors.VALIDATION_ERROR(reply, 'Приложите видео, а к «Разному» можно и фото')
  }
  // Видео одно: несколько роликов разом — это кратно дольше отправка с телефона и очередь
  // перекодирования для всех остальных. Несколько видео — это несколько подходов.
  if (files.length > 1 && photos.length !== files.length) {
    return Errors.VALIDATION_ERROR(reply, `К подходу — одно видео или до ${MAX_PHOTOS} фото, вместе их не приложить`)
  }

  // Поля идут в multipart вместе с файлами.
  const fields = files[0].fields as Record<string, { value?: string } | undefined>
  const exerciseId  = parseInt(fields.exerciseId?.value ?? '', 10)
  const note        = fields.note?.value?.slice(0, 200) || null
  // Выкладывать ли подход в канал, решает галочка в форме. Как её оставили, запоминаем у
  // человека, и форма открывается так же, как в прошлый раз: участники просили, чтобы галочка
  // помнила их выбор. Без поля — клиент о нём не знает или не успел узнать, есть ли канал, —
  // решает тот же прошлый выбор.
  const postField      = fields.postToTelegram?.value
  const postToTelegram = postField === undefined ? user.postToTelegram : postField !== '0'

  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  const today       = parseDay(new Date().toISOString().slice(0, 10))!
  const performedOn = parseDay(fields.performedOn?.value) ?? today
  if (performedOn > today) return Errors.VALIDATION_ERROR(reply, 'Нельзя записать подход будущей датой')
  if (!weekOpenForSets(performedOn)) return Errors.WEEK_CLOSED(reply, weekClosed(performedOn, 'record'))

  const exercise = await this.prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  // «Разное» записывается словами: что за упражнение и какой результат. Числа там нет, и ноль
  // в repetitions — не результат, а заглушка обязательного поля: в зачёт «Разное» не идёт.
  const free        = exercise.measurement === 'FREE'
  const freeName    = free ? fields.freeName?.value?.trim().slice(0, 80) || null : null
  const freeResult  = free ? fields.freeResult?.value?.trim().slice(0, 80) || null : null
  const repetitions = free ? 0 : parseInt(fields.repetitions?.value ?? '', 10)
  if (free && !freeName) return Errors.VALIDATION_ERROR(reply, 'Напишите, что за упражнение')
  if (isPhoto && !free) {
    return Errors.VALIDATION_ERROR(reply,
      'Фото подходит только для «Разного». В зачётных упражнениях нужно видео: по нему считают повторения.')
  }
  if (!free && (isNaN(repetitions) || repetitions < 0 || repetitions > MAX_REPS)) {
    return Errors.VALIDATION_ERROR(reply, `repetitions must be between 0 and ${MAX_REPS}`)
  }

  // Галочку переставили — следующий подход форма предложит уже так.
  if (postToTelegram !== user.postToTelegram) {
    await this.prisma.user.update({ where: { id: user.id }, data: { postToTelegram } })
  }

  // Сначала запись, потом файл: имя файла привязано к id подхода.
  const created = await this.prisma.workoutSet.create({
    data: {
      userId: payload.sub, exerciseId, performedOn, repetitions, note, freeName, freeResult,
      videoUrl: '', mediaKind: isPhoto ? 'photo' : 'video',
      // Срок хранения не проставляем: видео храним бессрочно, место расширяем по мере роста.
      // Поле оставлено на случай, если политика хранения понадобится позже.
    },
  })

  // Готовые файлы: если дальше что-то сорвётся, их надо стереть вместе с записью.
  const produced: string[] = []
  try {
    let saved: WorkoutSet
    if (isPhoto) {
      const urls: string[] = []
      for (const photo of photos) {
        const meta = await convertPhoto(photo.filepath, created.id)
        produced.push(meta.fileName)
        urls.push(getVideoUrl(meta.fileName))
        request.log.info(
          { workoutSetId: created.id, photo: urls.length, of: photos.length, receiveMs, ...meta.stats },
          'Workout photo processed',
        )
      }
      saved = await this.prisma.workoutSet.update({
        where: { id: created.id },
        data:  { videoUrl: urls[0], photoUrls: urls },
      })
    } else {
      const meta = await convertVideo(files[0].filepath, created.id, receiveMs)
      produced.push(meta.fileName)
      // Отправка с телефона обрывается на молчаливом ожидании ответа, поэтому в логе нужны
      // обе половины: сколько шло тело запроса и сколько после этого работал ffmpeg.
      request.log.info({ workoutSetId: created.id, ...meta.stats }, 'Workout video processed')
      saved = await this.prisma.workoutSet.update({
        where: { id: created.id },
        data:  { videoUrl: getVideoUrl(meta.fileName), videoDurationSec: meta.durationSec },
      })
    }

    // Команду записывать некуда и незачем: состав недели — чистая функция от уровней,
    // он считается при показе таблицы и нигде не хранится (см. weeklyTeam.service).
    const week = weekKey(performedOn)

    // Записали задним числом в уже закрытую неделю — её таблица изменилась, значит и медали
    // за неё могли перейти к другим. Внутри для текущей недели это пустая операция, так что
    // обычную запись «сегодняшним днём» вызов не задерживает.
    if (!free) await settleAwardsAround(this, request, exerciseId, performedOn)

    if (postToTelegram) await queueSetPost(this.prisma, request.log, saved.id)
    // Отметки уже выложенных подходов могли смениться: этот, например, забрал у одного из них
    // «лучший за неделю».
    await queuePostsRefresh(this.prisma, request.log, saved)

    return sendCreated(reply, { ...toDto(saved), week })
  } catch (err) {
    // Подход без видео существовать не должен — откатываем запись и то, что успели сохранить.
    await this.prisma.workoutSet.delete({ where: { id: created.id } }).catch(() => {})
    for (const fileName of produced) await deleteVideo(fileName).catch(() => {})
    if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
      return reply.status(413).send({
        status: 413, code: 'FILE_TOO_LARGE', detail: isPhoto ? 'Фото больше 30 МБ' : 'Видео больше 500 МБ',
      })
    }
    if (err instanceof PhotoUnreadableError) {
      request.log.warn({ workoutSetId: created.id, mimetypes: photos.map((p) => p.mimetype) }, 'Workout photo unreadable')
      return reply.status(422).send({
        status: 422, code: 'PHOTO_UNREADABLE',
        detail: 'Не получилось открыть фото. Пришлите его в JPEG или PNG — например, снимком экрана.',
      })
    }
    // Картинки в ролике нет. Отправлять человека «попробовать ещё раз» тем же путём бессмысленно:
    // сжатие в его браузере потеряет кадры и во второй раз. Поэтому говорим, что делать иначе.
    if (err instanceof VideoTrackLostError) {
      request.log.error({ workoutSetId: created.id, inputFrames: err.inputFrames },
        'Workout video arrived without picture')
      return reply.status(422).send({
        status: 422, code: 'VIDEO_TRACK_LOST',
        detail: 'В отправленном ролике не оказалось изображения — сжатие в браузере потеряло кадры. ' +
                'Выберите видео заново: сжатие пропустит шаг, на котором это происходит.',
      })
    }
    request.log.error(err, 'Workout video upload failed')
    return reply.status(500).send({
      status: 500, code: 'UPLOAD_FAILED', detail: isPhoto ? 'Не удалось обработать фото' : 'Не удалось обработать видео',
    })
  }
}

// DELETE /api/v1/me/workouts/:workoutId
export async function deleteMyWorkoutSet(this: FastifyInstance, request: FastifyRequest<{ Params: { workoutId: string } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.workoutId, 10)

  const set = await this.prisma.workoutSet.findFirst({ where: { id, userId: payload.sub, deletedAt: null } })
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)
  if (!weekOpenForSets(set.performedOn)) return Errors.WEEK_CLOSED(reply, weekClosed(set.performedOn, 'delete'))

  await deleteSetFiles(set)
  await this.prisma.workoutSet.delete({ where: { id } })
  await queuePostRemoval(this.prisma, request.log, set)
  await queuePostsRefresh(this.prisma, request.log, set)

  // Удалили подход закрытой недели — медали за неё (и за следующие, потому что изменился
  // уровень) пересчитываются. Тихо: человек удалял своё, отчёт о чужих медалях ему незачем,
  // а в зачёте расхождение недопустимо.
  await settleAwardsAround(this, request, set.exerciseId, set.performedOn)

  return sendNoContent(reply)
}

/**
 * PATCH /api/v1/me/workouts/:workoutId  { exerciseId }
 *
 * Перенос своего подхода в другое упражнение.
 *
 * Ошибиться разделом просто: упражнение выбирается один раз и запоминается до следующего
 * захода, так что ролик с подтягиваниями уходит в отжимания. До сих пор выход был один —
 * удалить подход и залить видео заново, то есть отдать с телефона те же сотни мегабайт
 * второй раз из-за одного неверного поля. Ради этого люди теряли и подход, и видео: с
 * мобильной сети вторая отправка доезжает не всегда.
 *
 * Доказательство при переносе не меняется: файл привязан к номеру подхода, а не к
 * упражнению, и после переноса это тот же ролик с тем же числом. Меняется только то, в
 * каком зачёте он считается, — поэтому пересчитать надо оба упражнения: из одного подход
 * ушёл, в другое пришёл.
 *
 * Число не трогаем намеренно. Оно относится к тому, что человек делал на видео, а не к
 * тому, какую кнопку он нажал: пятнадцать подтягиваний остаются пятнадцатью и после
 * переезда в свой раздел. А правка результата без нового видео — это уже не исправление
 * опечатки, и здесь ей не место.
 */
export async function moveMyWorkoutSet(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { workoutId: string }; Body: { exerciseId?: number } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.workoutId, 10)
  if (isNaN(id)) return Errors.WORKOUT_NOT_FOUND(reply)

  const exerciseId = Number(request.body?.exerciseId)
  if (!Number.isInteger(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  // Снятый администратором подход не переносим: его видео уже стёрто с диска, и переезд
  // в другое упражнение вернул бы в ленту запись без доказательства.
  const set = await this.prisma.workoutSet.findFirst({
    where: { id, userId: payload.sub, deletedAt: null },
  })
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  // Повторное нажатие на то же упражнение — не ошибка: отвечаем тем же, что уже есть,
  // и не гоняем пересчёт наград впустую.
  if (set.exerciseId === exerciseId) {
    return sendOk(reply, { ...toDto(set), week: weekKey(set.performedOn), awards: null })
  }

  if (!weekOpenForSets(set.performedOn)) return Errors.WEEK_CLOSED(reply, weekClosed(set.performedOn, 'move'))

  const exercise = await this.prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  // У «Разного» результат записан словами, у зачётных упражнений — числом. Перенос между ними
  // оставил бы подход без результата: в «Разном» без названия, в зачёте с нулём вместо числа.
  const source = await this.prisma.exercise.findUnique({ where: { id: set.exerciseId }, select: { measurement: true } })
  if ((source?.measurement === 'FREE') !== (exercise.measurement === 'FREE')) {
    return Errors.VALIDATION_ERROR(reply,
      'Между «Разным» и зачётными упражнениями подход не переносится: в «Разном» результат записан ' +
      'словами, а в зачёте нужно число. Удалите подход и запишите его заново в нужном разделе.')
  }

  const moved = await this.prisma.workoutSet.update({ where: { id }, data: { exerciseId } })
  request.log.info(
    { workoutSetId: id, fromExerciseId: set.exerciseId, toExerciseId: exerciseId },
    'Workout set moved to another exercise',
  )
  // Подпись в канале называет упражнение — после переноса она бы врала. Отметки меняются в
  // обоих упражнениях: из одного подход ушёл, в другое пришёл.
  await queuePostsRefresh(this.prisma, request.log, set)
  await queuePostsRefresh(this.prisma, request.log, moved)

  // По очереди, а не разом: оба пересчёта пишут в награды, и параллельный прогон по двум
  // упражнениям одной недели незачем сводить в гонку ради доли секунды.
  const from = await settleAwardsAround(this, request, set.exerciseId, set.performedOn)
  const to   = await settleAwardsAround(this, request, exerciseId,     set.performedOn)
  const awards = from || to
    ? {
        granted: (from?.granted ?? 0) + (to?.granted ?? 0),
        revoked: (from?.revoked ?? 0) + (to?.revoked ?? 0),
        weeks:   (from?.weeks   ?? 0) + (to?.weeks   ?? 0),
      }
    : null

  return sendOk(reply, {
    ...toDto(moved),
    week: weekKey(moved.performedOn),
    exercise: { id: exercise.id, name: exercise.name, measurement: exercise.measurement },
    /** Что стало с медалями обоих упражнений. null — неделя ещё идёт, медалей за неё не было. */
    awards,
  })
}

/**
 * Пересчёт наград после того, как состав подходов закрытой недели изменился.
 *
 * Только для закрытых недель: за текущую медали ещё не выдавали, и трогать её нельзя.
 *
 * Нужен в обе стороны, и это не симметрия ради симметрии. Подход можно не только удалить,
 * но и записать задним числом — в закрытую неделю это возможно в течение суток после её
 * закрытия (`weekOpenForSets`), а администратор снимает подходы любой недели. Пока пересчёт
 * висел на одном удалении, добавленный в закрытую неделю подход менял её таблицу, а награды
 * оставались от прежней: так за 2026-W32 и появилось второе золото за прогресс поверх первого.
 *
 * Ошибка пересчёта не отменяет саму запись: подход уже есть (или уже удалён), откатывать его
 * из-за наград неправильно. Поэтому сбой уходит в лог, а расхождение чинится повторным
 * прогоном — пересчёт идемпотентен, и еженедельная задача всё равно пройдёт по этой неделе.
 */
async function settleAwardsAround(
  app: FastifyInstance,
  request: FastifyRequest,
  exerciseId: number,
  performedOn: Date,
): Promise<{ granted: number; revoked: number; weeks: number } | null> {
  if (weekEndsAt(performedOn) >= new Date()) return null

  try {
    const changes = await reconcileAwardsSince(app.prisma, exerciseId, performedOn)
    const totals = {
      granted: changes.reduce((a, c) => a + c.granted.length, 0),
      revoked: changes.reduce((a, c) => a + c.revoked.length, 0),
      weeks:   changes.length,
    }
    if (totals.weeks > 0) {
      request.log.info({ exerciseId, ...totals, changes }, 'Weekly awards reconciled')
    }
    return totals
  } catch (err) {
    request.log.error({ err, exerciseId }, 'Weekly awards reconciliation failed')
    return null
  }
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
  await deleteSetFiles(set)

  await this.prisma.workoutSet.update({
    where: { id },
    data: {
      deletedAt:      now,
      deletedById:    payload.sub,
      deletedReason:  reason,
      videoDeletedAt: set.videoDeletedAt ?? now,
    },
  })
  // Видео на сайте стёрто — в канале его тоже быть не должно.
  await queuePostRemoval(this.prisma, request.log, set)
  await queuePostsRefresh(this.prisma, request.log, set)

  // Медали закрытых недель пересчитываются здесь же, а не остаются на совести администратора:
  // снятый подход меняет и таблицу той недели, и уровень, с которым человек входит в
  // следующие. Результат возвращается наружу — снятие подхода, которое молча переставило
  // чужие медали, администратор должен видеть, а не узнавать о нём от призёра.
  const awards = await settleAwardsAround(this, request, set.exerciseId, set.performedOn)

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
    afterJson: { deletedAt: now.toISOString(), reason, awards },
  })

  return sendOk(reply, {
    id,
    week: weekKey(set.performedOn),
    /** Что стало с медалями: null — неделя ещё идёт, медалей за неё не выдавали. */
    awards,
  })
}
