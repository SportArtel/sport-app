import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated } from '../../common/http/reply.js'
import { chooseClub, nextWeekKey } from '../../services/club.service.js'

/**
 * Заявки на открытие клуба.
 *
 * Заявитель заполняет те же поля, что есть у клуба, поэтому одобрение создаёт клуб из них
 * как есть — администратору не приходится переписывать всё руками. Дальше клуб правится
 * обычной формой в админке, а заявка остаётся неизменной историей решения.
 */

type Body = {
  name?: string
  description?: string | null
  city?: string | null
  links?: { label: string; url: string }[]
}

/** Ссылки чистим так же, как в админке клубов: это тот же пользовательский ввод. */
function sanitizeLinks(links: Body['links']): { label: string; url: string }[] {
  if (!Array.isArray(links)) return []
  return links
    .filter((l) => l && typeof l.label === 'string' && typeof l.url === 'string')
    .map((l) => ({ label: l.label.trim().slice(0, 60), url: l.url.trim().slice(0, 500) }))
    .filter((l) => l.label && /^https?:\/\//i.test(l.url))
    .slice(0, 10)
}

const toDto = (r: {
  id: number; name: string; description: string | null; city: string | null
  linksJson: unknown; status: string; reviewNote: string | null
  createdAt: Date; reviewedAt: Date | null; clubId: number | null
  user?: { fullName: string; avatarUrl: string | null } | null
  userId?: number
}) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  city: r.city,
  links: Array.isArray(r.linksJson) ? r.linksJson : [],
  status: r.status,
  reviewNote: r.reviewNote,
  clubId: r.clubId,
  createdAt: r.createdAt.toISOString(),
  reviewedAt: r.reviewedAt?.toISOString() ?? null,
  ...(r.user ? { user: { id: r.userId, displayName: r.user.fullName, avatarUrl: r.user.avatarUrl } } : {}),
})

// POST /api/v1/club-requests
export async function createClubRequest(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: Body }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const name = request.body?.name?.trim()
  if (!name) return Errors.VALIDATION_ERROR(reply, 'Укажите название клуба')
  if (name.length > 64) return Errors.VALIDATION_ERROR(reply, 'Название длиннее 64 символов')

  const taken = await this.prisma.club.findFirst({ where: { name, deletedAt: null } })
  if (taken) return Errors.CLUB_NAME_TAKEN(reply)

  // Одна заявка на рассмотрении: иначе человек шлёт пять штук и админ разбирает дубли.
  const pending = await this.prisma.clubRequest.findFirst({
    where: { userId: payload.sub, status: 'pending' },
  })
  if (pending) return Errors.CLUB_REQUEST_EXISTS(reply)

  const created = await this.prisma.clubRequest.create({
    data: {
      userId:      payload.sub,
      name,
      description: request.body?.description?.trim() || null,
      city:        request.body?.city?.trim() || null,
      linksJson:   sanitizeLinks(request.body?.links),
    },
  })
  return sendCreated(reply, toDto(created))
}

// GET /api/v1/club-requests/my
export async function listMyClubRequests(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const rows = await this.prisma.clubRequest.findMany({
    where:   { userId: payload.sub },
    orderBy: { createdAt: 'desc' },
    take:    10,
  })
  return sendOk(reply, { items: rows.map(toDto) })
}

// GET /api/v1/admin/club-requests?status=
export async function adminListClubRequests(
  this: FastifyInstance,
  request: FastifyRequest<{ Querystring: { status?: string } }>,
  reply: FastifyReply,
) {
  const status = request.query.status
  const rows = await this.prisma.clubRequest.findMany({
    where:   status === 'pending' || status === 'approved' || status === 'rejected' ? { status } : {},
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take:    100,
    include: { user: { select: { fullName: true, avatarUrl: true } } },
  })
  return sendOk(reply, { items: rows.map(toDto) })
}

// POST /api/v1/admin/club-requests/:id/approve  { note? }
export async function approveClubRequest(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { id: string }; Body: { note?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.id, 10)
  if (isNaN(id)) return Errors.CLUB_REQUEST_NOT_FOUND(reply)

  const req = await this.prisma.clubRequest.findUnique({ where: { id } })
  if (!req) return Errors.CLUB_REQUEST_NOT_FOUND(reply)
  if (req.status !== 'pending') return Errors.VALIDATION_ERROR(reply, 'Заявка уже рассмотрена')

  // Название могли занять, пока заявка ждала: проверяем ещё раз перед созданием.
  const taken = await this.prisma.club.findFirst({ where: { name: req.name, deletedAt: null } })
  if (taken) return Errors.CLUB_NAME_TAKEN(reply)

  const club = await this.prisma.$transaction(async (tx) => {
    const created = await tx.club.create({
      data: {
        name:        req.name,
        description: req.description,
        city:        req.city,
        linksJson:   req.linksJson ?? [],
        isOpen:      true,
        createdBy:   req.userId,
      },
    })
    await tx.clubRequest.update({
      where: { id },
      data: {
        status: 'approved', clubId: created.id,
        reviewedBy: payload.sub, reviewedAt: new Date(),
        reviewNote: request.body?.note?.slice(0, 1000) || null,
      },
    })
    return created
  })

  // Заявителя сразу записываем в его клуб — со следующей недели, как и любую смену клуба:
  // составы текущей недели заморожены, иначе можно было бы перебежать к выигрывающим.
  await chooseClub(this.prisma, req.userId, club.id).catch(() => {})

  return sendOk(reply, { id: req.id, clubId: club.id, name: club.name, fromWeek: nextWeekKey() })
}

// POST /api/v1/admin/club-requests/:id/reject  { note }
export async function rejectClubRequest(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { id: string }; Body: { note?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const id = parseInt(request.params.id, 10)
  if (isNaN(id)) return Errors.CLUB_REQUEST_NOT_FOUND(reply)

  const req = await this.prisma.clubRequest.findUnique({ where: { id } })
  if (!req) return Errors.CLUB_REQUEST_NOT_FOUND(reply)
  if (req.status !== 'pending') return Errors.VALIDATION_ERROR(reply, 'Заявка уже рассмотрена')

  const note = request.body?.note?.trim()
  if (!note) return Errors.VALIDATION_ERROR(reply, 'Укажите причину отказа')

  const updated = await this.prisma.clubRequest.update({
    where: { id },
    data:  { status: 'rejected', reviewedBy: payload.sub, reviewedAt: new Date(), reviewNote: note.slice(0, 1000) },
  })
  return sendOk(reply, toDto(updated))
}
