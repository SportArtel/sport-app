/**
 * Пересобирает составы недели заново, по нынешним правилам балансировки.
 *
 * Составы намеренно заморожены: назначили при первом подходе — и до конца недели не трогаем,
 * иначе можно было бы перебежать к выигрывающим. Этот скрипт нарушает заморозку осознанно и
 * нужен ровно в одном случае: правила поменялись, и старые составы собраны по правилам,
 * которые мы сами признали ошибочными.
 *
 * Порядок прихода сохраняется: люди переназначаются в том же порядке, в каком они впервые
 * записали подход на этой неделе. Иначе результат зависел бы от того, в каком порядке их
 * вернула база, и повторный прогон дал бы другой ответ.
 *
 *   npx tsx --env-file=.env scripts/rebuild-weekly-teams.ts              # текущая неделя
 *   npx tsx --env-file=.env scripts/rebuild-weekly-teams.ts --week 2026-W33
 *   npx tsx --env-file=.env scripts/rebuild-weekly-teams.ts --dry-run
 */
import { PrismaClient } from '@prisma/client'
import { ensureWeeklyTeams, TEAM_NAMES } from '../src/services/weeklyTeam.service.js'
import { weekKey, weekRange } from '../src/services/week.service.js'

const prisma = new PrismaClient()

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const week = arg('week') ?? weekKey(new Date())

  // Границы недели берём по её ключу: ищем понедельник, чей ключ совпадает.
  let probe = new Date()
  for (let i = 0; i < 520 && weekKey(probe) !== week; i++) {
    probe = new Date(probe.getTime() - 7 * 24 * 60 * 60 * 1000)
  }
  if (weekKey(probe) !== week) throw new Error(`неделя ${week} не найдена`)
  const { from, to } = weekRange(probe)

  // Порядок прихода: по первому подходу недели.
  const sets = await prisma.workoutSet.findMany({
    where:   { deletedAt: null, performedOn: { gte: from, lte: to } },
    select:  { userId: true, exerciseId: true, createdAt: true, user: { select: { fullName: true } } },
    orderBy: { createdAt: 'asc' },
  })

  const firstArrival = new Map<string, { userId: number; exerciseId: number; name: string }>()
  for (const s of sets) {
    const k = `${s.exerciseId}:${s.userId}`
    if (!firstArrival.has(k)) {
      firstArrival.set(k, { userId: s.userId, exerciseId: s.exerciseId, name: s.user.fullName })
    }
  }

  const byExercise = new Map<number, { userId: number; name: string }[]>()
  for (const a of firstArrival.values()) {
    byExercise.set(a.exerciseId, [...(byExercise.get(a.exerciseId) ?? []), { userId: a.userId, name: a.name }])
  }

  console.log(`Неделя ${week}${dryRun ? ' (только показать, ничего не менять)' : ''}\n`)

  for (const [exerciseId, people] of byExercise) {
    const exercise = await prisma.exercise.findUnique({ where: { id: exerciseId } })
    const before = await prisma.weeklyTeam.findMany({ where: { exerciseId, weekKey: week } })

    console.log(`── ${exercise?.name ?? exerciseId} ──`)
    console.log('  было:')
    for (const p of people) {
      const rows = before.filter((r) => r.userId === p.userId)
      const abs = rows.find((r) => r.scope === 'ABSOLUTE')
      const pro = rows.find((r) => r.scope === 'PROGRESS')
      console.log(`    ${p.name.padEnd(20)} абсолют ${abs ? TEAM_NAMES[abs.team] : '—'}, прогресс ${pro ? TEAM_NAMES[pro.team] : '—'}`)
    }

    if (dryRun) { console.log(); continue }

    await prisma.weeklyTeam.deleteMany({ where: { exerciseId, weekKey: week } })

    console.log('  стало:')
    for (const p of people) {
      const r = await prisma.$transaction((tx) => ensureWeeklyTeams(tx, p.userId, exerciseId, from))
      console.log(
        `    ${p.name.padEnd(20)} абсолют ${TEAM_NAMES[r.absolute]}, ` +
        `прогресс ${r.progress === null ? 'не участвует' : TEAM_NAMES[r.progress]} ` +
        `(уровень ${r.level ?? 'неизвестен'})`)
    }
    console.log()
  }
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
