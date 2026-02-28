import Fastify from 'fastify'
import fastifyCookie from '@fastify/cookie'
import prismaPlugin   from './plugins/prisma.plugin.js'
import authPlugin     from './plugins/auth.plugin.js'
import corsPlugin     from './plugins/cors.plugin.js'
import swaggerPlugin  from './plugins/swagger.plugin.js'
import rateLimitPlugin from './plugins/rateLimit.plugin.js'

import { authRoutes } from './modules/auth/index.js'

export async function buildApp() {
  const app = Fastify({ logger: true })

  // Plugins
  await app.register(fastifyCookie)
  await app.register(prismaPlugin)
  await app.register(authPlugin)
  await app.register(corsPlugin)
  await app.register(swaggerPlugin)
  await app.register(rateLimitPlugin)

  // Routes
  await app.register(authRoutes)

  return app
}
