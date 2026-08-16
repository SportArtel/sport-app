import type { PrismaClient, AchievementCategory, AchievementType } from '@prisma/client'
import { getWeeklyStandings } from './weeklyStandings.service.js'
import type { TeamStanding, WeeklyEntry } from './weeklyStandings.service.js'
import { clubsForWeek } from './club.service.js'
import { weekEndsAt, weekKey, weekRange } from './week.service.js'

/**
 * Награды за завершившуюся неделю.
 *
 * Награда отвечает на вопрос «за что», поэтому у неё есть категория:
 *
 * - ABSOLUTE — топ-3 по лучшему результату. Про силу.
 * - PROGRESS — топ-3 по приросту к своему уровню. Про усилие; здесь может выиграть новичок.
 * - TEAM_PROGRESS — кубок всем участникам победившей команды. Команды есть только
 *   в «Прогрессе», потому что честного командного счёта по сырой силе не бывает — почему
 *   именно, разобрано в `weeklyTeam.service`.
 * - TEAM     — кубок за командный «Абсолют». Больше не выдаётся: соревнования, за которое
 *   он вручался, не существует. Выданные раньше остаются у людей, см. `reconcileWeekAwards`.
 * - CLUB     — кубок участникам победившего клуба.
 *
 * Золото за силу и золото за прогресс — разные достижения, и складывать их в одну медаль
 * значит потерять смысл обеих.
 *
 * Начисление идемпотентно: повторный прогон ничего не дублирует.
 */

const MEDALS: AchievementType[] = ['GOLD', 'SILVER', 'BRONZE']

/** Очки за награду. Абсолют и прогресс равны — иначе одна из лиг станет второсортной. */
export const AWARD_POINTS: Record<string, number> = {
  'ABSOLUTE:GOLD': 5, 'ABSOLUTE:SILVER': 4, 'ABSOLUTE:BRONZE': 3,
  'PROGRESS:GOLD': 5, 'PROGRESS:SILVER': 4, 'PROGRESS:BRONZE': 3,
  'TEAM:TEAM_CUP': 1,
  'TEAM_PROGRESS:TEAM_CUP': 1,
  'CLUB:CLUB_CUP': 1,
}

export type AwardPlan = {
  userId: number
  type: AchievementType
  category: AchievementCategory
  who: string
}

/** Очки за одну награду. Единственное место, где это знание живёт. */
export function pointsForAward(type: AchievementType, category: AchievementCategory): number {
  return AWARD_POINTS[`${category}:${type}`] ?? 0
}

/**
 * Рейтинг — сумма очков за все награды человека.
 *
 * Считается запросом, а не хранится в колонке: хранимое значение надо поддерживать в
 * актуальном состоянии при каждом начислении, и стоит один раз это забыть — как оно
 * начинает тихо врать. Наград на человека десятки, так что считать дешевле, чем чинить.
 */
export async function ratingsFor(prisma: PrismaClient, userIds: number[]): Promise<Map<number, number>> {
  const result = new Map<number, number>(userIds.map((id) => [id, 0]))
  if (userIds.length === 0) return result

  const rows = await prisma.achievement.groupBy({
    by:     ['userId', 'type', 'category'],
    where:  { userId: { in: userIds } },
    _count: { _all: true },
  })
  for (const r of rows) {
    result.set(r.userId, (result.get(r.userId) ?? 0) + r._count._all * pointsForAward(r.type, r.category))
  }
  return result
}

/** Что должно быть начислено за неделю по упражнению. */
export async function planWeeklyAwards(
  prisma: PrismaClient,
  exerciseId: number,
  when: Date,
): Promise<AwardPlan[]> {
  const standings = await getWeeklyStandings(prisma, exerciseId, when)
  if (!standings) return []

  const plan: AwardPlan[] = []

  // Медали за силу и за прогресс — независимо: один человек может взять обе.
  for (let i = 0; i < Math.min(3, standings.absolute.length); i++) {
    const e = standings.absolute[i]
    plan.push({ userId: e.userId, type: MEDALS[i], category: 'ABSOLUTE', who: e.displayName })
  }
  // В `progress` попадают только те, у кого есть прошлые недели, — за первую неделю медаль
  // за прогресс не даётся. Иначе в неделю, где все просели, её забрал бы нулевой прирост
  // человека, у которого просто не было чего терять.
  for (let i = 0; i < Math.min(3, standings.progress.length); i++) {
    const e = standings.progress[i]
    plan.push({ userId: e.userId, type: MEDALS[i], category: 'PROGRESS', who: e.displayName })
  }

  /**
   * Командный кубок — участникам победившей команды «Прогресса».
   *
   * При ничьей не награждаем никого: кубок за ничью обесценивает кубок за победу. Пустую
   * сторону тоже не считаем победой соперника — выигрывать не у кого. В бедную неделю команд
   * нет вовсе (`standings.teams` пуст), и кубка тоже нет: двое — это дуэль, а не команды.
   */
  const teamCup = (teams: TeamStanding[], members: WeeklyEntry[]) => {
    const [a, b] = teams
    if (!a || !b || a.members === 0 || b.members === 0) return
    if (a.avgGain === b.avgGain) return
    const winner = a.avgGain > b.avgGain ? a.team : b.team
    for (const e of members.filter((x) => x.team === winner)) {
      plan.push({ userId: e.userId, type: 'TEAM_CUP', category: 'TEAM_PROGRESS', who: e.displayName })
    }
  }

  teamCup(standings.teams, standings.progress)

  // Клубный кубок: участникам победившего клуба. Нужны хотя бы два клуба, иначе
  // «победа» единственного клуба ничего не значит.
  const ranked = standings.clubs.filter((c) => c.counted > 0)
  if (ranked.length >= 2 && ranked[0].avgGain !== ranked[1].avgGain) {
    const clubByUser = await clubsForWeek(prisma, standings.absolute.map((e) => e.userId), standings.week.key)
    for (const e of standings.absolute) {
      if (clubByUser.get(e.userId)?.id === ranked[0].clubId) {
        plan.push({ userId: e.userId, type: 'CLUB_CUP', category: 'CLUB', who: e.displayName })
      }
    }
  }

  return plan
}

/**
 * Приводит награды за неделю в соответствие с её таблицей — по всем упражнениям сразу.
 *
 * Именно этим закрывается неделя. Раньше здесь было начисление без снятия, и это оказалось
 * ошибкой: задача крутится ежечасно и всю следующую неделю награждает одну и ту же прошлую,
 * а подход можно записать задним числом. Стоило составу призёров смениться внутри этого
 * окна — и новая медаль ложилась поверх старой, не убирая её. За неделю 2026-W32 двое
 * участников оказались одновременно с золотом и серебром за прогресс, а рейтинг считается
 * суммой очков за награды, так что он у них завышался.
 *
 * Пересчёт идемпотентен, поэтому ежечасный прогон безопасен: он либо ничего не меняет, либо
 * доводит неделю до того состояния, которое видно в её таблице.
 */
export async function settleWeek(prisma: PrismaClient, when: Date) {
  const week = weekKey(when)
  const { from, to } = weekRange(when)

  // Трогаем только те недели, в которые кто-то записывал подходы.
  //
  // Уровень считается вместе с историей турниров, и без этой проверки недельные медали
  // начислялись бы задним числом за турнирные недели — поверх наград, уже выданных за те же
  // самые результаты. На проде это успело случиться: за неделю 27 июля – 2 августа люди
  // получили и турнирные медали, и недельные, причём с разными местами.
  const exercises = await prisma.workoutSet.groupBy({
    by:    ['exerciseId'],
    where: { deletedAt: null, performedOn: { gte: from, lte: to } },
  })

  const granted: (AwardKey & { exerciseId: number })[] = []
  const revoked: (AwardKey & { exerciseId: number })[] = []
  for (const { exerciseId } of exercises) {
    const result = await reconcileWeekAwards(prisma, exerciseId, when)
    for (const a of result.granted) granted.push({ ...a, exerciseId })
    for (const a of result.revoked) revoked.push({ ...a, exerciseId })
  }
  return { week, granted, revoked }
}

// ─── Пересчёт наград задним числом ───────────────────────────────────────────

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000

type AwardKey = { userId: number; type: AchievementType; category: AchievementCategory }

const awardKey = (a: AwardKey) => `${a.userId}:${a.type}:${a.category}`

export type WeekReconciliation = {
  week: string
  granted: AwardKey[]
  revoked: AwardKey[]
}

/** Были ли в эту неделю подходы по упражнению — тот же вопрос, что решает `awardWeek`. */
async function weekHasSets(prisma: PrismaClient, exerciseId: number, when: Date): Promise<boolean> {
  const { from, to } = weekRange(when)
  const count = await prisma.workoutSet.count({
    where: { exerciseId, deletedAt: null, performedOn: { gte: from, lte: to } },
  })
  return count > 0
}

/**
 * Приводит награды за неделю в соответствие с её таблицей.
 *
 * Отличается от `awardWeek` тем, что умеет ОТБИРАТЬ. Начисление при закрытии недели только
 * доначисляет — и это правильно: пока данные не менялись, отбирать нечего, а лишняя операция
 * удаления в еженедельной задаче опаснее, чем её отсутствие. Но подход можно снять или
 * удалить задним числом, и тогда медаль остаётся у того, кто по таблице её больше не держит.
 *
 * Работает без транзакции: план считается десятком запросов, и держать всё это время
 * транзакцию открытой дороже, чем пережить редкий обрыв на середине. Операция идемпотентна —
 * повторный прогон доводит до того же состояния.
 */
export async function reconcileWeekAwards(
  prisma: PrismaClient,
  exerciseId: number,
  when: Date,
): Promise<WeekReconciliation> {
  const week = weekKey(when)
  const plan = await planWeeklyAwards(prisma, exerciseId, when)

  // Строго по ключу «неделя + упражнение»: у турнирных наград `weekKey` пустой, и они сюда
  // не попадают ни при каких условиях. Терять их из-за снятого подхода было бы недопустимо.
  const existing = await prisma.achievement.findMany({
    where:  { weekKey: week, exerciseId },
    select: { id: true, userId: true, type: true, category: true },
  })

  const planned = new Set(plan.map(awardKey))
  const held    = new Set(existing.map(awardKey))

  /**
   * Кубки за командный «Абсолют» не снимаем никогда.
   *
   * Их больше не планируют — соревнования, за которое они вручались, не существует, — так что
   * пересчёт снял бы их у всех при первом же прогоне. Но выданы они были честно, по правилам,
   * которые тогда действовали, и отбирать награду задним числом из-за смены правил нельзя:
   * человек не сделал ничего, чтобы её потерять.
   *
   * Поэтому категория `TEAM` доживает свой век как архивная: не начисляется и не снимается.
   */
  const revoked = existing.filter((a) => a.category !== 'TEAM' && !planned.has(awardKey(a)))
  const granted = plan.filter((p) => !held.has(awardKey(p)))

  if (revoked.length > 0) {
    await prisma.achievement.deleteMany({ where: { id: { in: revoked.map((a) => a.id) } } })
  }
  for (const p of granted) {
    await prisma.achievement.create({
      data: { userId: p.userId, weekKey: week, exerciseId, type: p.type, category: p.category },
    })
  }

  return {
    week,
    granted: granted.map(({ userId, type, category }) => ({ userId, type, category })),
    revoked: revoked.map(({ userId, type, category }) => ({ userId, type, category })),
  }
}

/**
 * Пересчёт наград начиная с недели, в которой изменились данные, и до сегодняшнего дня.
 *
 * Каскад обязателен, и вот почему: уровень человека — среднее его лучших результатов за
 * ПРОШЛЫЕ недели. Убрав подход из недели 30, мы меняем уровень, с которым он входит в недели
 * 31, 32 и дальше, а вместе с уровнем — и прирост, по которому раздаются медали за прогресс.
 * Пересчитать одну неделю и остановиться значит оставить расхождение ровно там, где его
 * труднее всего заметить.
 *
 * Текущая неделя не трогается: она ещё идёт, медали за неё не выдавались, и начислять их
 * досрочно нельзя.
 *
 * Недели без подходов пропускаются — тем же правилом, что и в `awardWeek`: иначе недельные
 * медали поехали бы поверх турнирной эпохи, где зачёт был другой. Исключение — сама неделя,
 * с которой начали: из неё подход только что убрали, и она могла опустеть совсем, а медали
 * за пустую неделю стоять не должны.
 */
export async function reconcileAwardsSince(
  prisma: PrismaClient,
  exerciseId: number,
  since: Date,
  now = new Date(),
): Promise<WeekReconciliation[]> {
  const changes: WeekReconciliation[] = []
  let cursor = weekRange(since).from
  let first = true

  while (weekEndsAt(cursor) < now) {
    if (first || await weekHasSets(prisma, exerciseId, cursor)) {
      const result = await reconcileWeekAwards(prisma, exerciseId, cursor)
      if (result.granted.length > 0 || result.revoked.length > 0) changes.push(result)
    }
    first = false
    cursor = new Date(cursor.getTime() + MS_PER_WEEK)
  }

  return changes
}
