import { buildApp } from './app.js'
import { env } from './config/env.js'
import { runTournamentScheduler } from './jobs/tournamentScheduler.js'

async function main() {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })

  // Run scheduler every 60 seconds
  setInterval(() => {
    runTournamentScheduler(app.prisma).catch((err) => {
      app.log.error(err, 'Tournament scheduler error')
    })
  }, 60_000)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
