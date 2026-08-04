/**
 * Пересчитывает завершённый турнир после правки результата модератором.
 *
 * Нужен, потому что завершённый турнир хранит снимки: победителя, ожидание и итог по командам,
 * прирост по каждому результату. Если администратор исправил количество повторений, снимки
 * остаются от старого значения, и таблица начинает противоречить самой себе.
 *
 * Награды НЕ трогает: начисление наград — часть завершения турнира, а не пересчёта.
 *
 *   npx tsx --env-file=.env scripts/recalc-tournament.ts --tournament 20
 *   npx tsx --env-file=.env scripts/recalc-tournament.ts --tournament 20 --apply
 */
import { PrismaClient } from '@prisma/client'
import { deviationOf, round2, scoreTournament, toScoringRows } from '../src/services/scoring.service.js'

const prisma = new PrismaClient()

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

async function main() {
  const tournamentId = Number(arg('tournament'))
  const apply = process.argv.includes('--apply')
  if (!Number.isInteger(tournamentId)) throw new Error('Укажите --tournament <id>')

  const tournament = await prisma.tournament.findFirst({
    where:   { id: tournamentId, deletedAt: null },
    include: { teams: { orderBy: { ordinal: 'asc' } } },
  })
  if (!tournament) throw new Error(`Турнир ${tournamentId} не найден`)
  if (tournament.teams.length !== 2) throw new Error('У турнира должно быть ровно две команды')

  const results = await prisma.result.findMany({
    where:   { tournamentId },
    include: {
      user:          { select: { fullName: true } },
      participation: { select: { baseline: true, weight: true } },
    },
    orderBy: { finalRepetitions: 'desc' },
  })

  const rows  = toScoringRows(results)
  const score = scoreTournament(tournament.scoringMethod, tournament.teams.map((t) => t.id), rows)
  const nameOf = (id: number | null) => tournament.teams.find((t) => t.id === id)?.name ?? '—'

  console.log(`\n${tournament.title}`)
  console.log(`Метод подсчёта: ${score.appliedMethod}${score.isCalibration ? ' (калибровочный)' : ''}\n`)

  for (const r of results) {
    const adjusted = r.finalRepetitions !== r.repetitions ? ` (отправлено ${r.repetitions})` : ''
    console.log(`  ${r.user.fullName.padEnd(22)} ${String(r.finalRepetitions).padStart(3)}${adjusted}`)
  }

  console.log()
  for (const t of score.teams) {
    console.log(`  ${nameOf(t.teamId).padEnd(12)} сумма ${String(t.rawSum).padStart(4)}  итог ${t.score.toFixed(2).padStart(8)}`)
  }

  console.log(`\nПобедитель записан:  ${nameOf(tournament.winnerTeamId)}`)
  console.log(`Победитель по счёту: ${nameOf(score.winnerTeamId)}`)

  if (!apply) {
    console.log('\nЭто проверка. Чтобы применить, добавьте --apply.')
    return
  }

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < results.length; i++) {
      await tx.result.update({
        where: { id: results[i].id },
        data:  { deviation: rows[i].weight === 0 ? null : round2(deviationOf(rows[i])) },
      })
    }
    for (const t of score.teams) {
      await tx.team.update({
        where: { id: t.teamId },
        data:  { expectedScore: t.expected, actualScore: t.actual, finalScore: t.score },
      })
    }
    // finishedAt не трогаем: турнир завершился тогда, когда завершился.
    await tx.tournament.update({
      where: { id: tournamentId },
      data:  { winnerTeamId: score.winnerTeamId },
    })
    await tx.auditLog.create({
      data: {
        action:       'tournament.recalculate',
        resourceType: 'tournament',
        resourceId:   String(tournamentId),
        beforeJson:   { winnerTeamId: tournament.winnerTeamId },
        afterJson:    { winnerTeamId: score.winnerTeamId, appliedMethod: score.appliedMethod },
      },
    })
  })

  console.log('\nПересчитано.')
}

main()
  .catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
