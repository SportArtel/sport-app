import type { PrismaClient } from '@prisma/client'
import { finishTournament } from '../services/tournamentFinish.service.js'

/**
 * Досматривает последние турниры до конца.
 *
 * Новые турниры не создаются: соревнование считается по неделям автоматически. Планировщик
 * остался только чтобы корректно завершить те, что ещё идут, — обрывать их на полуслове
 * значит потерять результаты людей.
 */
export async function runTournamentScheduler(prisma: PrismaClient): Promise<void> {
  const now = new Date()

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
