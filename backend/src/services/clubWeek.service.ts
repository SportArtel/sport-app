import type { PrismaClient } from '@prisma/client'
import { nextWeekKey, rostersForWeek } from './club.service.js'
import { LATE_SET_GRACE_MS, dayLabel, weekEndsAt, weekKey, weekLabel, weekOpenForSets, weekRange } from './week.service.js'
import { getWeeklyStandings } from './weeklyStandings.service.js'
import type { WeeklyStandings } from './weeklyStandings.service.js'
import { mean, round2 } from './scoring.service.js'

/**
 * Неделя клуба: кто в нём, что каждый сделал за неделю и, если клуб поделён, счёт частей.
 *
 * Упражнения — все сразу. Раньше счёт считался по одному упражнению, которое страница брала
 * незаметно для человека, — последнему, выбранному при записи подхода, — и в неделю, когда
 * его не делал никто, клуб выглядел пустым: у всех «не выходил» и счёт 0 : 0, хотя люди
 * занимались другим.
 *
 * Счёта частей два — те же, что у личного зачёта:
 *
 * - «Абсолют» — сумма лучших подходов участников части: кто сильнее;
 * - «Прогресс» — средний прирост к своему уровню: кто больше прибавил. Здесь у новичка те же
 *   шансы, что у самого сильного, — по одной сумме сильнейший выигрывал бы каждую неделю.
 *
 * Каждое упражнение — отдельная встреча: подтягивания с минутами зарядки не складываются.
 * Итог недели в каждом зачёте — сколько упражнений выиграла часть.
 *
 * Уровень и прирост берутся из недельного зачёта, а не считаются здесь заново: прирост
 * человека в клубе обязан совпадать с тем, что стоит против его имени в таблице «Прогресс».
 *
 * Считается на лету, как разбор недели и медали: снимок разошёлся бы с ними, стоит снять
 * подход. Закрытая неделя меняется только в первые сутки после закрытия — пока в неё ещё
 * можно дописать подход (`weekOpenForSets`), — и от модерации.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export type WeekResult = { exerciseId: number; best: number; sets: number; gain: number | null }

type PartSide = {
  partId: number
  /** Сколько человек из части делали упражнение на этой неделе. */
  trained: number
  /** Сумма их лучших подходов — счёт «Абсолюта». */
  sum: number
  /** Сколько из них идёт в «Прогресс»: у остальных первая неделя, сравнивать не с чем. */
  counted: number
  /** Средний прирост к своему уровню — счёт «Прогресса». */
  avgGain: number | null
}

/**
 * Победитель встречи частей в одном упражнении — только при явном перевесе и только когда
 * в каждой части есть кого сравнивать: «победа» части, у которой соперник просто не выходил,
 * ничего не говорит. Ничья остаётся ничьёй: назначать победителя из двух равных значит
 * обесценить победу.
 */
function winnerOf(sides: PartSide[], present: (s: PartSide) => boolean, value: (s: PartSide) => number) {
  if (sides.length < 2 || !sides.every(present)) return null
  const top = [...sides].sort((a, b) => value(b) - value(a))
  return value(top[0]) !== value(top[1]) ? top[0].partId : null
}

/** Счёт частей за неделю: встреча в каждом упражнении и итог в обоих зачётах. */
export function scoreParts(
  parts: { id: number }[],
  members: { partId: number | null; results: WeekResult[] }[],
  nextPartIds: (number | null)[],
  exerciseIds: number[],
) {
  const byExercise = exerciseIds
    .map((exerciseId) => {
      const sides: PartSide[] = parts.map((p) => {
        const rows = members
          .filter((m) => m.partId === p.id)
          .flatMap((m) => m.results.filter((x) => x.exerciseId === exerciseId))
        const gains = rows.flatMap((x) => (x.gain === null ? [] : [x.gain]))
        return {
          partId:  p.id,
          trained: rows.length,
          sum:     rows.reduce((a, x) => a + x.best, 0),
          counted: gains.length,
          avgGain: gains.length ? round2(mean(gains)) : null,
        }
      })
      return {
        exerciseId,
        parts:          sides,
        absoluteWinner: winnerOf(sides, (s) => s.trained > 0, (s) => s.sum),
        progressWinner: winnerOf(sides, (s) => s.counted > 0, (s) => s.avgGain ?? 0),
      }
    })
    // Упражнение, которого в частях на этой неделе не делал никто, — не встреча.
    .filter((x) => x.parts.some((s) => s.trained > 0))

  const wins = (pick: (x: (typeof byExercise)[number]) => number | null) =>
    parts.map((p) => ({ partId: p.id, wins: byExercise.filter((x) => pick(x) === p.id).length }))

  return {
    /** В каждой части на этой неделе кто-то есть — иначе счёта нет вовсе. */
    comparable:     parts.every((p) => members.some((m) => m.partId === p.id)),
    /** То же на следующую неделю: по нему видно, когда части встретятся впервые. */
    nextComparable: parts.every((p) => nextPartIds.includes(p.id)),
    byExercise,
    absolute: wins((x) => x.absoluteWinner),
    progress: wins((x) => x.progressWinner),
  }
}

/**
 * Результаты недели участников по упражнениям — из таблиц недельного зачёта.
 *
 * В «Прогресс» человек идёт, только если ему есть с чем сравнивать: в первую неделю прирост
 * нулевой по построению, и в среднем части он стал бы штрафом за новичка — то же правило,
 * что у команд и клубов.
 */
function resultsByUser(standings: (WeeklyStandings | null)[], userIds: Set<number>) {
  const results = new Map<number, WeekResult[]>()
  for (const s of standings) {
    if (!s) continue
    for (const e of s.absolute) {
      if (!userIds.has(e.userId)) continue
      results.set(e.userId, [...(results.get(e.userId) ?? []), {
        exerciseId: s.exercise.id,
        best:       e.best,
        sets:       e.sets,
        gain:       e.weeksCounted > 0 ? e.gain : null,
      }])
    }
  }
  return results
}

/** Неделя клуба на дату `when` — текущая или любая прошедшая. null — клуба нет. */
export async function getClubWeek(prisma: PrismaClient, clubId: number, when: Date, now = new Date()) {
  const club = await prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
  if (!club) return null

  const week = weekKey(when)
  const nextWeek = nextWeekKey(when)
  const prevDate = new Date(when.getTime() - WEEK_MS)
  const nextDate = new Date(when.getTime() + WEEK_MS)

  // Состав нужен на обе недели: решение о клубе и части вступает в силу со следующей, и уже
  // принятое должно быть видно сразу — иначе человек, только что выбравший часть, не поймёт,
  // записался ли его выбор вообще.
  const [rostersNow, rostersNext, parts, exercises] = await Promise.all([
    rostersForWeek(prisma, week),
    rostersForWeek(prisma, nextWeek),
    prisma.subclub.findMany({
      where:   { clubId, deletedAt: null },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true },
    }),
    // «Разное» вне зачёта, и колонки в клубном счёте у него нет.
    prisma.exercise.findMany({
      where:   { isActive: true, deletedAt: null, measurement: { not: 'FREE' } },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true, measurement: true },
    }),
  ])
  const roster = rostersNow.get(clubId) ?? []
  const nextRoster = rostersNext.get(clubId) ?? []
  const userIds = [...new Set([...roster, ...nextRoster].map((r) => r.userId))]

  const [users, standings, lastSets] = await Promise.all([
    prisma.user.findMany({
      where:  { id: { in: userIds }, deletedAt: null },
      select: { id: true, fullName: true, avatarUrl: true },
    }),
    Promise.all(userIds.length > 0 ? exercises.map((e) => getWeeklyStandings(prisma, e.id, when)) : []),
    prisma.workoutSet.groupBy({
      by:    ['userId'],
      where: { userId: { in: userIds }, deletedAt: null },
      _max:  { performedOn: true },
    }),
  ])
  const byId = new Map(users.map((u) => [u.id, u]))
  const inRoster = new Set(roster.map((r) => r.userId))
  const nextByUser = new Map(nextRoster.map((r) => [r.userId, r]))
  const lastByUser = new Map(lastSets.map((s) => [s.userId, s._max.performedOn]))
  const results = resultsByUser(standings, inRoster)

  const members = roster
    .filter((r) => byId.has(r.userId))
    .map((r) => {
      const own = results.get(r.userId) ?? []
      const next = nextByUser.get(r.userId)
      const last = lastByUser.get(r.userId)
      return {
        userId:      r.userId,
        displayName: byId.get(r.userId)!.fullName,
        avatarUrl:   byId.get(r.userId)!.avatarUrl,
        partId:      r.subclub?.id ?? null,
        /** Со следующей недели не в клубе: вышел или перешёл в другой. */
        leaving:     !next,
        /** Часть со следующей недели, если человек остаётся. */
        nextPartId:  next?.subclub?.id ?? null,
        results:     own,
        sets:        own.reduce((a, x) => a + x.sets, 0),
        /**
         * Когда человек занимался в последний раз — для тех, у кого неделя пустая.
         *
         * Пустая неделя названа датой, а не «не выходил»: так читалось «не выходил из клуба»,
         * а дата к тому же говорит, давно ли человек пропал.
         */
        lastSetLabel: last ? dayLabel(last, now) : null,
      }
    })
    // Кто занимался — выше: состав читают, чтобы увидеть живых.
    .sort((a, b) => b.sets - a.sets || a.displayName.localeCompare(b.displayName, 'ru'))

  // Новички: со следующей недели в клубе, на этой — ещё нет.
  const joining = nextRoster
    .filter((r) => !inRoster.has(r.userId) && byId.has(r.userId))
    .map((r) => ({
      userId:      r.userId,
      displayName: byId.get(r.userId)!.fullName,
      avatarUrl:   byId.get(r.userId)!.avatarUrl,
      partId:      r.subclub?.id ?? null,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ru'))

  const score = parts.length >= 2
    ? scoreParts(parts, members, nextRoster.map((r) => r.subclub?.id ?? null), exercises.map((e) => e.id))
    : null

  return {
    club: { id: club.id, name: club.name },
    week: {
      key:       week,
      label:     weekLabel(when),
      endsAt:    weekEndsAt(when).toISOString(),
      /** С этого момента неделя заморожена: подходы за неё больше не принимаются. */
      frozenAt:  new Date(weekEndsAt(when).getTime() + LATE_SET_GRACE_MS).toISOString(),
      isCurrent: week === weekKey(now),
      /** Неделя закрыта, но подходы за неё ещё принимаются: итог может уточниться. */
      settling:  week !== weekKey(now) && weekOpenForSets(when, now),
    },
    prevWeek: { key: weekKey(prevDate), label: weekLabel(prevDate) },
    nextWeek: { key: nextWeek, start: dayLabel(weekRange(nextDate).from, now) },
    parts,
    exercises,
    members,
    joining,
    activity: {
      members: members.length,
      trained: members.filter((m) => m.sets > 0).length,
      sets:    members.reduce((a, m) => a + m.sets, 0),
    },
    /** null — клуб не поделён на части. */
    score,
  }
}

export type PartMatch = {
  clubId: number
  clubName: string
  parts: { id: number; name: string }[]
  byExercise: ReturnType<typeof scoreParts>['byExercise']
  absolute: { partId: number; wins: number }[]
  progress: { partId: number; wins: number }[]
}

/**
 * Встречи частей всех поделённых клубов за неделю — для разбора недели и итогов в ленте.
 *
 * Таблицы зачёта передаются готовыми: разбор их уже посчитал, и второй проход по тем же
 * неделям был бы чистой платой за разделение. Неделя без встречи — когда одна из частей
 * пуста или в частях никто не занимался — в итоги не попадает: объявлять нечего.
 */
export async function partMatchesForWeek(
  prisma: PrismaClient,
  week: string,
  standings: WeeklyStandings[],
): Promise<PartMatch[]> {
  const [clubs, rosters] = await Promise.all([
    prisma.club.findMany({
      where:   { deletedAt: null },
      orderBy: { name: 'asc' },
      select:  {
        id: true, name: true,
        subclubs: { where: { deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true, name: true } },
      },
    }),
    rostersForWeek(prisma, week),
  ])

  const matches: PartMatch[] = []
  for (const club of clubs) {
    if (club.subclubs.length < 2) continue
    const roster = rosters.get(club.id) ?? []
    const results = resultsByUser(standings, new Set(roster.map((r) => r.userId)))
    const members = roster.map((r) => ({ partId: r.subclub?.id ?? null, results: results.get(r.userId) ?? [] }))
    const score = scoreParts(club.subclubs, members, [], standings.map((s) => s.exercise.id))
    if (!score.comparable || score.byExercise.length === 0) continue
    matches.push({
      clubId:     club.id,
      clubName:   club.name,
      parts:      club.subclubs,
      byExercise: score.byExercise,
      absolute:   score.absolute,
      progress:   score.progress,
    })
  }
  return matches
}
