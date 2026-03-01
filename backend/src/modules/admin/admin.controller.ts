import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendNoContent } from '../../common/http/reply.js'

function toUserDto(u: { id: number; fullName: string; avatarUrl: string | null; rating: number | null; status: string; bannedAt: Date | null; banReason: string | null; deletedAt: Date | null; roles: { role: { name: string } }[] }) {
  const role = u.roles[0]?.role.name ?? 'user'
  return { id: u.id, displayName: u.fullName, avatarUrl: u.avatarUrl, rating: u.rating, status: u.status, role, banReason: u.banReason }
}

export async function listUsers(this: FastifyInstance, request: FastifyRequest<{ Querystring: { status?: string; role?: string; q?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  if (request.query.status) where.status = request.query.status
  if (request.query.q)      where.fullName = { contains: request.query.q, mode: 'insensitive' }
  if (request.query.cursor) where.id = { gt: parseInt(request.query.cursor, 10) }
  let users = await this.prisma.user.findMany({
    where,
    take:    limit + 1,
    orderBy: { id: 'asc' },
    include: { roles: { include: { role: true } } },
  })
  if (request.query.role) users = users.filter((u) => u.roles.some((r) => r.role.name === request.query.role))
  const hasMore = users.length > limit
  const page    = hasMore ? users.slice(0, limit) : users
  return sendOk(reply, {
    items: page.map(toUserDto),
    page:  { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}

export async function banUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Body: { reason: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  if (u.bannedAt) return reply.status(409).send({ code: 'USER_ALREADY_BANNED', detail: 'User is already banned' })
  const updated = await this.prisma.user.update({
    where: { id },
    data:  { bannedAt: new Date(), banReason: request.body.reason, status: 'banned' },
    include: { roles: { include: { role: true } } },
  })
  return sendOk(reply, toUserDto(updated))
}

export async function unbanUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  const updated = await this.prisma.user.update({
    where: { id },
    data:  { bannedAt: null, banReason: null, status: 'active' },
    include: { roles: { include: { role: true } } },
  })
  return sendOk(reply, toUserDto(updated))
}

export async function changeRole(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string }; Body: { role: string } }>, reply: FastifyReply) {
  const id    = parseInt(request.params.userId, 10)
  const u     = await this.prisma.user.findUnique({ where: { id } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  const validRoles = ['user', 'admin', 'superuser']
  if (!validRoles.includes(request.body.role)) return Errors.VALIDATION_ERROR(reply, 'Invalid role')
  const role = await this.prisma.role.findFirst({ where: { name: request.body.role } })
  if (!role) return Errors.VALIDATION_ERROR(reply, 'Role not found in DB')
  await this.prisma.$transaction([
    this.prisma.userRole.deleteMany({ where: { userId: id } }),
    this.prisma.userRole.create({ data: { userId: id, roleId: role.id } }),
  ])
  const updated = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } })
  return sendOk(reply, toUserDto(updated!))
}

export async function adminSoftDeleteUser(this: FastifyInstance, request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.userId, 10)
  const u  = await this.prisma.user.findUnique({ where: { id } })
  if (!u) return Errors.USER_NOT_FOUND(reply)
  await this.prisma.user.update({ where: { id }, data: { deletedAt: new Date(), status: 'deleted' } })
  return reply.status(202).send({ status: 'delete_scheduled' })
}

export async function listAuditLogs(this: FastifyInstance, request: FastifyRequest<{ Querystring: { actorUserId?: string; action?: string; resourceType?: string; resourceId?: string; limit?: string; cursor?: string } }>, reply: FastifyReply) {
  const limit = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 100)
  const where: Record<string, unknown> = {}
  if (request.query.actorUserId)  where.actorUserId  = parseInt(request.query.actorUserId, 10)
  if (request.query.action)       where.action       = request.query.action
  if (request.query.resourceType) where.resourceType = request.query.resourceType
  if (request.query.resourceId)   where.resourceId   = request.query.resourceId
  if (request.query.cursor)       where.id           = { gt: parseInt(request.query.cursor, 10) }
  const items = await this.prisma.auditLog.findMany({
    where, take: limit + 1, orderBy: { createdAt: 'desc' },
  })
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return sendOk(reply, {
    items: page.map((l) => ({
      id: l.id, actorUserId: l.actorUserId, action: l.action,
      resourceType: l.resourceType, resourceId: l.resourceId,
      createdAt: l.createdAt.toISOString(),
    })),
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
