import type { PrismaClient } from '@prisma/client'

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
    where: { status: 'active', endAt: { lte: now }, deletedAt: null },
    include: { teams: true },
  })
  for (const t of toFinish) {
    const results = await prisma.result.findMany({ where: { tournamentId: t.id } })

    let winnerTeamId: number | null = null
    if (t.teams.length === 2) {
      const scores = t.teams.map((team) => {
        const teamResults = results.filter((r) => r.teamId === team.id)
        const sum = teamResults.reduce((a, r) => a + r.finalRepetitions, 0)
        const avg = teamResults.length ? sum / teamResults.length : 0
        return { teamId: team.id, score: t.scoringMethod === 'SUM' ? sum : avg }
      })
      scores.sort((a, b) => b.score - a.score)
      if (scores[0].score > 0) winnerTeamId = scores[0].teamId
    }

    await prisma.tournament.update({
      where: { id: t.id },
      data: { status: 'finished', finishedAt: now, winnerTeamId },
    })
    console.log(`Tournament ${t.id} "${t.title}" → finished`)
  }
}
