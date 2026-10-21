import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { sendOk } from '../../common/http/reply.js'
import { BASELINE_WINDOW, mean, round2 } from '../../services/scoring.service.js'
import { weekKey, weekLabel, weekOpenForSets, weekRange } from '../../services/week.service.js'
import { weeklyBests } from '../../services/weeklyHistory.service.js'

/**
 * Общая лента подходов.
 *
 * Год группа выкладывала видео в телеграм-канал, и именно это удерживало людей: видно, что
 * остальные занимаются. Соревнование само по себе такого не даёт — таблица показывает итог,
 * но не показывает, что человек делает прямо сейчас.
 *
 * Поэтому лента — события, а не сводка: время, кто, что и с каким результатом, и видео,
 * которое можно открыть. Пометка «лучший за неделю» отвечает на главный вопрос читателя:
 * этот подход что-то изменил в зачёте или это просто ещё одна тренировка.
 */

/** Сколько недель истории поднимаем ради уровня: дальше прирост всё равно не показываем. */
const GAIN_WINDOW_WEEKS = 26

type Query = { cursor?: string; limit?: string; exerciseId?: string; userId?: string }

// GET /api/v1/feed?cursor=&limit=&exerciseId=&userId=
export async function listFeed(this: FastifyInstance, request: FastifyRequest<{ Querystring: Query }>, reply: FastifyReply) {
  const me = (request.user as { sub: number }).sub
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 50)
  const cursor = request.query.cursor ? parseInt(request.query.cursor, 10) : undefined
  const exerciseId = request.query.exerciseId ? parseInt(request.query.exerciseId, 10) : undefined
  // Подходы одного человека — для его страницы. Карточки те же, что в общей ленте: отметки
  // «лучший за неделю» и «рекорд» значат одно и то же, где бы их ни показали.
  const userId = request.query.userId ? parseInt(request.query.userId, 10) : undefined

  // Курсор по id, а не по дате: подходы за один день неразличимы по времени тренировки,
  // и постраничный обход по дате терял бы записи.
  const rows = await this.prisma.workoutSet.findMany({
    where: {
      ...(exerciseId && !isNaN(exerciseId) ? { exerciseId } : {}),
      ...(userId && !isNaN(userId) ? { userId } : {}),
      ...(cursor && !isNaN(cursor) ? { id: { lt: cursor } } : {}),
      user:      { deletedAt: null },
      deletedAt: null,
    },
    orderBy: { id: 'desc' },
    take:    limit + 1,
    select: {
      id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true,
      note: true, freeName: true, freeResult: true, mediaKind: true, photoUrls: true,
      videoUrl: true, videoDeletedAt: true, videoDurationSec: true, createdAt: true,
      user:     { select: { id: true, fullName: true, avatarUrl: true } },
      exercise: { select: { id: true, name: true, measurement: true } },
    },
  })

  const hasMore = rows.length > limit
  const page    = hasMore ? rows.slice(0, limit) : rows

  if (page.length === 0) {
    return sendOk(reply, { items: [], page: { limit, nextCursor: null } })
  }

  // ─── Что нужно, чтобы разметить страницу ───────────────────────────────────
  // Соседние подходы той же недели в страницу могут не попасть, поэтому «лучший за неделю»
  // нельзя вычислить по одной странице: тянем все подходы затронутых недель.
  const userIds     = [...new Set(page.map((r) => r.userId))]
  const exerciseIds = [...new Set(page.map((r) => r.exerciseId))]
  // Границы — по дням тренировок, а не по первой и последней карточке: страница идёт в порядке
  // записи, а прошлую неделю можно дописать ещё сутки после закрытия. Подход за воскресенье,
  // записанный в понедельник, встаёт первым — и по нему диапазон обрывался на прошлой неделе,
  // а у свежих подходов пропадали «лучший за неделю», рекорд и прирост.
  const days   = page.map((r) => r.performedOn.getTime())
  const oldest = new Date(Math.min(...days))
  const newest = new Date(Math.max(...days))

  const neighbours = await this.prisma.workoutSet.findMany({
    where: {
      userId:     { in: userIds },
      exerciseId: { in: exerciseIds },
      deletedAt:  null,
      performedOn: { gte: weekRange(oldest).from, lte: weekRange(newest).to },
    },
    select: { id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true },
  })

  // Лучший подход недели и число подходов за день — по всем подходам, а не только по странице.
  // При равенстве отмечаем первый по времени: результат недели дал он, повтор его уже не меняет,
  // а две одинаковые отметки подряд выглядят как ошибка.
  const weekBestSet = new Map<string, { id: number; day: number; reps: number }>()
  const dayCount = new Map<string, number>()
  for (const s of neighbours) {
    const wk = `${s.userId}:${s.exerciseId}:${weekKey(s.performedOn)}`
    const day = s.performedOn.getTime()
    const cur = weekBestSet.get(wk)
    if (!cur || s.repetitions > cur.reps || (s.repetitions === cur.reps && (day < cur.day || (day === cur.day && s.id < cur.id)))) {
      weekBestSet.set(wk, { id: s.id, day, reps: s.repetitions })
    }
    const dk = `${s.userId}:${s.exerciseId}:${s.performedOn.toISOString().slice(0, 10)}`
    dayCount.set(dk, (dayCount.get(dk) ?? 0) + 1)
  }

  // Личный рекорд — сравнение с лучшим результатом ДО этого подхода, а не с сегодняшним
  // максимумом: иначе каждый подход, равный максимуму, выглядел бы рекордом, а побитый
  // позже рекорд задним числом терял бы отметку. История — вся, включая турнирную эпоху:
  // без неё «рекорд» ставился бы на результат слабее прежнего.
  const [historySets, historyResults] = await Promise.all([
    this.prisma.workoutSet.findMany({
      where: {
        userId: { in: userIds }, exerciseId: { in: exerciseIds }, deletedAt: null,
        performedOn: { lte: newest },
      },
      select: { id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true },
    }),
    this.prisma.result.findMany({
      where:  { userId: { in: userIds }, tournament: { exerciseId: { in: exerciseIds }, status: 'finished', deletedAt: null } },
      select: { userId: true, finalRepetitions: true, submittedAt: true, tournament: { select: { exerciseId: true } } },
    }),
  ])
  // Порядок — по дню тренировки, внутри дня турнирный результат раньше подходов,
  // подходы — в порядке записи.
  const timeline = [
    ...historyResults.map((r) => ({
      key: `${r.userId}:${r.tournament.exerciseId}`, day: r.submittedAt.toISOString().slice(0, 10),
      order: 0, reps: r.finalRepetitions, setId: null as number | null,
    })),
    ...historySets.map((s) => ({
      key: `${s.userId}:${s.exerciseId}`, day: s.performedOn.toISOString().slice(0, 10),
      order: s.id, reps: s.repetitions, setId: s.id as number | null,
    })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order)
  const bestSoFar = new Map<string, number>()
  const bestBefore = new Map<number, number>()
  for (const h of timeline) {
    const prev = bestSoFar.get(h.key)
    if (h.setId !== null && prev !== undefined) bestBefore.set(h.setId, prev)
    bestSoFar.set(h.key, Math.max(prev ?? 0, h.reps))
  }
  // Первый подход в упражнении рекордом не считается: бить ещё нечего.
  const recordOf = (setId: number, reps: number): 'new' | 'repeat' | null => {
    const prev = bestBefore.get(setId)
    if (prev === undefined || reps <= 0) return null
    return reps > prev ? 'new' : reps === prev ? 'repeat' : null
  }

  // ─── Уровень на момент недели ──────────────────────────────────────────────
  // Прирост показываем только у зачётного подхода: у остальных он вводил бы в заблуждение —
  // в соревновании они не участвуют.
  const levelByKey = new Map<string, number>()
  const countedByKey = new Map<string, number>()
  // У «Разного» уровня нет: результат там записан словами. Отметок у его подходов не будет и
  // так — числа в них ноль, — а считать историю впустую незачем.
  const freeIds = new Set(page.filter((r) => r.exercise.measurement === 'FREE').map((r) => r.exerciseId))
  for (const exId of exerciseIds) {
    if (freeIds.has(exId)) continue
    const history = await weeklyBests(this.prisma, exId, new Date(), GAIN_WINDOW_WEEKS)
    for (const [userId, row] of history) {
      const weeks = [...row.weeks.entries()].sort(([a], [b]) => a.localeCompare(b))
      for (const [wk] of weeks) {
        // Уровень считается по неделям СТРОГО до этой: иначе человек сравнивался бы сам с собой.
        const past = weeks.filter(([k]) => k < wk).map(([, w]) => w.best)
        const key = `${userId}:${exId}:${wk}`
        // Первая неделя: уровень равен показанному тогда результату, прирост выходит нулевым.
        // То же правило, что в недельном зачёте, — две цифры об одном подходе расходиться
        // не должны.
        const own = weeks.find(([k]) => k === wk)?.[1].best ?? 0
        levelByKey.set(key, round2(past.length > 0 ? mean(past.slice(-BASELINE_WINDOW)) : own))
        countedByKey.set(key, past.length)
      }
    }
  }

  // Реакции и комментарии — двумя запросами на всю страницу, а не по одному на карточку.
  const ids = page.map((r) => r.id)
  const [reactionRows, commentRows, myReactions] = await Promise.all([
    this.prisma.setReaction.groupBy({ by: ['setId', 'type'], where: { setId: { in: ids } }, _count: { _all: true } }),
    this.prisma.setComment.groupBy({ by: ['setId'], where: { setId: { in: ids }, deletedAt: null }, _count: { _all: true } }),
    this.prisma.setReaction.findMany({
      where: { setId: { in: ids }, userId: me }, select: { setId: true, type: true },
    }),
  ])
  const likes = new Map<number, number>()
  const weak  = new Map<number, number>()
  for (const r of reactionRows) {
    (r.type === 'LIKE' ? likes : weak).set(r.setId, r._count._all)
  }
  const comments = new Map(commentRows.map((c) => [c.setId, c._count._all]))
  const mine = new Map(myReactions.map((r) => [r.setId, r.type]))

  const items = page.map((r) => {
    const wk    = weekKey(r.performedOn)
    const wkKey = `${r.userId}:${r.exerciseId}:${wk}`
    const isWeekBest = r.repetitions > 0 && weekBestSet.get(wkKey)?.id === r.id
    const level   = levelByKey.get(wkKey) ?? null
    const counted = countedByKey.get(wkKey) ?? 0

    return {
      id:          r.id,
      createdAt:   r.createdAt.toISOString(),
      performedOn: r.performedOn.toISOString().slice(0, 10),
      user:     { id: r.user.id, displayName: r.user.fullName, avatarUrl: r.user.avatarUrl },
      exercise: { id: r.exercise.id, name: r.exercise.name, measurement: r.exercise.measurement },
      repetitions: r.repetitions,
      note:        r.note,
      /** «Разное»: что за упражнение и результат словами. У зачётных упражнений — null. */
      freeName:    r.freeName,
      freeResult:  r.freeResult,
      /** `photo` — к подходу из «Разного» приложены фото: videoUrl тогда ведёт на первое. */
      mediaKind:   r.mediaKind,
      photoUrls:   r.videoDeletedAt ? [] : r.photoUrls,
      videoUrl:      r.videoDeletedAt ? null : r.videoUrl,
      videoExpired:  r.videoDeletedAt !== null,
      videoDurationSec: r.videoDurationSec,
      week:      { key: wk, label: weekLabel(r.performedOn) },
      /** Этот подход — лучший у человека за свою неделю (при равенстве — первый), именно он идёт в зачёт. */
      weekBest:  isWeekBest,
      /** 'new' — побил свой прежний лучший результат, 'repeat' — повторил его. */
      record: recordOf(r.id, r.repetitions),
      /** Прирост к своему уровню — только у зачётного подхода и только после калибровки. */
      gain: isWeekBest && level !== null ? round2(r.repetitions - level) : null,
      level: isWeekBest ? level : null,
      likes:      likes.get(r.id) ?? 0,
      weak:       weak.get(r.id) ?? 0,
      myReaction: mine.get(r.id) ?? null,
      comments:   comments.get(r.id) ?? 0,
      /** Свой подход: на него нельзя пожаловаться, и это видно сразу. */
      isMine:     r.userId === me,
      /** Свой подход открытой недели: его ещё можно удалить или перенести. */
      editable:   r.userId === me && weekOpenForSets(r.performedOn),
      /** Сколько всего подходов сделано в этот день — видно, что за подходом стоит работа. */
      setsThatDay: dayCount.get(`${r.userId}:${r.exerciseId}:${r.performedOn.toISOString().slice(0, 10)}`) ?? 1,
    }
  })

  return sendOk(reply, {
    items,
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
