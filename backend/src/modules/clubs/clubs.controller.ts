import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import { chooseClub, clubForWeek, nextWeekKey } from '../../services/club.service.js'
import { weekKey, weekLabel } from '../../services/week.service.js'

type ClubLink = { label: string; url: string }

/** Ссылки хранятся как JSON — приводим к безопасному виду, что бы там ни лежало. */
function parseLinks(value: unknown): ClubLink[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((l): l is ClubLink =>
      !!l && typeof l === 'object' &&
      typeof (l as ClubLink).label === 'string' && typeof (l as ClubLink).url === 'string')
    .slice(0, 10)
}

// GET /api/v1/clubs
export async function listClubs(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const payload = request.user as { sub: number } | undefined
  const thisWeek = weekKey(new Date())
  const nextWeek = nextWeekKey()

  const clubs = await this.prisma.club.findMany({
    where:   { deletedAt: null },
    orderBy: { name: 'asc' },
  })

  // Считаем участников по действующему на этой неделе решению, а не по всем записям:
  // иначе в счёт попали бы те, кто уже вышел.
  const memberships = await this.prisma.clubMembership.findMany({
    where:   { fromWeek: { lte: thisWeek } },
    orderBy: { fromWeek: 'desc' },
    select:  { userId: true, clubId: true },
  })
  const current = new Map<number, number | null>()
  for (const m of memberships) {
    if (!current.has(m.userId)) current.set(m.userId, m.clubId)
  }
  const counts = new Map<number, number>()
  for (const clubId of current.values()) {
    if (clubId !== null) counts.set(clubId, (counts.get(clubId) ?? 0) + 1)
  }

  const mine = payload ? await clubForWeek(this.prisma, payload.sub, thisWeek) : null
  const pending = payload
    ? await this.prisma.clubMembership.findUnique({
        where: { userId_fromWeek: { userId: payload.sub, fromWeek: nextWeek } },
      })
    : null

  return sendOk(reply, {
    items: clubs.map((c) => ({
      id:          c.id,
      name:        c.name,
      description: c.description,
      city:        c.city,
      logoUrl:     c.logoUrl,
      isOpen:      c.isOpen,
      links:       parseLinks(c.linksJson),
      members:     counts.get(c.id) ?? 0,
    })),
    my: {
      /** Клуб, за который вы выступаете на этой неделе. */
      currentClubId: mine?.id ?? null,
      currentClubName: mine?.name ?? null,
      /** Решение, которое вступит в силу со следующей недели, если оно есть. */
      pendingClubId: pending ? pending.clubId : null,
      hasPending:    pending !== null,
      nextWeek,
      nextWeekLabel: weekLabel(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
    },
  })
}

// PUT /api/v1/me/club  { clubId: number | null }
export async function chooseMyClub(this: FastifyInstance, request: FastifyRequest<{ Body: { clubId?: number | null } }>, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const clubId = request.body?.clubId ?? null

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  if (clubId !== null) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
    if (!club) return Errors.CLUB_NOT_FOUND(reply)
    if (!club.isOpen) return Errors.CLUB_CLOSED(reply)
  }

  // Выбор всегда вступает в силу со следующей недели: текущий состав заморожен, иначе
  // можно было бы перебежать к лидеру, увидев, кто выигрывает.
  const result = await chooseClub(this.prisma, payload.sub, clubId)
  return sendOk(reply, {
    ...result,
    fromWeekLabel: weekLabel(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
  })
}
