import fp from 'fastify-plugin'
import fastifyMultipart from '@fastify/multipart'
import type { FastifyInstance } from 'fastify'

export default fp(async (app: FastifyInstance) => {
  app.register(fastifyMultipart, {
    limits: {
      fileSize: 500 * 1024 * 1024, // 500 MB
      files: 1,
    },
  })
})
