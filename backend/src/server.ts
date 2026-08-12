import { buildApp } from './app.js'
import { env } from './config/env.js'
import { runWeeklyAwards } from './jobs/weeklyAwards.job.js'

async function main() {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })

  // Награды за прошедшую неделю. Проверяем раз в час: начисление идемпотентно, поэтому
  // важнее не пропустить неделю, чем попасть ровно в момент её закрытия.
  const awards = () => runWeeklyAwards(app.prisma).catch((err) => {
    app.log.error(err, 'Weekly awards error')
  })
  awards()
  setInterval(awards, 60 * 60_000)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
