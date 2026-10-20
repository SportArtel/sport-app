import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import { BASELINE_WINDOW, mean, round2 } from '../../services/scoring.service.js'
import { getWeeklyStandings as weeklyStandings } from '../../services/weeklyStandings.service.js'
import { orderedWeeks, weeklyBests } from '../../services/weeklyHistory.service.js'
import { weekFromKey, weekLabel } from '../../services/week.service.js'

/**
 * Статистика по упражнению для страницы графиков.
 *
 * Ось — недели, а не турниры: турниров больше не создаётся, и страница, построенная на них,
 * замерла бы навсегда. История турниров при этом не теряется — она лежит в той же недельной
 * шкале, см. weeklyHistory.service.
 *
 * Уровень считается ровно той же историей, что и недельный зачёт, иначе страница расходилась бы
 * с реальными начислениями.
 */

// GET /api/v1/stats/exercises — упражнения, по которым есть хоть какие-то данные
export async function listStatsExercises(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  // «Разное» вне зачёта: результат записан словами, и графиков по нему не построить.
  const exercises = await this.prisma.exercise.findMany({
    where:   { deletedAt: null, measurement: { not: 'FREE' } },
    select:  { id: true, name: true },
    orderBy: { name: 'asc' },
  })

  // Считаем оба источника: у старых упражнений данные только в турнирах, у новых — только
  // в подходах, и упражнение должно показываться в любом случае.
  const [setsBy, resultsBy] = await Promise.all([
    this.prisma.workoutSet.groupBy({ by: ['exerciseId'], where: { deletedAt: null }, _count: { _all: true } }),
    this.prisma.result.groupBy({ by: ['tournamentId'], _count: { _all: true } }),
  ])
  const tournaments = await this.prisma.tournament.findMany({
    where:  { status: 'finished', deletedAt: null },
    select: { id: true, exerciseId: true },
  })

  const counts = new Map<number, number>()
  for (const s of setsBy) counts.set(s.exerciseId, (counts.get(s.exerciseId) ?? 0) + s._count._all)
  const resultsByTournament = new Map(resultsBy.map((r) => [r.tournamentId, r._count._all]))
  for (const t of tournaments) {
    counts.set(t.exerciseId, (counts.get(t.exerciseId) ?? 0) + (resultsByTournament.get(t.id) ?? 0))
  }

  return sendOk(reply, {
    items: exercises
      .map((e) => ({ id: e.id, name: e.name, records: counts.get(e.id) ?? 0 }))
      .filter((e) => e.records > 0)
      .sort((a, b) => b.records - a.records),
  })
}

// GET /api/v1/stats?exerciseId=N
export async function getExerciseStats(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string } }>, reply: FastifyReply) {
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  const exercise = await this.prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  const payload = request.user as { sub: number }
  // null — вся история: на графике нужен весь путь участника, а не последние полгода.
  const byUser = await weeklyBests(this.prisma, exerciseId, new Date(), null)

  const alive = [...byUser.entries()].filter(([, v]) => !v.deleted)

  // ─── Общая ось недель ──────────────────────────────────────────────────────
  // Только недели, в которые кто-то занимался: пустые промежутки растянули бы график
  // в сплошную пустоту, а сравнивать всё равно нечего.
  const weekAgg = new Map<number | string, { from: Date; participants: number; volume: number; sets: number; best: number }>()
  for (const [, row] of alive) {
    for (const { key, agg } of orderedWeeks(row)) {
      const w = weekAgg.get(key) ?? { from: agg.from, participants: 0, volume: 0, sets: 0, best: 0 }
      w.participants += 1
      w.volume += agg.volume
      w.sets   += agg.sets
      w.best    = Math.max(w.best, agg.best)
      weekAgg.set(key, w)
    }
  }
  const weeks = [...weekAgg.entries()]
    .sort(([a], [b]) => String(a).localeCompare(String(b)))
    .map(([key, v]) => ({
      key:          String(key),
      label:        weekLabel(v.from),
      from:         v.from.toISOString(),
      participants: v.participants,
      totalReps:    v.volume,
      sets:         v.sets,
      best:         v.best,
    }))
  const weekIndex = new Map(weeks.map((w, i) => [w.key, i]))

  // ─── Уровни участников ─────────────────────────────────────────────────────
  const levels = alive
    .map(([userId, row]) => {
      const bests = orderedWeeks(row).map((w) => w.agg.best)
      return {
        userId,
        displayName:  row.name,
        // Те же последние BASELINE_WINDOW недель, что и в недельном зачёте.
        level:        round2(mean(bests.slice(-BASELINE_WINDOW))),
        resultsCount: bests.length,
        best:         Math.max(...bests),
        inScoring:    bests.length > 0,
      }
    })
    .sort((a, b) => b.level - a.level)

  // ─── Прогресс каждого по общей шкале недель ────────────────────────────────
  // Кроме зачётного результата отдаём объём и число подходов: в зачёт идёт только лучший
  // подход, но работа, из которой он вырос, должна быть видна.
  const series = alive
    .map(([userId, row]) => ({
      userId,
      displayName: row.name,
      points: orderedWeeks(row).map(({ key, agg }) => ({
        index:  weekIndex.get(key) ?? 0,
        reps:   agg.best,
        volume: agg.volume,
        sets:   agg.sets,
      })),
    }))
    .sort((a, b) => b.points.length - a.points.length)

  // ─── Личный итог ───────────────────────────────────────────────────────────
  const me = byUser.get(payload.sub)
  const myWeeks = me ? orderedWeeks(me) : []
  const myBests = myWeeks.map((w) => w.agg.best)
  const my = {
    weeks: myWeeks.map(({ key, agg }) => ({
      key, label: weekLabel(agg.from), from: agg.from.toISOString(),
      best: agg.best, volume: agg.volume, sets: agg.sets,
    })),
    level:     myBests.length > 0 ? round2(mean(myBests.slice(-BASELINE_WINDOW))) : null,
    best:      myBests.length > 0 ? Math.max(...myBests) : null,
    inScoring: myBests.length > 0,
    totals: {
      weeks:  myWeeks.length,
      sets:   myWeeks.reduce((a, w) => a + w.agg.sets, 0),
      volume: myWeeks.reduce((a, w) => a + w.agg.volume, 0),
    },
  }

  const record = levels.reduce<{ reps: number; displayName: string } | null>(
    (best, l) => (best === null || l.best > best.reps ? { reps: l.best, displayName: l.displayName } : best), null,
  )

  return sendOk(reply, {
    exercise: { id: exercise.id, name: exercise.name, measurement: exercise.measurement },
    totals: {
      weeks:        weeks.length,
      participants: levels.length,
      // Сумма ВСЕХ подходов, а не только зачётных: это и есть проделанная работа.
      totalReps:    weeks.reduce((a, w) => a + w.totalReps, 0),
      totalSets:    weeks.reduce((a, w) => a + w.sets, 0),
      record,
    },
    my,
    levels,
    series,
    weeks,
  })
}

// GET /api/v1/stats/weekly?exerciseId=&offset=&week=
export async function getWeeklyStandings(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string; offset?: string; week?: string } }>, reply: FastifyReply) {
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  /**
   * Неделя задаётся якорем и смещением от него.
   *
   * Якорь по умолчанию — сегодня, и тогда `offset=-1` означает привычное «прошлая неделя».
   * Но на страницу можно прийти по ссылке из разбора, а такая ссылка обязана указывать на
   * одну и ту же неделю и через год — поэтому в ней стоит ключ `2026-W32`, а не смещение.
   * Дальше человек листает «раньше/позже» уже от него: без якоря первое же нажатие уводило
   * бы к неделе, отсчитанной от сегодняшнего дня, то есть совсем не к соседней.
   */
  const now = new Date()
  let anchor = now
  if (request.query.week) {
    const exact = weekFromKey(request.query.week)
    if (!exact) return Errors.VALIDATION_ERROR(reply, 'Неделя должна быть вида 2026-W32')
    // Ключ будущей недели прижимаем к сегодняшнему дню, иначе листание назад из будущего
    // несколько нажатий не давало бы никакого эффекта.
    anchor = exact > now ? now : exact
  }
  const offset = Math.min(Math.max(parseInt(request.query.offset ?? '0', 10) || 0, -520), 520)
  const shifted = new Date(anchor.getTime() + offset * 7 * 24 * 60 * 60 * 1000)
  // Вперёд дальше текущей недели ходить некуда: её ещё не отыграли, а будущих не существует.
  const when = shifted > now ? now : shifted

  const standings = await weeklyStandings(this.prisma, exerciseId, when)
  if (!standings) return Errors.EXERCISE_NOT_FOUND(reply)
  return sendOk(reply, standings)
}
