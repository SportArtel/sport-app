import type { PrismaClient } from '@prisma/client'
import { awardWeek } from '../services/weeklyAwards.service.js'

/**
 * Закрытие недели: начисление наград за только что завершившуюся неделю.
 *
 * Награждаем прошлую неделю, а не текущую: текущая ещё идёт, и её итоги могут измениться
 * до воскресного вечера. Начисление идемпотентно, поэтому повторные прогоны безопасны —
 * это важнее точного попадания в момент, чем разовый запуск ровно в полночь.
 *
 * Раньше этот файл назывался tournamentScheduler и, кроме наград, доводил до конца
 * незавершённые турниры. Турниров не осталось, доводить нечего.
 */
export async function runWeeklyAwards(prisma: PrismaClient, now = new Date()): Promise<void> {
  const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const { week, granted } = await awardWeek(prisma, lastWeek)
  if (granted.length > 0) {
    console.log(`Week ${week}: awarded ${granted.length} achievement(s)`)
  }
}
