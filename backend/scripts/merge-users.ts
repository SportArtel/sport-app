/**
 * Сливает дублирующийся аккаунт в основной.
 *
 * Нужен, потому что baseline считается по истории одного пользователя: пока один человек
 * заведён двумя аккаунтами (например, зашёл сначала через Google, потом через Telegram),
 * у него две оборванные истории и заниженный вес в обеих.
 *
 * По умолчанию ничего не меняет — только показывает, что будет сделано.
 *
 *   npx tsx scripts/merge-users.ts --from 14 --into 8            # проверка
 *   npx tsx scripts/merge-users.ts --from 14 --into 8 --apply    # выполнить
 *
 * Перед --apply на проде обязательно снять свежий дамп.
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

async function main() {
  const from  = Number(arg('from'))
  const into  = Number(arg('into'))
  const apply = process.argv.includes('--apply')

  if (!Number.isInteger(from) || !Number.isInteger(into) || from === into) {
    throw new Error('Укажите --from <id> и --into <id> (разные числа)')
  }

  const [source, target] = await Promise.all([
    prisma.user.findUnique({ where: { id: from } }),
    prisma.user.findUnique({ where: { id: into } }),
  ])
  if (!source) throw new Error(`Пользователь ${from} не найден`)
  if (!target) throw new Error(`Пользователь ${into} не найден`)

  console.log(`Источник: #${source.id} ${source.fullName} <${source.email}>`)
  console.log(`Приёмник: #${target.id} ${target.fullName} <${target.email}>`)

  // Один турнир — одно участие: если оба аккаунта играли в одном турнире, это разные люди
  // либо двойное участие, и сливать вслепую нельзя.
  const overlap = await prisma.$queryRaw<{ tournament_id: number }[]>`
    SELECT p1.tournament_id FROM participations p1
    JOIN participations p2 ON p2.tournament_id = p1.tournament_id
    WHERE p1.user_id = ${from} AND p2.user_id = ${into}
  `
  if (overlap.length > 0) {
    throw new Error(`Аккаунты пересекаются в турнирах: ${overlap.map((o) => o.tournament_id).join(', ')} — слияние отменено`)
  }

  // Голос на один результат — один на пользователя.
  const voteClash = await prisma.$queryRaw<{ result_id: number }[]>`
    SELECT v1.result_id FROM votes v1
    JOIN votes v2 ON v2.result_id = v1.result_id
    WHERE v1.user_id = ${from} AND v2.user_id = ${into}
  `
  if (voteClash.length > 0) {
    throw new Error(`Оба аккаунта голосовали за результаты: ${voteClash.map((v) => v.result_id).join(', ')} — слияние отменено`)
  }

  const counts = {
    participations: await prisma.participation.count({ where: { userId: from } }),
    results:        await prisma.result.count({ where: { userId: from } }),
    votes:          await prisma.vote.count({ where: { userId: from } }),
    achievements:   await prisma.achievement.count({ where: { userId: from } }),
    reports:        await prisma.report.count({ where: { reporterId: from } }),
    oauth:          await prisma.oauthIdentity.count({ where: { userId: from } }),
  }
  console.log('\nБудет перенесено:')
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(16)} ${v}`)

  if (!apply) {
    console.log('\nЭто проверка. Чтобы выполнить, добавьте --apply (сначала снимите дамп базы).')
    return
  }

  await prisma.$transaction(async (tx) => {
    await tx.participation.updateMany({ where: { userId: from }, data: { userId: into } })
    await tx.result.updateMany({ where: { userId: from }, data: { userId: into } })
    await tx.vote.updateMany({ where: { userId: from }, data: { userId: into } })
    await tx.achievement.updateMany({ where: { userId: from }, data: { userId: into } })
    await tx.report.updateMany({ where: { reporterId: from }, data: { reporterId: into } })
    // Способ входа переезжает вместе с историей, иначе человек потеряет доступ.
    await tx.oauthIdentity.updateMany({ where: { userId: from }, data: { userId: into } })
    await tx.refreshToken.deleteMany({ where: { userId: from } })

    await tx.user.update({
      where: { id: from },
      data:  {
        status:    'deleted',
        deletedAt: new Date(),
        fullName:  'Пользователь удален',
        email:     `merged-${from}-into-${into}@noemail.invalid`,
        avatarUrl: null, city: null, age: null,
      },
    })

    await tx.auditLog.create({
      data: {
        action:       'user.merge',
        resourceType: 'user',
        resourceId:   String(from),
        beforeJson:   { userId: from, fullName: source.fullName, email: source.email },
        afterJson:    { mergedInto: into, moved: counts },
      },
    })
  })

  const history = await prisma.result.count({ where: { userId: into } })
  console.log(`\nГотово. У #${into} теперь ${history} результатов.`)
}

main()
  .catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
