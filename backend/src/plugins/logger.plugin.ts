import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'

// Fastify has built-in pino logger — this plugin is a placeholder
// for any additional logger configuration needed in the future.
export default fp(async (_app: FastifyInstance) => {
  // no-op: logging is configured in server.ts via fastify({ logger: true })
})
