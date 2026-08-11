import type { PrismaClient } from '@prisma/client'
import { weekKey, weekRange } from './week.service.js'

/**
 * Недельная история участника по упражнению — единый источник для зачёта и для графиков.
 *
 * Источников два, и оба обязательны:
 *
 * - подходы (`workout_sets`) — то, как соревнование живёт сейчас;
 * - результаты турниров (`results`) — год истории до перехода на недельный зачёт.
 *
 * Без второго источника уровень у всех оказался бы пустым, и в первый же понедельник все
 * 28 участников — включая тех, кто выступает с прошлого года, — начали бы калибровку заново,
 * а таблица «Прогресс» три недели стояла бы пустой. Результат турнира — это тот же замер
 * максимума в свою неделю, поэтому он и ложится в ту же шкалу.
 *
 * Цена решения: в турнире делали одну попытку, а за неделю лучший подход выбирается из
 * нескольких, поэтому исторический уровень немного занижен и первые недели прирост у всех
 * будет слегка завышен. Это выравнивается само за BASELINE_WINDOW недель и одинаково задевает
 * всех, поэтому на честность сравнения не влияет.
 */

export type WeekAgg = {
  /** Лучший результат недели — он и идёт в зачёт. */
  best: number
  /** Сколько подходов сделано за неделю: у турнирной недели всегда один. */
  sets: number
  /** Суммарный объём за неделю — незачётные подходы видны именно здесь. */
  volume: number
  /** Понедельник этой недели: нужен, чтобы подписать ось графика. */
  from: Date
  /** Видео того подхода, который стал лучшим: именно его показываем в зачёте. */
  bestVideoUrl: string | null
}

export type UserHistory = {
  name: string
  avatar: string | null
  deleted: boolean
  weeks: Map<string, WeekAgg>
}

function put(row: UserHistory, when: Date, reps: number, videoUrl: string | null = null) {
  const key = weekKey(when)
  const w = row.weeks.get(key)
    ?? { best: 0, sets: 0, volume: 0, from: weekRange(when).from, bestVideoUrl: null }
  // Видео переносим только вместе с новым максимумом: показывать надо тот подход,
  // который попал в зачёт, а не последний записанный.
  if (reps > w.best) { w.best = reps; w.bestVideoUrl = videoUrl }
  w.sets += 1
  w.volume += reps
  row.weeks.set(key, w)
}

/**
 * Лучший результат каждого участника за каждую неделю.
 *
 * @param until  верхняя граница; недели после неё не попадают в выборку
 * @param weeks  насколько недель назад смотреть; null — вся история
 */
export async function weeklyBests(
  prisma: PrismaClient,
  exerciseId: number,
  until: Date,
  weeks: number | null,
): Promise<Map<number, UserHistory>> {
  const since = weeks === null
    ? undefined
    : new Date(until.getTime() - weeks * 7 * 24 * 60 * 60 * 1000)

  const [sets, results] = await Promise.all([
    prisma.workoutSet.findMany({
      where:  { exerciseId, deletedAt: null, performedOn: { lte: until, ...(since ? { gte: since } : {}) } },
      select: { userId: true, repetitions: true, performedOn: true,
                videoUrl: true, videoDeletedAt: true,
                user: { select: { fullName: true, avatarUrl: true, deletedAt: true } } },
    }),
    prisma.result.findMany({
      where:  {
        tournament:  { exerciseId, status: 'finished', deletedAt: null },
        submittedAt: { lte: until, ...(since ? { gte: since } : {}) },
      },
      select: { userId: true, finalRepetitions: true, submittedAt: true, videoUrl: true,
                user: { select: { fullName: true, avatarUrl: true, deletedAt: true } } },
    }),
  ])

  const byUser = new Map<number, UserHistory>()
  const rowFor = (userId: number, u: { fullName: string; avatarUrl: string | null; deletedAt: Date | null }) => {
    const row = byUser.get(userId)
      ?? { name: u.fullName, avatar: u.avatarUrl, deleted: u.deletedAt !== null, weeks: new Map() }
    byUser.set(userId, row)
    return row
  }

  for (const s of sets) {
    put(rowFor(s.userId, s.user), s.performedOn, s.repetitions,
        s.videoDeletedAt ? null : s.videoUrl)
  }
  for (const r of results) put(rowFor(r.userId, r.user), r.submittedAt, r.finalRepetitions, r.videoUrl)

  return byUser
}

/** Недели участника по возрастанию — история, на которой строится уровень. */
export function orderedWeeks(row: UserHistory): { key: string; agg: WeekAgg }[] {
  return [...row.weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, agg]) => ({ key, agg }))
}
