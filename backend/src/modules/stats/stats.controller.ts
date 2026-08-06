import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import { BASELINE_WINDOW, CALIBRATION_TOURNAMENTS, mean, round2 } from '../../services/scoring.service.js'
import { getWeeklyStandings as weeklyStandings } from '../../services/weeklyStandings.service.js'

/**
 * Статистика по упражнению для страницы графиков.
 *
 * Уровень считается той же формулой, что и в подсчёте турниров (среднее последних
 * BASELINE_WINDOW результатов), иначе страница расходилась бы с реальными начислениями.
 */

// GET /api/v1/stats/exercises — упражнения, по которым есть хоть какие-то данные
export async function listStatsExercises(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const rows = await this.prisma.exercise.findMany({
    where:   { deletedAt: null },
    select:  {
      id: true, name: true,
      _count: { select: { tournaments: { where: { status: 'finished', deletedAt: null } } } },
    },
    orderBy: { name: 'asc' },
  })

  const withResults = await this.prisma.result.groupBy({
    by:    ['tournamentId'],
    _count: { _all: true },
  })
  const resultsByTournament = new Map(withResults.map((r) => [r.tournamentId, r._count._all]))

  const tournaments = await this.prisma.tournament.findMany({
    where:  { status: 'finished', deletedAt: null },
    select: { id: true, exerciseId: true },
  })
  const resultsByExercise = new Map<number, number>()
  for (const t of tournaments) {
    resultsByExercise.set(t.exerciseId, (resultsByExercise.get(t.exerciseId) ?? 0) + (resultsByTournament.get(t.id) ?? 0))
  }

  return sendOk(reply, {
    items: rows
      .map((e) => ({ id: e.id, name: e.name, tournaments: e._count.tournaments, results: resultsByExercise.get(e.id) ?? 0 }))
      .filter((e) => e.results > 0)
      .sort((a, b) => b.results - a.results),
  })
}

// GET /api/v1/stats?exerciseId=N
export async function getExerciseStats(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string } }>, reply: FastifyReply) {
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  const exercise = await this.prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return Errors.EXERCISE_NOT_FOUND(reply)

  const payload = request.user as { sub: number }

  const results = await this.prisma.result.findMany({
    where:   { tournament: { exerciseId, status: 'finished', deletedAt: null } },
    select:  {
      userId: true, finalRepetitions: true, submittedAt: true, tournamentId: true,
      user:       { select: { fullName: true, avatarUrl: true, deletedAt: true } },
      tournament: { select: { title: true, finishedAt: true } },
    },
    orderBy: { submittedAt: 'asc' },
  })

  // ─── Итоги по упражнению ───────────────────────────────────────────────────
  const tournamentIds = [...new Set(results.map((r) => r.tournamentId))]
  const record = results.reduce<typeof results[number] | null>(
    (best, r) => (best === null || r.finalRepetitions > best.finalRepetitions ? r : best), null,
  )

  // ─── Турниры: сколько человек и сколько повторений ─────────────────────────
  const byTournament = new Map<number, { title: string; finishedAt: Date | null; participants: number; totalReps: number }>()
  for (const r of results) {
    const row = byTournament.get(r.tournamentId) ?? {
      title: r.tournament.title, finishedAt: r.tournament.finishedAt, participants: 0, totalReps: 0,
    }
    row.participants += 1
    row.totalReps    += r.finalRepetitions
    byTournament.set(r.tournamentId, row)
  }
  const tournaments = [...byTournament.entries()]
    .map(([id, v]) => ({ id, ...v, finishedAt: v.finishedAt?.toISOString() ?? null }))
    .sort((a, b) => (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''))

  // ─── Уровни участников ─────────────────────────────────────────────────────
  const byUser = new Map<number, { name: string; deleted: boolean; reps: number[] }>()
  for (const r of results) {
    const row = byUser.get(r.userId) ?? { name: r.user.fullName, deleted: r.user.deletedAt !== null, reps: [] }
    row.reps.push(r.finalRepetitions)
    byUser.set(r.userId, row)
  }
  const levels = [...byUser.entries()]
    .filter(([, v]) => !v.deleted)
    .map(([userId, v]) => ({
      userId,
      displayName:  v.name,
      // Те же последние BASELINE_WINDOW результатов, что и в подсчёте турниров.
      level:        round2(mean(v.reps.slice(-BASELINE_WINDOW))),
      resultsCount: v.reps.length,
      best:         Math.max(...v.reps),
      inScoring:    v.reps.length >= CALIBRATION_TOURNAMENTS,
    }))
    .sort((a, b) => b.level - a.level)

  // ─── Прогресс каждого по общей шкале турниров ──────────────────────────────
  // Общая ось нужна, чтобы линии были сопоставимы: у людей разный набор турниров,
  // и без единой шкалы графики врали бы о том, кто когда выступал.
  const tournamentIndex = new Map(tournaments.map((t, i) => [t.id, i]))
  const series = [...byUser.entries()]
    .filter(([, v]) => !v.deleted)
    .map(([userId, v]) => ({
      userId,
      displayName: v.name,
      points: results
        .filter((r) => r.userId === userId)
        .map((r) => ({ index: tournamentIndex.get(r.tournamentId) ?? 0, reps: r.finalRepetitions })),
    }))
    .sort((a, b) => b.points.length - a.points.length)

  // ─── Личный прогресс ───────────────────────────────────────────────────────
  const mine = results.filter((r) => r.userId === payload.sub)
  const my = {
    results: mine.map((r) => ({
      tournamentId: r.tournamentId,
      title:        r.tournament.title,
      finishedAt:   r.tournament.finishedAt?.toISOString() ?? null,
      reps:         r.finalRepetitions,
    })),
    level:     mine.length > 0 ? round2(mean(mine.slice(-BASELINE_WINDOW).map((r) => r.finalRepetitions))) : null,
    best:      mine.length > 0 ? Math.max(...mine.map((r) => r.finalRepetitions)) : null,
    inScoring: mine.length >= CALIBRATION_TOURNAMENTS,
  }

  return sendOk(reply, {
    exercise: { id: exercise.id, name: exercise.name },
    totals: {
      tournaments:  tournamentIds.length,
      participants: levels.length,
      totalReps:    results.reduce((a, r) => a + r.finalRepetitions, 0),
      record:       record ? { reps: record.finalRepetitions, displayName: record.user.fullName } : null,
    },
    my,
    levels,
    series,
    tournaments,
    calibrationTournaments: CALIBRATION_TOURNAMENTS,
  })
}

// GET /api/v1/stats/weekly?exerciseId=&week=
export async function getWeeklyStandings(this: FastifyInstance, request: FastifyRequest<{ Querystring: { exerciseId?: string; offset?: string } }>, reply: FastifyReply) {
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  if (isNaN(exerciseId)) return Errors.VALIDATION_ERROR(reply, 'exerciseId is required')

  // offset=-1 — прошлая неделя, 0 или пусто — текущая.
  const offset = Math.min(Math.max(parseInt(request.query.offset ?? '0', 10) || 0, -52), 0)
  const when = new Date(Date.now() + offset * 7 * 24 * 60 * 60 * 1000)

  const standings = await weeklyStandings(this.prisma, exerciseId, when)
  if (!standings) return Errors.EXERCISE_NOT_FOUND(reply)
  return sendOk(reply, standings)
}
