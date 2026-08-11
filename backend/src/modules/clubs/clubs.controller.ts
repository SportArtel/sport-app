import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { writeAudit } from '../../common/audit.js'
import { chooseClub, clubForWeek, clubRosterForWeek, nextWeekKey } from '../../services/club.service.js'
import { weekKey, weekLabel, weekRange } from '../../services/week.service.js'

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

  // Части всех клубов одним запросом: без них на экране нельзя ни выбрать половину состава,
  // ни понять, что клуб вообще поделён.
  const allSubclubs = await this.prisma.subclub.findMany({
    where:   { deletedAt: null },
    orderBy: { id: 'asc' },
    select:  { id: true, name: true, clubId: true },
  })
  const subclubsByClub = new Map<number, { id: number; name: string }[]>()
  for (const s of allSubclubs) {
    subclubsByClub.set(s.clubId, [...(subclubsByClub.get(s.clubId) ?? []), { id: s.id, name: s.name }])
  }

  const mine = payload ? await clubForWeek(this.prisma, payload.sub, thisWeek) : null
  // Действующая запись целиком, а не только клуб: из неё видно и часть, за которую человек
  // выступает сейчас.
  const currentMembership = payload
    ? await this.prisma.clubMembership.findFirst({
        where:   { userId: payload.sub, fromWeek: { lte: thisWeek } },
        orderBy: { fromWeek: 'desc' },
      })
    : null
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
      subclubs:    subclubsByClub.get(c.id) ?? [],
    })),
    my: {
      /** Клуб, за который вы выступаете на этой неделе. */
      currentClubId: mine?.id ?? null,
      currentClubName: mine?.name ?? null,
      /** Часть клуба, за которую вы выступаете на этой неделе. */
      currentSubclubId: mine ? currentMembership?.subclubId ?? null : null,
      /** Решение, которое вступит в силу со следующей недели, если оно есть. */
      pendingClubId: pending ? pending.clubId : null,
      pendingSubclubId: pending ? pending.subclubId : null,
      hasPending:    pending !== null,
      nextWeek,
      nextWeekLabel: weekLabel(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
    },
  })
}

// PUT /api/v1/me/club  { clubId: number | null, subclubId?: number | null }
export async function chooseMyClub(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: { clubId?: number | null; subclubId?: number | null } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const clubId = request.body?.clubId ?? null
  const subclubId = request.body?.subclubId ?? null

  const user = await this.prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user || user.bannedAt || user.deletedAt) return Errors.USER_BANNED(reply)

  if (clubId !== null) {
    const club = await this.prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
    if (!club) return Errors.CLUB_NOT_FOUND(reply)
    if (!club.isOpen) return Errors.CLUB_CLOSED(reply)
  }

  // Часть должна принадлежать выбранному клубу: иначе человек оказался бы в половине
  // чужого состава, и внутренний зачёт стало бы невозможно объяснить.
  //
  // При выходе из клуба часть не проверяем: она в любом случае отбрасывается, а отказ
  // означал бы, что человек не может уйти, пока не сотрёт со страницы прежний выбор.
  if (clubId !== null && subclubId !== null) {
    const subclub = await this.prisma.subclub.findFirst({
      where: { id: subclubId, clubId, deletedAt: null },
    })
    if (!subclub) return Errors.VALIDATION_ERROR(reply, 'Такой части в этом клубе нет')
  }

  // Выбор всегда вступает в силу со следующей недели: текущий состав заморожен, иначе
  // можно было бы перебежать к лидеру, увидев, кто выигрывает.
  const result = await chooseClub(this.prisma, payload.sub, clubId, new Date(), subclubId)
  return sendOk(reply, {
    ...result,
    fromWeekLabel: weekLabel(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
  })
}

/**
 * GET /api/v1/clubs/:clubId/members?exerciseId=
 *
 * Состав клуба и, если названо упражнение, счёт между его частями за текущую неделю.
 *
 * Счёт считается по упражнению, а не «вообще»: подтягивания и минуты зарядки несравнимы,
 * и сумма из них — число, которое ничего не значит. Всё остальное в проекте устроено так же.
 *
 * В зачёт части идёт лучший подход каждого участника за неделю — то же правило, по которому
 * человек попадает в недельную таблицу. Ничья остаётся ничьёй: назначать победителя из двух
 * равных значит обесценить победу.
 */
export async function listClubMembers(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { clubId: string }; Querystring: { exerciseId?: string } }>,
  reply: FastifyReply,
) {
  const clubId = parseInt(request.params.clubId, 10)
  if (isNaN(clubId)) return Errors.CLUB_NOT_FOUND(reply)

  const club = await this.prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  const now = new Date()
  const week = weekKey(now)
  const { from, to } = weekRange(now)

  // Состав считаем на обе недели сразу.
  //
  // Решение о клубе и части вступает в силу со следующей недели, поэтому сразу после
  // деления клуба текущая неделя показывает пустоту: в частях ещё никого. Отдать только её
  // значит показать сломанную функцию на неделю вперёд — и человек, только что выбравший
  // часть, не увидит, что его выбор вообще записался.
  const nextWeek = nextWeekKey(now)
  const [roster, nextRoster] = await Promise.all([
    clubRosterForWeek(this.prisma, clubId, week),
    clubRosterForWeek(this.prisma, clubId, nextWeek),
  ])
  const userIds = [...new Set([...roster.map((r) => r.userId), ...nextRoster.map((r) => r.userId)])]

  const [users, subclubs] = await Promise.all([
    this.prisma.user.findMany({
      where:  { id: { in: userIds }, deletedAt: null },
      select: { id: true, fullName: true, avatarUrl: true },
    }),
    this.prisma.subclub.findMany({
      where:   { clubId, deletedAt: null },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true },
    }),
  ])
  const byId = new Map(users.map((u) => [u.id, u]))
  const nextByUser = new Map(nextRoster.map((r) => [r.userId, r]))

  // Активность за неделю: сколько подходов и какой лучший. Без упражнения не считаем —
  // складывать разные упражнения в одно число нельзя.
  const exerciseId = parseInt(request.query.exerciseId ?? '', 10)
  const best = new Map<number, number>()
  const setsCount = new Map<number, number>()
  if (!isNaN(exerciseId) && userIds.length > 0) {
    const sets = await this.prisma.workoutSet.findMany({
      where:  { userId: { in: userIds }, exerciseId, deletedAt: null, performedOn: { gte: from, lte: to } },
      select: { userId: true, repetitions: true },
    })
    for (const s of sets) {
      best.set(s.userId, Math.max(best.get(s.userId) ?? 0, s.repetitions))
      setsCount.set(s.userId, (setsCount.get(s.userId) ?? 0) + 1)
    }
  }

  const members = roster
    .filter((r) => byId.has(r.userId))
    .map((r) => {
      const next = nextByUser.get(r.userId)
      return {
        userId:      r.userId,
        displayName: byId.get(r.userId)!.fullName,
        avatarUrl:   byId.get(r.userId)!.avatarUrl,
        subclub:     r.subclub,
        sinceWeek:   r.sinceWeek,
        weekBest:    best.get(r.userId) ?? null,
        weekSets:    setsCount.get(r.userId) ?? 0,
        /** Что изменится со следующей недели: уходит из клуба или меняет часть. */
        leavingNextWeek:  !next,
        movingToSubclub:  next && (next.subclub?.id ?? null) !== (r.subclub?.id ?? null)
          ? next.subclub
          : undefined,
      }
    })
    // Кто занимался на этой неделе — выше: состав читают, чтобы увидеть живых.
    .sort((a, b) => (b.weekBest ?? -1) - (a.weekBest ?? -1) || a.displayName.localeCompare(b.displayName))

  // Состав следующей недели — то, что уже решено, но ещё не действует.
  const nextMembers = nextRoster
    .filter((r) => byId.has(r.userId))
    .map((r) => ({
      userId:      r.userId,
      displayName: byId.get(r.userId)!.fullName,
      avatarUrl:   byId.get(r.userId)!.avatarUrl,
      subclub:     r.subclub,
      sinceWeek:   r.sinceWeek,
      /** Новичок: на этой неделе его в клубе ещё нет. */
      joining:     !roster.some((c) => c.userId === r.userId),
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))

  const parts = subclubs.map((s) => {
    const mine = members.filter((m) => m.subclub?.id === s.id)
    const trained = mine.filter((m) => m.weekBest !== null)
    return {
      id:      s.id,
      name:    s.name,
      members: mine.length,
      /** Сколько человек из части выходило на этой неделе. */
      trained: trained.length,
      /** Сумма лучших подходов — счёт части за неделю. */
      total:   trained.reduce((a, m) => a + (m.weekBest ?? 0), 0),
    }
  })

  // Лидер — только при явном перевесе и только когда в обеих частях кто-то занимался:
  // «победа» части, у которой соперник просто не выходил, ничего не говорит.
  const contenders = parts.filter((p) => p.trained > 0)
  const top = [...parts].sort((a, b) => b.total - a.total)
  const leaderId = contenders.length >= 2 && top[0].total !== top[1].total ? top[0].id : null

  const nextParts = subclubs.map((s) => ({
    id:      s.id,
    name:    s.name,
    members: nextMembers.filter((m) => m.subclub?.id === s.id).length,
  }))

  return sendOk(reply, {
    club:  { id: club.id, name: club.name, logoUrl: club.logoUrl },
    week:  { key: week, label: weekLabel(now) },
    nextWeek: { key: nextWeek, label: weekLabel(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)) },
    /** null, если упражнение не названо или счёт равный. */
    leaderSubclubId: isNaN(exerciseId) ? null : leaderId,
    subclubs: parts,
    nextSubclubs: nextParts,
    /** Те, кто в клубе, но ни в одной из частей. */
    unassigned: members.filter((m) => !m.subclub).length,
    members,
    nextMembers,
    /**
     * Стоит открыть сразу на следующей неделе.
     *
     * Так бывает ровно в одном случае: клуб только что поделили, в частях этой недели ещё
     * никого, а на следующую люди уже записались. Показать в этот момент текущую неделю
     * значит показать пустой экран человеку, который только что всё выбрал.
     */
    preferNextWeek: parts.every((p) => p.members === 0) && nextParts.some((p) => p.members > 0),
  })
}

// ─── Части клуба: заводит и распускает администратор ─────────────────────────

/** Больше двух частей клуб не делит: смысл деления — соперник, а не рассыпанный состав. */
const MAX_SUBCLUBS = 2

// POST /api/v1/admin/clubs/:clubId/subclubs  { name }
export async function createSubclub(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { clubId: string }; Body: { name?: string } }>,
  reply: FastifyReply,
) {
  const clubId = parseInt(request.params.clubId, 10)
  const name = request.body?.name?.trim().slice(0, 64)
  if (isNaN(clubId)) return Errors.CLUB_NOT_FOUND(reply)
  if (!name) return Errors.VALIDATION_ERROR(reply, 'Нужно название части')

  const club = await this.prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  const existing = await this.prisma.subclub.count({ where: { clubId, deletedAt: null } })
  if (existing >= MAX_SUBCLUBS) {
    return Errors.VALIDATION_ERROR(reply, `В клубе не может быть больше ${MAX_SUBCLUBS} частей`)
  }
  const duplicate = await this.prisma.subclub.findFirst({ where: { clubId, name, deletedAt: null } })
  if (duplicate) return Errors.VALIDATION_ERROR(reply, 'Часть с таким названием уже есть')

  const created = await this.prisma.subclub.create({ data: { clubId, name } })
  await writeAudit(this.prisma, request, {
    action: 'subclub.create', resourceType: 'subclub', resourceId: created.id,
    afterJson: { clubId, name },
  })
  return sendCreated(reply, { id: created.id, name: created.name })
}

// DELETE /api/v1/admin/subclubs/:subclubId
export async function deleteSubclub(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { subclubId: string } }>,
  reply: FastifyReply,
) {
  const id = parseInt(request.params.subclubId, 10)
  if (isNaN(id)) return Errors.VALIDATION_ERROR(reply, 'Часть не найдена')

  const subclub = await this.prisma.subclub.findFirst({ where: { id, deletedAt: null } })
  if (!subclub) return Errors.VALIDATION_ERROR(reply, 'Часть не найдена')

  // Мягко: членства прошлых недель ссылаются на эту часть, и жёсткое удаление стёрло бы
  // историю о том, кто за кого выступал.
  await this.prisma.subclub.update({ where: { id }, data: { deletedAt: new Date() } })
  await writeAudit(this.prisma, request, {
    action: 'subclub.delete', resourceType: 'subclub', resourceId: id,
    beforeJson: { clubId: subclub.clubId, name: subclub.name },
  })
  return sendNoContent(reply)
}
