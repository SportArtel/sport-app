import type { PrismaClient } from '@prisma/client'
import { settleWeek } from '../services/weeklyAwards.service.js'

/**
 * Закрытие недели: награды за только что завершившуюся.
 *
 * Награждаем прошлую неделю, а не текущую: текущая ещё идёт, и её итоги могут измениться
 * до воскресного вечера. Пересчёт идемпотентен, поэтому повторные прогоны безопасны —
 * это важнее точного попадания в момент, чем разовый запуск ровно в полночь.
 *
 * Именно пересчёт, а не доначисление. Задача крутится ежечасно и всю следующую неделю
 * закрывает одну и ту же прошлую, а подход можно записать задним числом: при доначислении
 * сменившийся состав призёров давал вторую медаль поверх первой, не убирая её.
 *
 * Раньше этот файл назывался tournamentScheduler и, кроме наград, доводил до конца
 * незавершённые турниры. Турниров не осталось, доводить нечего.
 */
export async function runWeeklyAwards(prisma: PrismaClient, now = new Date()): Promise<void> {
  const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const { week, granted, revoked } = await settleWeek(prisma, lastWeek)

  // Снятие логируем всегда, даже одно: награда, которая ушла у человека из профиля, —
  // это то, о чём спросят, и ответ должен находиться в логе, а не восстанавливаться по памяти.
  if (granted.length > 0 || revoked.length > 0) {
    console.log(
      `Week ${week}: granted ${granted.length}, revoked ${revoked.length}`,
      revoked.length > 0 ? JSON.stringify(revoked) : '',
    )
  }
}
