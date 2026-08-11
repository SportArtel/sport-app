import type { PrismaClient, AchievementCategory, AchievementType } from '@prisma/client'
import { getWeeklyStandings } from './weeklyStandings.service.js'
import { clubsForWeek } from './club.service.js'
import { weekKey, weekRange } from './week.service.js'

/**
 * Награды за завершившуюся неделю.
 *
 * Награда отвечает на вопрос «за что», поэтому у неё есть категория:
 *
 * - ABSOLUTE — топ-3 по лучшему результату. Про силу.
 * - PROGRESS — топ-3 по приросту к своему уровню. Про усилие; здесь может выиграть новичок.
 * - TEAM     — кубок всем участникам победившей команды недели.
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
  for (let i = 0; i < Math.min(3, standings.progress.length); i++) {
    const e = standings.progress[i]
    plan.push({ userId: e.userId, type: MEDALS[i], category: 'PROGRESS', who: e.displayName })
  }

  // Командный кубок: всем участникам победившей команды. При ничьей не награждаем никого —
  // кубок за ничью обесценивает кубок за победу.
  const [a, b] = standings.teams
  if (a && b && a.members > 0 && b.members > 0) {
    const scoreA = a.total + a.handicap
    const scoreB = b.total + b.handicap
    if (scoreA !== scoreB) {
      const winner = scoreA > scoreB ? a.team : b.team
      for (const e of standings.absolute.filter((x) => x.team === winner)) {
        plan.push({ userId: e.userId, type: 'TEAM_CUP', category: 'TEAM', who: e.displayName })
      }
    }
  }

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

/** Начисляет награды за неделю по всем упражнениям, где были подходы. */
export async function awardWeek(prisma: PrismaClient, when: Date, apply = true) {
  const week = weekKey(when)
  const { from, to } = weekRange(when)

  // Награждаем только те недели, в которые кто-то записывал подходы.
  //
  // Уровень считается вместе с историей турниров, и без этой проверки недельные медали
  // начислялись бы задним числом за турнирные недели — поверх наград, уже выданных за те же
  // самые результаты. На проде это успело случиться: за неделю 27 июля – 2 августа люди
  // получили и турнирные медали, и недельные, причём с разными местами.
  const exercises = await prisma.workoutSet.groupBy({
    by:    ['exerciseId'],
    where: { deletedAt: null, performedOn: { gte: from, lte: to } },
  })

  const granted: (AwardPlan & { exerciseId: number })[] = []
  for (const { exerciseId } of exercises) {
    const plan = await planWeeklyAwards(prisma, exerciseId, when)
    for (const p of plan) {
      granted.push({ ...p, exerciseId })
      if (!apply) continue
      // Идемпотентно: у награды уникальный ключ «человек + неделя + упражнение + вид + за что».
      await prisma.achievement.upsert({
        where: {
          userId_weekKey_exerciseId_type_category: {
            userId: p.userId, weekKey: week, exerciseId, type: p.type, category: p.category,
          },
        },
        create: { userId: p.userId, weekKey: week, exerciseId, type: p.type, category: p.category },
        update: {},
      })
    }
  }
  return { week, granted }
}
