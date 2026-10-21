import type { PrismaClient } from '@prisma/client'
import { BASELINE_WINDOW, mean, round2 } from './scoring.service.js'
import { weekKey, weekRange } from './week.service.js'
import { weeklyBests } from './weeklyHistory.service.js'

/**
 * Отметки подхода: «лучший за неделю», личный рекорд, прирост к уровню и сколько подходов
 * сделано в тот день.
 *
 * Их показывают в двух местах — на карточке в ленте и в подписи поста в телеграм-группе, — и
 * считаются они здесь, одним кодом: отметка должна значить одно и то же, где бы её ни показали.
 *
 * Отметка зависит не только от самого подхода, но и от остальных подходов человека: следующий,
 * более сильный подход той же недели забирает «лучший за неделю», удалённый — возвращает.
 * Поэтому они не хранятся, а считаются заново при каждом показе.
 */

/** Сколько недель истории поднимаем ради уровня: дальше прирост всё равно не показываем. */
const GAIN_WINDOW_WEEKS = 26

export type MarkableSet = {
  id: number
  userId: number
  exerciseId: number
  performedOn: Date
  repetitions: number
  exercise: { measurement: string }
}

export type SetMarks = {
  /** Этот подход — лучший у человека за свою неделю (при равенстве — первый), именно он идёт в зачёт. */
  weekBest: boolean
  /** 'new' — побил свой прежний лучший результат, 'repeat' — повторил его. */
  record: 'new' | 'repeat' | null
  /** Прирост к своему уровню — только у зачётного подхода и только после калибровки. */
  gain: number | null
  level: number | null
  /** Сколько всего подходов сделано в этот день — видно, что за подходом стоит работа. */
  setsThatDay: number
}

/** Отметки для набора подходов — за один проход по истории, а не по запросу на подход. */
export async function setMarks(prisma: PrismaClient, sets: MarkableSet[]): Promise<Map<number, SetMarks>> {
  const marks = new Map<number, SetMarks>()
  if (sets.length === 0) return marks

  // Соседние подходы той же недели в набор могут не попасть, поэтому «лучший за неделю»
  // нельзя вычислить по одному набору: тянем все подходы затронутых недель.
  const userIds     = [...new Set(sets.map((r) => r.userId))]
  const exerciseIds = [...new Set(sets.map((r) => r.exerciseId))]
  // Границы — по дням тренировок, а не по первому и последнему подходу набора: лента идёт в
  // порядке записи, а прошлую неделю можно дописать ещё сутки после закрытия. Подход за
  // воскресенье, записанный в понедельник, встаёт первым — и по нему диапазон обрывался на
  // прошлой неделе, а у свежих подходов пропадали «лучший за неделю», рекорд и прирост.
  const days   = sets.map((r) => r.performedOn.getTime())
  const oldest = new Date(Math.min(...days))
  const newest = new Date(Math.max(...days))

  const neighbours = await prisma.workoutSet.findMany({
    where: {
      userId:     { in: userIds },
      exerciseId: { in: exerciseIds },
      deletedAt:  null,
      performedOn: { gte: weekRange(oldest).from, lte: weekRange(newest).to },
    },
    select: { id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true },
  })

  // Лучший подход недели и число подходов за день — по всем подходам, а не только по набору.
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
    prisma.workoutSet.findMany({
      where: {
        userId: { in: userIds }, exerciseId: { in: exerciseIds }, deletedAt: null,
        performedOn: { lte: newest },
      },
      select: { id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true },
    }),
    prisma.result.findMany({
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
  // У «Разного» уровня нет: результат там записан словами. Отметок у его подходов не будет и
  // так — числа в них ноль, — а считать историю впустую незачем.
  const freeIds = new Set(sets.filter((r) => r.exercise.measurement === 'FREE').map((r) => r.exerciseId))
  for (const exId of exerciseIds) {
    if (freeIds.has(exId)) continue
    const history = await weeklyBests(prisma, exId, new Date(), GAIN_WINDOW_WEEKS)
    for (const [userId, row] of history) {
      const weeks = [...row.weeks.entries()].sort(([a], [b]) => a.localeCompare(b))
      for (const [wk] of weeks) {
        // Уровень считается по неделям СТРОГО до этой: иначе человек сравнивался бы сам с собой.
        const past = weeks.filter(([k]) => k < wk).map(([, w]) => w.best)
        // Первая неделя: уровень равен показанному тогда результату, прирост выходит нулевым.
        // То же правило, что в недельном зачёте, — две цифры об одном подходе расходиться
        // не должны.
        const own = weeks.find(([k]) => k === wk)?.[1].best ?? 0
        levelByKey.set(`${userId}:${exId}:${wk}`, round2(past.length > 0 ? mean(past.slice(-BASELINE_WINDOW)) : own))
      }
    }
  }

  for (const r of sets) {
    const wkKey = `${r.userId}:${r.exerciseId}:${weekKey(r.performedOn)}`
    const weekBest = r.repetitions > 0 && weekBestSet.get(wkKey)?.id === r.id
    const level    = levelByKey.get(wkKey) ?? null
    marks.set(r.id, {
      weekBest,
      record: recordOf(r.id, r.repetitions),
      gain:   weekBest && level !== null ? round2(r.repetitions - level) : null,
      level:  weekBest ? level : null,
      setsThatDay: dayCount.get(`${r.userId}:${r.exerciseId}:${r.performedOn.toISOString().slice(0, 10)}`) ?? 1,
    })
  }
  return marks
}
