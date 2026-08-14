/**
 * Приводит уже начисленные недельные награды в соответствие с таблицами их недель.
 *
 * Зачем понадобился. Награды за неделю раздавались доначислением без снятия, а подход можно
 * записать задним числом. Стоило составу призёров смениться после первой раздачи — и вторая
 * медаль ложилась поверх первой, не убирая её: за 2026-W32 двое участников оказались
 * одновременно с золотом и серебром за прогресс. Рейтинг считается суммой очков за награды,
 * поэтому у них он завышен.
 *
 * Сам механизм уже починен (`settleWeek` пересчитывает, а не доначисляет; запись задним
 * числом тоже запускает пересчёт), но раздвоенное прошлое от этого не исчезает — его и
 * разбирает этот скрипт.
 *
 * Что делает: для каждой пары «неделя + упражнение», по которой есть недельные награды,
 * прогоняет `reconcileWeekAwards` — тот же код, что работает в проде. Значит результат
 * совпадёт с тем, что показывают таблица недели и её разбор.
 *
 * Чего НЕ делает: не трогает недели, в которых нет ни одного подхода по этому упражнению.
 * Там лежит турнирная эпоха с другим зачётом, и пересчитывать её недельными правилами
 * нельзя — по той же причине, по которой это не делает `settleWeek`.
 *
 * Снятые награды пишутся в `audit_logs`, как и при разовой чистке турнирных наград: медаль,
 * пропавшая из профиля, — это то, о чём спросят.
 *
 *   npx tsx --env-file=.env scripts/reconcile-week-awards.ts           # только показать
 *   npx tsx --env-file=.env scripts/reconcile-week-awards.ts --apply   # применить
 */
import { PrismaClient } from '@prisma/client'
import { planWeeklyAwards, reconcileWeekAwards } from '../src/services/weeklyAwards.service.js'
import { weekFromKey, weekRange } from '../src/services/week.service.js'

const prisma = new PrismaClient()

async function main() {
  const apply = process.argv.includes('--apply')

  // Пары «неделя + упражнение», по которым вообще есть недельные награды.
  const pairs = await prisma.achievement.groupBy({
    by:    ['weekKey', 'exerciseId'],
    where: { weekKey: { not: null }, exerciseId: { not: null } },
  })
  pairs.sort((a, b) => String(a.weekKey).localeCompare(String(b.weekKey)) || (a.exerciseId! - b.exerciseId!))

  console.log(`Недель с наградами: ${pairs.length}\n`)

  let granted = 0
  let revoked = 0
  let skipped = 0

  for (const { weekKey: week, exerciseId } of pairs) {
    const when = weekFromKey(week!)
    if (!when) {
      console.log(`${week}: ключ не разбирается — пропуск`)
      skipped++
      continue
    }

    const { from, to } = weekRange(when)
    const sets = await prisma.workoutSet.count({
      where: { exerciseId: exerciseId!, deletedAt: null, performedOn: { gte: from, lte: to } },
    })
    if (sets === 0) {
      console.log(`${week} упр.${exerciseId}: подходов нет — турнирная неделя, не трогаем`)
      skipped++
      continue
    }

    // Что должно быть, считаем всегда; записываем только с --apply.
    const before = await prisma.achievement.findMany({
      where:  { weekKey: week, exerciseId },
      select: { id: true, userId: true, type: true, category: true },
    })

    if (!apply) {
      /**
       * Сухой прогон считает ровно тот же план, что применит `reconcileWeekAwards`, и
       * показывает разницу. Догадка «одна медаль у двоих» тут не годится: командный кубок
       * принадлежит всему составу, и трое с TEAM_CUP — это норма, а не задвоение.
       */
      const plan = await planWeeklyAwards(prisma, exerciseId!, when)
      const key = (a: { userId: number; type: string; category: string }) => `${a.userId}:${a.type}:${a.category}`
      const planned = new Set(plan.map(key))
      const held = new Set(before.map(key))

      const willRevoke = before.filter((a) => !planned.has(key(a)))
      const willGrant = plan.filter((p) => !held.has(key(p)))
      if (willRevoke.length > 0 || willGrant.length > 0) {
        console.log(`${week} упр.${exerciseId}: снять ${willRevoke.length}, начислить ${willGrant.length}`)
        for (const a of willRevoke) console.log(`    − ${a.type}/${a.category} у #${a.userId}`)
        for (const p of willGrant) console.log(`    + ${p.type}/${p.category} у #${p.userId} (${p.who})`)
      }
      continue
    }

    const result = await reconcileWeekAwards(prisma, exerciseId!, when)
    if (result.granted.length === 0 && result.revoked.length === 0) continue

    granted += result.granted.length
    revoked += result.revoked.length
    console.log(`${week} упр.${exerciseId}: начислено ${result.granted.length}, снято ${result.revoked.length}`)

    for (const a of result.revoked) {
      await prisma.auditLog.create({
        data: {
          action:       'achievement.revoke',
          resourceType: 'achievement',
          resourceId:   `${a.userId}:${week}:${exerciseId}:${a.type}:${a.category}`,
          beforeJson:   { userId: a.userId, weekKey: week, exerciseId, type: a.type, category: a.category },
          afterJson:    { reason: 'пересчёт недели: награда не подтверждается её таблицей' },
        },
      })
    }
  }

  if (apply) {
    console.log(`\nИтого: начислено ${granted}, снято ${revoked}, пропущено недель ${skipped}`)
  } else {
    console.log(`\nСухой прогон. Пропущено недель: ${skipped}. Для применения добавьте --apply`)
  }

  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
