/**
 * Начисляет награды за уже завершённые турниры.
 *
 * Награды хранятся в базе и пишутся один раз — в момент завершения турнира (docs/logics.md 5.6).
 * Но завершение по расписанию долгое время шло мимо начисления, поэтому у всех прошедших
 * турниров таблица наград пустая. Скрипт проходит по истории и проставляет то, что должно было
 * начислиться.
 *
 * Идемпотентен: повторный запуск ничего не дублирует, недостающее дописывает.
 * Уже начисленные вручную награды не трогает.
 *
 *   npx tsx --env-file=.env scripts/backfill-achievements.ts
 *   npx tsx --env-file=.env scripts/backfill-achievements.ts --apply
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const MEDALS = ['GOLD', 'SILVER', 'BRONZE'] as const

async function main() {
  const apply = process.argv.includes('--apply')

  const tournaments = await prisma.tournament.findMany({
    where:   { status: 'finished', deletedAt: null },
    include: { teams: { orderBy: { ordinal: 'asc' } } },
    orderBy: { finishedAt: 'asc' },
  })

  let planned = 0
  let existing = 0

  for (const t of tournaments) {
    const results = await prisma.result.findMany({
      where:   { tournamentId: t.id },
      include: { user: { select: { fullName: true } } },
    })
    if (results.length === 0) continue

    const wanted: { userId: number; type: (typeof MEDALS)[number] | 'TEAM_CUP'; who: string }[] = []

    // Кубок — всем участникам победившей команды.
    if (t.winnerTeamId) {
      for (const r of results.filter((r) => r.teamId === t.winnerTeamId)) {
        wanted.push({ userId: r.userId, type: 'TEAM_CUP', who: r.user.fullName })
      }
    }

    // Медали — по сырым повторениям, гандикап на личный зачёт не влияет.
    // id как второй ключ: при равных повторениях порядок должен быть одинаковым
    // и здесь, и в SQL-версии для прода.
    const podium = [...results].sort((a, b) => b.finalRepetitions - a.finalRepetitions || a.id - b.id)
    for (let i = 0; i < Math.min(3, podium.length); i++) {
      wanted.push({ userId: podium[i].userId, type: MEDALS[i], who: podium[i].user.fullName })
    }

    const already = await prisma.achievement.findMany({
      where:  { tournamentId: t.id },
      select: { userId: true, type: true },
    })
    const has = new Set(already.map((a) => `${a.userId}:${a.type}`))
    const missing = wanted.filter((w) => !has.has(`${w.userId}:${w.type}`))
    existing += already.length

    if (missing.length === 0) continue
    planned += missing.length

    console.log(`\n#${t.id} ${t.title}`)
    for (const m of missing) console.log(`   ${m.type.padEnd(9)} ${m.who}`)

    if (apply) {
      for (const m of missing) {
        await prisma.achievement.upsert({
          where:  { userId_tournamentId_type: { userId: m.userId, tournamentId: t.id, type: m.type } },
          create: { userId: m.userId, tournamentId: t.id, type: m.type, awardedAt: t.finishedAt ?? new Date() },
          update: {},
        })
      }
    }
  }

  console.log(`\nТурниров просмотрено: ${tournaments.length}`)
  console.log(`Уже начислено:        ${existing}`)
  console.log(`${apply ? 'Начислено сейчас:     ' : 'Будет начислено:      '}${planned}`)
  if (!apply && planned > 0) console.log('\nЭто проверка. Чтобы применить, добавьте --apply.')
}

main()
  .catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
