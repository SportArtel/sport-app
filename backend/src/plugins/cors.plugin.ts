import fp from 'fastify-plugin'
import fastifyCors from '@fastify/cors'
import type { FastifyInstance } from 'fastify'
import { env } from '../config/env.js'

export default fp(async (app: FastifyInstance) => {
  app.register(fastifyCors, {
    origin:      env.FRONTEND_URL,
    credentials: true,
  })
})
