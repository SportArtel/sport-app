import type { FastifyRequest, FastifyReply } from 'fastify'
import { Errors } from '../http/errors.js'
import type { RoleName } from '../../config/constants.js'

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    await request.jwtVerify()
  } catch {
    return Errors.UNAUTHORIZED(reply)
  }
}

export function requireRole(...roles: RoleName[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    try {
      await request.jwtVerify()
    } catch {
      return Errors.UNAUTHORIZED(reply)
    }
    const payload = request.user as { role: string }
    if (!roles.includes(payload.role as RoleName)) {
      return Errors.FORBIDDEN(reply)
    }
  }
}
