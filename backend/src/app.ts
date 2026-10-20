import { join } from 'path'
import Fastify from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyStatic from '@fastify/static'
import prismaPlugin   from './plugins/prisma.plugin.js'
import authPlugin     from './plugins/auth.plugin.js'
import corsPlugin     from './plugins/cors.plugin.js'
import swaggerPlugin  from './plugins/swagger.plugin.js'
import rateLimitPlugin from './plugins/rateLimit.plugin.js'
import multipartPlugin from './plugins/multipart.plugin.js'

import { authRoutes }           from './modules/auth/index.js'
import { usersRoutes }          from './modules/users/index.js'
import { exercisesRoutes }      from './modules/exercises/index.js'
import { tournamentsRoutes }    from './modules/tournaments/index.js'
import { participationsRoutes } from './modules/participations/index.js'
import { resultsRoutes }        from './modules/results/index.js'
import { votesRoutes }          from './modules/votes/index.js'
import { reportsRoutes }        from './modules/reports/index.js'
import { achievementsRoutes }   from './modules/achievements/index.js'
import { adminRoutes }          from './modules/admin/index.js'
import { statsRoutes }          from './modules/stats/index.js'
import { workoutsRoutes }       from './modules/workouts/index.js'
import { feedRoutes }           from './modules/feed/index.js'
import { recapRoutes }          from './modules/recap/index.js'
import { socialRoutes }         from './modules/social/index.js'
import { clubRequestsRoutes }   from './modules/clubRequests/index.js'
import { clubsRoutes }          from './modules/clubs/index.js'
import { clientLogsRoutes }     from './modules/clientLogs/index.js'
import { androidAppRoutes }     from './modules/androidApp/index.js'

export async function buildApp() {
  const app = Fastify({ logger: true })

  // Plugins
  await app.register(fastifyCookie)
  await app.register(prismaPlugin)
  await app.register(authPlugin)
  await app.register(corsPlugin)
  await app.register(swaggerPlugin)
  await app.register(rateLimitPlugin)
  await app.register(multipartPlugin)

  const uploadsRoot = process.env.UPLOADS_DIR
    ? join(process.env.UPLOADS_DIR, '..')
    : '/opt/sport/uploads'
  await app.register(fastifyStatic, {
    root: uploadsRoot,
    prefix: '/uploads/',
    decorateReply: false,
  })

  // Routes
  await app.register(authRoutes)
  await app.register(usersRoutes)
  await app.register(exercisesRoutes)
  await app.register(tournamentsRoutes)
  await app.register(participationsRoutes)
  await app.register(resultsRoutes)
  await app.register(votesRoutes)
  await app.register(reportsRoutes)
  await app.register(achievementsRoutes)
  await app.register(statsRoutes)
  await app.register(workoutsRoutes)
  await app.register(feedRoutes)
  await app.register(recapRoutes)
  await app.register(socialRoutes)
  await app.register(clubRequestsRoutes)
  await app.register(clubsRoutes)
  await app.register(clientLogsRoutes)
  await app.register(androidAppRoutes)
  await app.register(adminRoutes)

  return app
}
