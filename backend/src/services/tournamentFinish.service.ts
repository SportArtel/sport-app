import type { PrismaClient } from '@prisma/client'
import { deviationOf, scoreTournament, toScoringRows, type TournamentScore } from './scoring.service.js'

/**
 * Завершение турнира: подсчёт счёта с гандикапом, фиксация снимков и начисление наград.
 *
 * Единая точка для обоих путей завершения — планировщика (по времени) и ручного действия
 * администратора. Раньше награды начислял только контроллер, поэтому у турниров, завершённых
 * автоматически, наград не появлялось вовсе.
 */
export async function finishTournament(
  prisma: PrismaClient,
  tournamentId: number,
  finishedAt = new Date(),
): Promise<TournamentScore | null> {
  const tournament = await prisma.tournament.findFirst({
    where:   { id: tournamentId, deletedAt: null },
    include: { teams: { orderBy: { ordinal: 'asc' } } },
  })
  if (!tournament) return null

  const results = await prisma.result.findMany({
    where:   { tournamentId },
    include: { participation: { select: { baseline: true, weight: true } } },
  })

  const rows  = toScoringRows(results)
  const score = scoreTournament(tournament.scoringMethod, tournament.teams.map((t) => t.id), rows)

  await prisma.$transaction(async (tx) => {
    // Фиксируем отклонение в каждом результате — завершённый турнир больше не пересчитывается,
    // даже когда история участников продолжит расти.
    for (let i = 0; i < results.length; i++) {
      await tx.result.update({
        where: { id: results[i].id },
        data:  { deviation: rows[i].weight === 0 ? null : Math.round(deviationOf(rows[i]) * 100) / 100 },
      })
    }

    for (const team of score.teams) {
      await tx.team.update({
        where: { id: team.teamId },
        data:  { expectedScore: team.expected, actualScore: team.actual, finalScore: team.score },
      })
    }

    await tx.tournament.update({
      where: { id: tournamentId },
      data:  { status: 'finished', finishedAt, winnerTeamId: score.winnerTeamId },
    })

    if (score.winnerTeamId) {
      for (const r of results.filter((r) => r.teamId === score.winnerTeamId)) {
        await tx.achievement.upsert({
          where:  { userId_tournamentId_type: { userId: r.userId, tournamentId, type: 'TEAM_CUP' } },
          create: { userId: r.userId, tournamentId, type: 'TEAM_CUP' },
          update: {},
        })
      }
    }

    // Личные медали — всегда по сырым повторениям, гандикап на них не влияет.
    const podium = [...results].sort((a, b) => b.finalRepetitions - a.finalRepetitions)
    const medals = ['GOLD', 'SILVER', 'BRONZE'] as const
    for (let i = 0; i < Math.min(3, podium.length); i++) {
      await tx.achievement.upsert({
        where:  { userId_tournamentId_type: { userId: podium[i].userId, tournamentId, type: medals[i] } },
        create: { userId: podium[i].userId, tournamentId, type: medals[i] },
        update: {},
      })
    }

    await tx.outboxEvent.create({
      data: {
        type:         'tournament.finished',
        tournamentId,
        payloadJson:  {
          tournamentId,
          winnerTeamId:  score.winnerTeamId,
          appliedMethod: score.appliedMethod,
          isCalibration: score.isCalibration,
          handicap:      score.handicap,
        },
      },
    })
  })

  return score
}
