import type { PrismaClient } from '@prisma/client'
import { BASELINE_WINDOW, CALIBRATION_TOURNAMENTS, mean, round2 } from './scoring.service.js'
import { weekEndsAt, weekKey, weekLabel, weekRange } from './week.service.js'
import { clubsForWeek } from './club.service.js'
import { TEAM_NAMES, teamsForWeek } from './weeklyTeam.service.js'

/**
 * Недельный зачёт по упражнению.
 *
 * Соревнование не создаётся администратором и не хранится как сущность: неделя есть всегда,
 * а результат недели — лучший подход участника за эту неделю.
 *
 * Таблиц две, потому что одна не может быть честной сразу для всех:
 *
 * - «Абсолют» — по сырым повторениям. Здесь выигрывает самый сильный, и это правильно:
 *   иначе рекорд обесценивается.
 * - «Прогресс» — по превышению своего обычного уровня. Здесь у новичка с 8 повторениями
 *   те же шансы, что у ветерана с 30. Без этой таблицы слабые участники не имеют цели вовсе.
 */

/** Сколько недель истории смотрим для уровня. */
const LEVEL_WEEKS = 26

export type WeeklyEntry = {
  userId: number
  displayName: string
  avatarUrl: string | null
  /** Лучший подход недели — он и есть результат. */
  best: number
  /** Сколько подходов сделано за неделю. */
  sets: number
  /** Суммарный объём за неделю — справочно, в зачёт не идёт. */
  volume: number
  /** Уровень: среднее лучших результатов прошлых недель. null, пока недель мало. */
  level: number | null
  /** Прирост к своему уровню. null у тех, кто ещё калибруется. */
  gain: number | null
  weeksCounted: number
  inProgressTable: boolean
  /** Команда недели: 0 — синие, 1 — красные. null, если назначения нет. */
  team: number | null
}

export type TeamStanding = {
  team: number
  name: string
  members: number
  /** Сумма лучших результатов — привычная цифра. */
  total: number
  /** Ожидание по составу: сумма уровней. По разнице начисляется фора. */
  expected: number
  /** Фора, начисленная более слабой по составу команде. */
  handicap: number
  /** Средний прирост зачётных участников — счёт в таблице «Прогресс». */
  avgGain: number
  counted: number
}

export type ClubStanding = {
  clubId: number
  name: string
  members: number
  /** Средний прирост участников клуба — по нему и определяется место. */
  avgGain: number
  /** Лучший результат клуба за неделю — справочно. */
  best: number
  /** Сколько участников клуба уже прошли калибровку и попали в счёт. */
  counted: number
}

export type WeeklyStandings = {
  exercise: { id: number; name: string; measurement: 'REPS' | 'MINUTES' }
  week: { key: string; label: string; from: string; to: string; endsAt: string; isCurrent: boolean }
  absolute: WeeklyEntry[]
  progress: WeeklyEntry[]
  /**
   * Кто выступал на этой неделе, но ещё калибруется.
   *
   * Отдельно от `progress`, а не внутри него: по `progress` начисляются медали, и человек
   * без прироста не должен попадать в тройку. Но и молча выкидывать его нельзя — иначе
   * новичок открывает «Прогресс», не находит себя и решает, что его подходы не засчитались.
   */
  calibrating: WeeklyEntry[]
  teams: TeamStanding[]
  clubs: ClubStanding[]
  calibrationWeeks: number
}

/** Лучший подход каждого участника за каждую неделю — основа и результата, и уровня. */
async function weeklyBests(prisma: PrismaClient, exerciseId: number, until: Date) {
  const from = new Date(until.getTime() - LEVEL_WEEKS * 7 * 24 * 60 * 60 * 1000)
  const sets = await prisma.workoutSet.findMany({
    where:  { exerciseId, performedOn: { gte: from, lte: until } },
    select: { userId: true, repetitions: true, performedOn: true,
              user: { select: { fullName: true, avatarUrl: true, deletedAt: true } } },
  })

  // userId → weekKey → { best, sets, volume }
  const byUser = new Map<number, {
    name: string; avatar: string | null; deleted: boolean
    weeks: Map<string, { best: number; sets: number; volume: number }>
  }>()

  for (const s of sets) {
    const row = byUser.get(s.userId) ?? {
      name: s.user.fullName, avatar: s.user.avatarUrl, deleted: s.user.deletedAt !== null,
      weeks: new Map<string, { best: number; sets: number; volume: number }>(),
    }
    const key = weekKey(s.performedOn)
    const w = row.weeks.get(key) ?? { best: 0, sets: 0, volume: 0 }
    w.best = Math.max(w.best, s.repetitions)
    w.sets += 1
    w.volume += s.repetitions
    row.weeks.set(key, w)
    byUser.set(s.userId, row)
  }
  return byUser
}

export async function getWeeklyStandings(
  prisma: PrismaClient,
  exerciseId: number,
  when = new Date(),
): Promise<WeeklyStandings | null> {
  const exercise = await prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return null

  const key = weekKey(when)
  const { from, to } = weekRange(when)
  const byUser = await weeklyBests(prisma, exerciseId, to)

  const entries: WeeklyEntry[] = []
  for (const [userId, row] of byUser) {
    if (row.deleted) continue
    const thisWeek = row.weeks.get(key)
    if (!thisWeek) continue

    // Уровень считается по ПРОШЛЫМ неделям: результат текущей недели в него не входит,
    // иначе прирост всегда стремился бы к нулю — человек сравнивался бы сам с собой.
    const past = [...row.weeks.entries()]
      .filter(([k]) => k < key)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, w]) => w.best)
    const window = past.slice(-BASELINE_WINDOW)
    const level = window.length > 0 ? round2(mean(window)) : null
    const inProgress = past.length >= CALIBRATION_TOURNAMENTS

    entries.push({
      userId,
      displayName: row.name,
      avatarUrl:   row.avatar,
      best:        thisWeek.best,
      sets:        thisWeek.sets,
      volume:      thisWeek.volume,
      level,
      gain:        inProgress && level !== null ? round2(thisWeek.best - level) : null,
      weeksCounted: past.length,
      inProgressTable: inProgress,
      team: null as number | null,
    })
  }

  // ─── Командный зачёт ───────────────────────────────────────────────────────
  // Составы собраны автоматически при первых подходах недели, поэтому здесь остаётся
  // только посчитать.
  //
  // «Абсолют» — сумма результатов плюс фора по разнице ожидаемых сил: балансировка на входе
  // не бывает идеальной, и остаток компенсируется арифметикой.
  // «Прогресс» — СРЕДНИЙ прирост, а не сумма: иначе команда с большим числом зачётных
  // участников выигрывала бы численностью.
  const teamByUser = await teamsForWeek(prisma, exerciseId, key)
  for (const e of entries) e.team = teamByUser.get(e.userId)?.team ?? null

  const teamAgg = [0, 1].map((t) => {
    const mine = entries.filter((e) => e.team === t)
    const gains = mine.map((e) => e.gain).filter((g): g is number => g !== null)
    return {
      team:     t,
      name:     TEAM_NAMES[t],
      members:  mine.length,
      total:    mine.reduce((a, e) => a + e.best, 0),
      expected: round2(mine.reduce((a, e) => a + (teamByUser.get(e.userId)?.level ?? 0), 0)),
      handicap: 0,
      avgGain:  gains.length ? round2(mean(gains)) : 0,
      counted:  gains.length,
    }
  })
  const gap = round2(Math.abs(teamAgg[0].expected - teamAgg[1].expected))
  const weaker = teamAgg[0].expected <= teamAgg[1].expected ? 0 : 1
  teamAgg[weaker].handicap = gap
  const teams: TeamStanding[] = teamAgg

  // ─── Межклубный зачёт ──────────────────────────────────────────────────────
  // Счёт клуба — СРЕДНИЙ прирост его участников, а не сумма: иначе большой клуб выигрывал бы
  // численностью, а не тем, как занимались люди.
  //
  // В счёт идут только те, у кого уровень уже определён: у остальных прироста просто нет.
  const clubByUser = await clubsForWeek(prisma, entries.map((e) => e.userId), key)
  const clubAgg = new Map<number, { name: string; gains: number[]; members: number; best: number }>()
  for (const e of entries) {
    const club = clubByUser.get(e.userId)
    if (!club) continue
    const row = clubAgg.get(club.id) ?? { name: club.name, gains: [], members: 0, best: 0 }
    row.members += 1
    row.best = Math.max(row.best, e.best)
    if (e.gain !== null) row.gains.push(e.gain)
    clubAgg.set(club.id, row)
  }
  const clubs: ClubStanding[] = [...clubAgg.entries()]
    .map(([clubId, v]) => ({
      clubId,
      name:    v.name,
      members: v.members,
      counted: v.gains.length,
      best:    v.best,
      avgGain: v.gains.length ? round2(mean(v.gains)) : 0,
    }))
    // Клубы, где ещё никто не прошёл калибровку, показываем внизу: сравнивать их не с чем.
    .sort((a, b) => (b.counted > 0 ? 1 : 0) - (a.counted > 0 ? 1 : 0) || b.avgGain - a.avgGain)

  return {
    exercise: { id: exercise.id, name: exercise.name, measurement: exercise.measurement },
    week: {
      key,
      label:     weekLabel(when),
      from:      from.toISOString().slice(0, 10),
      to:        to.toISOString().slice(0, 10),
      endsAt:    weekEndsAt(when).toISOString(),
      isCurrent: weekKey(new Date()) === key,
    },
    absolute: [...entries].sort((a, b) => b.best - a.best || a.displayName.localeCompare(b.displayName)),
    // В «Прогрессе» участвуют только те, у кого уровень уже определён: сравнивать прирост
    // с неизвестным уровнем нельзя.
    progress: entries
      .filter((e) => e.gain !== null)
      .sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0) || a.displayName.localeCompare(b.displayName)),
    // Кто ближе к концу калибровки — выше: так виднее, что это состояние временное.
    calibrating: entries
      .filter((e) => e.gain === null)
      .sort((a, b) => b.weeksCounted - a.weeksCounted || a.displayName.localeCompare(b.displayName)),
    teams,
    clubs,
    calibrationWeeks: CALIBRATION_TOURNAMENTS,
  }
}
