import fp from 'fastify-plugin'
import fastifyRateLimit from '@fastify/rate-limit'
import type { FastifyInstance } from 'fastify'

export default fp(async (app: FastifyInstance) => {
  app.register(fastifyRateLimit, {
    global:       true,
    max:          120,
    timeWindow:   '1 minute',
    keyGenerator: (req) => req.headers['x-real-ip'] as string || req.ip,
  })
})
