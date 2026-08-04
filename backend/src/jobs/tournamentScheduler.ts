import type { PrismaClient } from '@prisma/client'
import { finishTournament } from '../services/tournamentFinish.service.js'
import { runActiveSchedules } from '../services/tournamentSchedule.service.js'

export async function runTournamentScheduler(prisma: PrismaClient): Promise<void> {
  const now = new Date()

  // Конвейер регулярных турниров: создаёт следующий заранее, пока его не остановят.
  for (const result of await runActiveSchedules(prisma, now)) {
    for (const t of result.created) {
      console.log(`Schedule ${result.scheduleId} → created tournament ${t.tournamentId} "${t.title}"`)
    }
    if (result.skipped > 0) {
      console.log(`Schedule ${result.scheduleId}: skipped ${result.skipped} past slot(s)`)
    }
  }

  // upcoming → active (when startAt is reached)
  const toActivate = await prisma.tournament.findMany({
    where: { status: 'upcoming', startAt: { lte: now }, deletedAt: null },
  })
  for (const t of toActivate) {
    await prisma.tournament.update({ where: { id: t.id }, data: { status: 'active' } })
    console.log(`Tournament ${t.id} "${t.title}" → active`)
  }

  // active → finished (when endAt is reached)
  const toFinish = await prisma.tournament.findMany({
    where:  { status: 'active', endAt: { lte: now }, deletedAt: null },
    select: { id: true, title: true },
  })
  for (const t of toFinish) {
    // Тот же код, что и при ручном завершении администратором: подсчёт с гандикапом
    // и начисление наград. Раньше здесь была своя урезанная копия без наград.
    const score = await finishTournament(prisma, t.id, now)
    console.log(
      `Tournament ${t.id} "${t.title}" → finished`,
      score ? `(winner: ${score.winnerTeamId ?? 'ничья'}, метод: ${score.appliedMethod})` : '',
    )
  }
}
