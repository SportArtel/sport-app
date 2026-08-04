/**
 * Проигрывает завершённые турниры задним числом через боевой сервис подсчёта.
 *
 * Показывает, как изменился бы исход каждого турнира при подсчёте с гандикапом, и насколько
 * состав команд предопределял результат. Ничего не меняет в базе — только читает.
 *
 * Запуск:  DATABASE_URL=... npx tsx scripts/replay-scoring.ts
 */
import { PrismaClient } from '@prisma/client'
import { computeBaseline, scoreTournament, type ScoringRow } from '../src/services/scoring.service.js'

const prisma = new PrismaClient()

const fmt = (n: number, w = 6) => n.toFixed(1).padStart(w)

async function main() {
  const tournaments = await prisma.tournament.findMany({
    where:   { status: 'finished', deletedAt: null, finishedAt: { not: null } },
    include: { teams: { orderBy: { ordinal: 'asc' } } },
    orderBy: { finishedAt: 'asc' },
  })

  console.log(' т  n | факт A:B      | ожид A:B      | откл A:B        | сейчас → гандикап')
  console.log('-'.repeat(76))

  let flips = 0
  let scored = 0
  const rawGaps: number[] = []
  const devGaps: number[] = []
  const rosterGaps: number[] = []

  for (const t of tournaments) {
    if (t.teams.length !== 2) continue

    const results = await prisma.result.findMany({
      where:  { tournamentId: t.id },
      select: { teamId: true, finalRepetitions: true, userId: true },
    })
    if (results.length === 0) continue

    // baseline на момент турнира: видны только турниры, завершённые до него
    const rows: ScoringRow[] = []
    for (const r of results) {
      const snap = await computeBaseline(prisma, r.userId, t.exerciseId, t.finishedAt!)
      rows.push({
        teamId:           r.teamId,
        finalRepetitions: r.finalRepetitions,
        baseline:         snap.baseline,
        weight:           snap.weight,
      })
    }

    const teamIds = t.teams.map((tm) => tm.id)
    const withHandicap = scoreTournament('DEVIATION_SUM', teamIds, rows)
    const asIsToday    = scoreTournament('SUM', teamIds, rows)

    const label = (id: number | null) =>
      id === null ? '=' : id === teamIds[0] ? 'A' : 'B'

    const [ha, hb] = withHandicap.teams
    const [ra, rb] = asIsToday.teams
    const changed  = label(asIsToday.winnerTeamId) !== label(withHandicap.winnerTeamId)
    if (changed) flips++
    scored++

    rawGaps.push(Math.abs(ra.score - rb.score))
    // Калибровочные турниры считаются по сырой сумме, их разрыв нельзя усреднять
    // вместе с отклонениями — это разные единицы измерения.
    if (!withHandicap.isCalibration) {
      devGaps.push(Math.abs(ha.score - hb.score))
      rosterGaps.push(Math.abs(ha.expected - hb.expected))
    }

    console.log(
      `${String(t.id).padStart(3)} ${String(results.length).padStart(2)} |` +
      ` ${fmt(ra.score, 5)}:${fmt(rb.score, 5)} |` +
      ` ${fmt(ha.expected, 5)}:${fmt(hb.expected, 5)} |` +
      ` ${fmt(ha.score, 6)}:${fmt(hb.score, 6)} |` +
      ` ${label(asIsToday.winnerTeamId)} → ${label(withHandicap.winnerTeamId)}` +
      `${changed ? '  ← смена' : ''}${withHandicap.isCalibration ? '  (калибровка)' : ''}`,
    )
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

  console.log()
  console.log(`Турниров посчитано:                        ${scored}`)
  console.log(`  из них калибровочных (считаны по SUM):   ${scored - devGaps.length}`)
  console.log(`Победитель меняется:                       ${flips}`)
  console.log()
  console.log('Без калибровочных турниров:')
  console.log(`  перекос составов (взвеш. ожидание):      ${mean(rosterGaps).toFixed(1)}`)
  console.log(`  средний разрыв по сырой сумме, повт.:    ${mean(rawGaps).toFixed(2)}`)
  console.log(`  средний разрыв с гандикапом:             ${mean(devGaps).toFixed(2)}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
