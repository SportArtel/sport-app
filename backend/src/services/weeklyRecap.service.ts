import type { PrismaClient, AchievementCategory, AchievementType } from '@prisma/client'
import { weekFromKey, weekKey, weekLabel, weekRange } from './week.service.js'
import { getWeeklyStandings } from './weeklyStandings.service.js'
import type { ClubStanding, TeamStanding, WeeklyEntry, WeeklyStandings } from './weeklyStandings.service.js'
import { TEAM_NAMES, archivedAbsoluteTeams } from './weeklyTeam.service.js'
import { clubsForWeek } from './club.service.js'
import { partMatchesForWeek } from './clubWeek.service.js'
import type { PartMatch } from './clubWeek.service.js'

/**
 * Разбор завершившейся недели.
 *
 * Зачем он вообще. Соревнование недели закрывается молча: медали появляются счётчиком в
 * профиле, и человек узнаёт о своей награде, только если сам туда зайдёт и заметит, что
 * число выросло. Неделя, ради которой люди занимались, не имеет ни итога, ни момента, ни
 * места, куда можно вернуться и посмотреть, что там было.
 *
 * Разбор — документ, а не событие: у него постоянный адрес по ключу недели, и он одинаково
 * открывается и в понедельник, и через полгода. Объявление о нём живёт в ленте, потому что
 * лента — единственное место, куда заходят по привычке.
 *
 * Считается на лету, а не снимком при закрытии недели. Так уже устроены медали:
 * `reconcileAwardsSince` пересчитывает награды закрытых недель, когда кто-то снимает подход.
 * Снимок разошёлся бы с медалями, которые сам же показывает, — и разошёлся бы именно там,
 * где расхождение труднее всего заметить. Цена решения названа прямо: разбор задним числом
 * меняется вслед за данными, и медаль, о которой уже объявлено, может исчезнуть.
 *
 * Награды берутся из таблицы, а не пересчитываются заново. Разбор отвечает на вопрос «что
 * вручено», а не «что причиталось бы»: показать медаль, которой у человека нет, хуже, чем
 * не показать ничего.
 */

const MEDALS: AchievementType[] = ['GOLD', 'SILVER', 'BRONZE']

export type RecapMedalist = {
  userId: number
  displayName: string
  avatarUrl: string | null
  type: AchievementType
  /** Результат недели — то, чем взято золото в «Абсолюте». */
  best: number
  /** Прирост к своему уровню — то, чем взято золото в «Прогрессе». */
  gain: number
  level: number
  /** Первая неделя человека: прироста у него нет по построению. */
  firstWeek: boolean
}

export type RecapCup = {
  category: AchievementCategory
  /** За что болеют: «Синие», «Красные» или название клуба. */
  name: string
  /** Счёт победителя — уже посчитанный, чтобы разбор не пересчитывал его по-своему. */
  score: string
  members: { userId: number; displayName: string }[]
}

/** Как неделя изменила уровень человека — то, с чем он войдёт в следующую. */
export type RecapLevelChange = {
  userId: number
  displayName: string
  before: number
  after: number
  delta: number
  firstWeek: boolean
}

export type RecapExercise = {
  exercise: { id: number; name: string; measurement: 'REPS' | 'MINUTES' }
  participants: number
  sets: number
  volume: number
  medals: { absolute: RecapMedalist[]; progress: RecapMedalist[] }
  cups: RecapCup[]
  levels: RecapLevelChange[]
}

export type RecapAward = {
  type: AchievementType
  category: AchievementCategory
  exerciseId: number
  exerciseName: string
  /** У кубка — за кого он взят; у медали пусто. */
  teamName: string | null
}

/** Как неделя прошла у того, кто смотрит разбор. */
export type RecapMine = {
  /** Записывал ли подходы на этой неделе. Пустую неделю нельзя показывать таблицей нулей. */
  participated: boolean
  awards: RecapAward[]
  results: {
    exerciseId: number
    exerciseName: string
    measurement: 'REPS' | 'MINUTES'
    best: number
    sets: number
    level: number
    levelAfter: number
    gain: number
    firstWeek: boolean
    /** Место в «Абсолюте» и число участников: место без знаменателя ничего не говорит. */
    rankAbsolute: number
    ofAbsolute: number
    /** Место в «Прогрессе». null — первая неделя, в этой таблице его нет. */
    rankProgress: number | null
    ofProgress: number
  }[]
}

export type WeekRecap = {
  week: { key: string; label: string; from: string; to: string; isCurrent: boolean }
  /** Соседние недели, в которые кто-то занимался: по ним ходит навигация разбора. */
  prevWeek: string | null
  nextWeek: string | null
  exercises: RecapExercise[]
  /**
   * Встречи частей клубов за неделю. Медалей за них нет — это соревнование внутри компании, —
   * но итог объявляется вместе с остальными: иначе узнать, кто взял неделю, можно было бы,
   * только зайдя в «Клубы» до понедельника, пока счёт ещё на экране.
   */
  partMatches: PartMatch[]
  totals: { participants: number; sets: number; volume: number }
  mine: RecapMine
}

/** Медаль или кубок — одна строка из таблицы наград вместе с тем, кто её держит. */
type AwardRow = {
  userId: number
  exerciseId: number | null
  type: AchievementType
  category: AchievementCategory
  user: { id: number; fullName: string; avatarUrl: string | null }
}

const isMedal = (a: { type: AchievementType }) => MEDALS.includes(a.type)

/** Счёт, которым выигран командный кубок, — тот же, по которому он и начислялся. */
function teamScore(t: TeamStanding | undefined): string {
  if (!t) return ''
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
  return t.avgGain > 0 ? `+${fmt(t.avgGain)}` : fmt(t.avgGain)
}

function clubScore(c: ClubStanding | undefined): string {
  if (!c) return ''
  return c.avgGain > 0 ? `+${c.avgGain.toFixed(2)}` : c.avgGain.toFixed(2)
}

/**
 * Неделя, за которую уже можно показать разбор.
 *
 * Это последняя неделя с подходами, которая при этом закрылась. Текущая не годится: она ещё
 * идёт, награды за неё не вручены, и разбор показал бы недоигранную партию.
 */
export async function latestRecapWeek(prisma: PrismaClient, now = new Date()): Promise<string | null> {
  const { from } = weekRange(now)
  // Неделя, в которой занимались только «Разным», — не неделя зачёта: разбирать в ней нечего.
  const last = await prisma.workoutSet.findFirst({
    where:   { deletedAt: null, user: { deletedAt: null }, performedOn: { lt: from }, exercise: { measurement: { not: 'FREE' } } },
    orderBy: { performedOn: 'desc' },
    select:  { performedOn: true },
  })
  return last ? weekKey(last.performedOn) : null
}

/** Ближайшая соседняя неделя с подходами — чтобы по разборам можно было ходить подряд. */
async function neighbourWeek(
  prisma: PrismaClient,
  bound: Date,
  direction: 'before' | 'after',
): Promise<string | null> {
  const row = await prisma.workoutSet.findFirst({
    where: {
      deletedAt: null, performedOn: direction === 'before' ? { lt: bound } : { gt: bound },
      exercise: { measurement: { not: 'FREE' } },
    },
    orderBy: { performedOn: direction === 'before' ? 'desc' : 'asc' },
    select:  { performedOn: true },
  })
  return row ? weekKey(row.performedOn) : null
}

/**
 * Награды человека за неделю — то, ради чего в ленте показывается вручение.
 *
 * Отдельно от полного разбора и намеренно дёшево: этот запрос уходит при каждом открытии
 * ленты, а полный разбор — только когда его открыли.
 */
export async function myAwardsForWeek(
  prisma: PrismaClient,
  userId: number,
  week: string,
): Promise<RecapAward[]> {
  const rows = await prisma.achievement.findMany({
    where:   { userId, weekKey: week },
    select:  { type: true, category: true, exerciseId: true, exercise: { select: { name: true } } },
    orderBy: { id: 'asc' },
  })
  if (rows.length === 0) return []

  // Названия команд нужны только кубкам, поэтому и поднимаем их только под кубки. Состав
  // нигде не лежит, и за нынешним приходится идти в таблицу недели — но идём туда, лишь
  // когда кубок действительно есть, а это редкость.
  const when = weekFromKey(week)
  const teamNames = new Map<string, string>()
  const exercisesWith = (category: AchievementCategory) =>
    new Set(rows.filter((r) => r.category === category && r.exerciseId).map((r) => r.exerciseId!))

  if (when) {
    for (const exId of exercisesWith('TEAM_PROGRESS')) {
      const standings = await getWeeklyStandings(prisma, exId, when)
      const team = standings?.progress.find((e) => e.userId === userId)?.team
      if (team !== null && team !== undefined) teamNames.set(`TEAM_PROGRESS:${exId}`, TEAM_NAMES[team] ?? '')
    }
  }
  // Кубки за командный «Абсолют» больше не выдаются, но у старых недель они есть.
  for (const exId of exercisesWith('TEAM')) {
    const mine = (await archivedAbsoluteTeams(prisma, exId, week)).get(userId)
    if (mine !== undefined) teamNames.set(`TEAM:${exId}`, TEAM_NAMES[mine] ?? '')
  }
  const club = rows.some((r) => r.category === 'CLUB')
    ? (await clubsForWeek(prisma, [userId], week)).get(userId) ?? null
    : null

  return rows.map((r) => ({
    type:         r.type,
    category:     r.category,
    exerciseId:   r.exerciseId ?? 0,
    exerciseName: r.exercise?.name ?? '',
    teamName:     r.category === 'CLUB'
      ? club?.name ?? null
      : teamNames.get(`${r.category}:${r.exerciseId}`) ?? null,
  }))
}

/**
 * Полный разбор недели.
 *
 * @param meId  чей личный итог показать: разбор без «а что там у меня» читается как чужая сводка
 */
export async function getWeekRecap(
  prisma: PrismaClient,
  week: string,
  meId: number,
): Promise<WeekRecap | null> {
  const when = weekFromKey(week)
  if (!when) return null

  const { from, to } = weekRange(when)
  const isCurrent = weekKey(new Date()) === week

  // Упражнения недели — только те, в которые кто-то записывал подходы. Пустые разделы
  // в разборе означали бы «здесь ничего не было» там, где соревнования просто не случилось.
  const [active, prevWeek, nextWeek, awardRows] = await Promise.all([
    prisma.workoutSet.groupBy({
      by:    ['exerciseId'],
      where: { deletedAt: null, performedOn: { gte: from, lte: to }, user: { deletedAt: null } },
    }),
    neighbourWeek(prisma, from, 'before'),
    neighbourWeek(prisma, to, 'after'),
    prisma.achievement.findMany({
      where:  { weekKey: week },
      select: {
        userId: true, exerciseId: true, type: true, category: true,
        user: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: { id: 'asc' },
    }),
  ])

  const awards: AwardRow[] = awardRows
  const exercises: RecapExercise[] = []
  const mineResults: RecapMine['results'] = []
  const allStandings: WeeklyStandings[] = []

  for (const { exerciseId } of active) {
    const standings = await getWeeklyStandings(prisma, exerciseId, when)
    if (!standings) continue
    allStandings.push(standings)

    const byUser = new Map(standings.absolute.map((e) => [e.userId, e]))
    const exAwards = awards.filter((a) => a.exerciseId === exerciseId)

    const medalist = (a: AwardRow): RecapMedalist => {
      const e = byUser.get(a.userId)
      return {
        userId:      a.userId,
        displayName: e?.displayName ?? a.user.fullName,
        avatarUrl:   e?.avatarUrl ?? a.user.avatarUrl,
        type:        a.type,
        best:        e?.best ?? 0,
        gain:        e?.gain ?? 0,
        level:       e?.level ?? 0,
        firstWeek:   (e?.weeksCounted ?? 0) === 0,
      }
    }
    // Порядок задаёт медаль, а не таблица: разбор рассказывает, кому что вручено.
    const byRank = (a: RecapMedalist, b: RecapMedalist) => MEDALS.indexOf(a.type) - MEDALS.indexOf(b.type)
    const medals = {
      absolute: exAwards.filter((a) => isMedal(a) && a.category === 'ABSOLUTE').map(medalist).sort(byRank),
      progress: exAwards.filter((a) => isMedal(a) && a.category === 'PROGRESS').map(medalist).sort(byRank),
    }

    // ─── Кубки ───────────────────────────────────────────────────────────────
    // Кубок один на команду, а в таблице наград он лежит строкой на каждого участника:
    // собираем обратно в один кубок со списком тех, кто его взял.
    const cups: RecapCup[] = []
    const cupHolders = (category: AchievementCategory) =>
      exAwards.filter((a) => !isMedal(a) && a.category === category)

    const progressHolders = cupHolders('TEAM_PROGRESS')
    if (progressHolders.length > 0) {
      const team = standings.progress.find((e) => e.userId === progressHolders[0].userId)?.team ?? null
      cups.push({
        category: 'TEAM_PROGRESS',
        name:     team === null ? 'Команда' : TEAM_NAMES[team],
        score:    teamScore(standings.teams.find((t) => t.team === team)),
        members:  progressHolders.map((a) => ({ userId: a.userId, displayName: byUser.get(a.userId)?.displayName ?? a.user.fullName })),
      })
    }

    /**
     * Кубок за командный «Абсолют» — только у старых недель: соревнование отменено, новых
     * не выдают. Счёта у него здесь нет и быть не может — считался он по форе, которой в
     * нынешнем зачёте не существует, и показать сегодня можно только за кого он взят.
     */
    const legacyHolders = cupHolders('TEAM')
    if (legacyHolders.length > 0) {
      const archived = await archivedAbsoluteTeams(prisma, exerciseId, week)
      const team = archived.get(legacyHolders[0].userId) ?? null
      cups.push({
        category: 'TEAM',
        name:     team === null ? 'Команда' : TEAM_NAMES[team],
        score:    '',
        members:  legacyHolders.map((a) => ({ userId: a.userId, displayName: byUser.get(a.userId)?.displayName ?? a.user.fullName })),
      })
    }

    const clubHolders = cupHolders('CLUB')
    if (clubHolders.length > 0) {
      const club = (await clubsForWeek(prisma, [clubHolders[0].userId], week)).get(clubHolders[0].userId) ?? null
      cups.push({
        category: 'CLUB',
        name:     club?.name ?? 'Клуб',
        score:    clubScore(standings.clubs.find((c) => c.clubId === club?.id)),
        members:  clubHolders.map((a) => ({ userId: a.userId, displayName: byUser.get(a.userId)?.displayName ?? a.user.fullName })),
      })
    }

    // ─── Что неделя изменила ─────────────────────────────────────────────────
    // Главный вопрос читателя разбора — «что этот результат поменял». Уровень и есть ответ:
    // с ним человек войдёт в следующую неделю, и от него будет считаться прирост.
    const levels: RecapLevelChange[] = standings.absolute
      .map((e: WeeklyEntry) => ({
        userId:      e.userId,
        displayName: e.displayName,
        before:      e.level,
        after:       e.levelAfter,
        delta:       Math.round((e.levelAfter - e.level) * 100) / 100,
        firstWeek:   e.weeksCounted === 0,
      }))
      .sort((a, b) => b.delta - a.delta || a.displayName.localeCompare(b.displayName))

    exercises.push({
      exercise:     standings.exercise,
      participants: standings.absolute.length,
      sets:         standings.absolute.reduce((a, e) => a + e.sets, 0),
      volume:       standings.absolute.reduce((a, e) => a + e.volume, 0),
      medals,
      cups,
      levels,
    })

    // ─── Личный итог ─────────────────────────────────────────────────────────
    const rankAbsolute = standings.absolute.findIndex((e) => e.userId === meId)
    const rankProgress = standings.progress.findIndex((e) => e.userId === meId)
    const me = byUser.get(meId)
    if (me) {
      mineResults.push({
        exerciseId:   standings.exercise.id,
        exerciseName: standings.exercise.name,
        measurement:  standings.exercise.measurement,
        best:         me.best,
        sets:         me.sets,
        level:        me.level,
        levelAfter:   me.levelAfter,
        gain:         me.gain,
        firstWeek:    me.weeksCounted === 0,
        rankAbsolute: rankAbsolute + 1,
        ofAbsolute:   standings.absolute.length,
        rankProgress: rankProgress >= 0 ? rankProgress + 1 : null,
        ofProgress:   standings.progress.length,
      })
    }
  }

  // Участник считается один раз на всю неделю, даже если занимался несколькими упражнениями:
  // «на этой неделе занимались 12 человек» — это про людей, а не про строчки в таблицах.
  const [peopleThisWeek, partMatches] = await Promise.all([
    prisma.workoutSet.groupBy({
      by:    ['userId'],
      where: { deletedAt: null, performedOn: { gte: from, lte: to }, user: { deletedAt: null } },
    }),
    partMatchesForWeek(prisma, week, allStandings),
  ])

  return {
    week: {
      key:   week,
      label: weekLabel(when),
      from:  from.toISOString().slice(0, 10),
      to:    to.toISOString().slice(0, 10),
      isCurrent,
    },
    prevWeek,
    nextWeek,
    exercises,
    partMatches,
    totals: {
      participants: peopleThisWeek.length,
      sets:         exercises.reduce((a, e) => a + e.sets, 0),
      volume:       exercises.reduce((a, e) => a + e.volume, 0),
    },
    mine: {
      participated: mineResults.length > 0,
      awards: awards
        .filter((a) => a.userId === meId)
        .map((a) => {
          const ex = exercises.find((e) => e.exercise.id === a.exerciseId)
          const cup = ex?.cups.find((c) => c.category === a.category)
          return {
            type:         a.type,
            category:     a.category,
            exerciseId:   a.exerciseId ?? 0,
            exerciseName: ex?.exercise.name ?? '',
            teamName:     isMedal(a) ? null : cup?.name ?? null,
          }
        }),
      results: mineResults,
    },
  }
}
