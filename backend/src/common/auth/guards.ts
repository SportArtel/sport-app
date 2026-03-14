import type { FastifyRequest, FastifyReply } from 'fastify'
import { Errors } from '../http/errors.js'
import type { RoleName } from '../../config/constants.js'

async function verifyAndCheckBan(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  try {
    await request.jwtVerify()
  } catch {
    Errors.UNAUTHORIZED(reply)
    return false
  }
  const payload = request.user as { sub: number; bannedAt: string | null }
  if (payload.bannedAt) {
    Errors.FORBIDDEN(reply)
    return false
  }
  return true
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  await verifyAndCheckBan(request, reply)
}

export function requireRole(...roles: RoleName[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!await verifyAndCheckBan(request, reply)) return
    const payload = request.user as { role: string }
    if (!roles.includes(payload.role as RoleName)) {
      return Errors.FORBIDDEN(reply)
    }
  }
}
