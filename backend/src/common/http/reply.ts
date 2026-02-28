import type { FastifyReply } from 'fastify'

export function sendOk<T>(reply: FastifyReply, data: T) {
  return reply.status(200).send(data)
}

export function sendCreated<T>(reply: FastifyReply, data: T) {
  return reply.status(201).send(data)
}

export function sendNoContent(reply: FastifyReply) {
  return reply.status(204).send()
}
