import { buildApp } from './app.js'
import { env } from './config/env.js'
import { runWeeklyAwards } from './jobs/weeklyAwards.job.js'
import { startOutboxWorker } from './jobs/outboxWorker.js'
import { startTelegramUpdates } from './jobs/telegramUpdates.js'
import { queueWeekRecap } from './services/telegram.service.js'

async function main() {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })

  // Награды за прошедшую неделю. Проверяем раз в час: начисление идемпотентно, поэтому
  // важнее не пропустить неделю, чем попасть ровно в момент её закрытия. Итоги в группу —
  // после наград: объявляется то, что уже вручено.
  const awards = () => runWeeklyAwards(app.prisma)
    .then(() => queueWeekRecap(app.prisma, app.log))
    .catch((err) => {
      app.log.error(err, 'Weekly awards error')
    })
  awards()
  setInterval(awards, 60 * 60_000)

  // Посты подходов и итоги недели в телеграм-канал.
  startOutboxWorker(app)
  // Реакции и комментарии под этими постами — их авторам в личку.
  startTelegramUpdates(app)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
