import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { writeAudit } from '../../common/audit.js'
import { chooseClub, clubRosterForWeek, nextWeekKey, rostersForWeek } from '../../services/club.service.js'
import type { RosterEntry } from '../../services/club.service.js'
import { dayLabel, weekFromKey, weekKey, weekRange } from '../../services/week.service.js'
import { getClubWeek } from '../../services/clubWeek.service.js'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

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

/** Понедельник следующей недели подписью «5 октября»: с него вступает в силу любой выбор. */
function nextWeekStart(now: Date): string {
  return dayLabel(weekRange(new Date(now.getTime() + WEEK_MS)).from, now)
}

/** Клуб и часть участника по составам недели; null — без клуба. */
function decisionOf(rosters: Map<number, RosterEntry[]>, userId: number) {
  for (const [clubId, roster] of rosters) {
    const entry = roster.find((r) => r.userId === userId)
    if (entry) return { clubId, subclubId: entry.subclub?.id ?? null }
  }
  return null
}

// GET /api/v1/clubs
export async function listClubs(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const payload = request.user as { sub: number }
  const now = new Date()
  const nextWeek = nextWeekKey(now)

  const [clubs, allSubclubs, rostersNow, rostersNext] = await Promise.all([
    this.prisma.club.findMany({
      where:   { deletedAt: null },
      orderBy: { name: 'asc' },
    }),
    // Части всех клубов одним запросом: без них на экране нельзя ни выбрать половину состава,
    // ни понять, что клуб вообще поделён.
    this.prisma.subclub.findMany({
      where:   { deletedAt: null },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true, clubId: true },
    }),
    // Численности — по действующим решениям, а не по всем записям: иначе в счёт попали бы те,
    // кто уже вышел. Следующая неделя нужна тому, кто выбирает, куда вступить: выступать он
    // начнёт именно с неё, и численность частей ему важна на неё, а не на текущую.
    rostersForWeek(this.prisma, weekKey(now)),
    rostersForWeek(this.prisma, nextWeek),
  ])

  const current = decisionOf(rostersNow, payload.sub)
  const next = decisionOf(rostersNext, payload.sub)

  return sendOk(reply, {
    items: clubs.map((c) => {
      const thisWeekRoster = rostersNow.get(c.id) ?? []
      const nextWeekRoster = rostersNext.get(c.id) ?? []
      return {
        id:          c.id,
        name:        c.name,
        description: c.description,
        city:        c.city,
        logoUrl:     c.logoUrl,
        isOpen:      c.isOpen,
        links:       parseLinks(c.linksJson),
        members:     thisWeekRoster.length,
        nextMembers: nextWeekRoster.length,
        subclubs:    allSubclubs.filter((s) => s.clubId === c.id).map((s) => ({
          id:          s.id,
          name:        s.name,
          members:     thisWeekRoster.filter((r) => r.subclub?.id === s.id).length,
          nextMembers: nextWeekRoster.filter((r) => r.subclub?.id === s.id).length,
        })),
      }
    }),
    my: {
      /** Клуб и часть, за которые вы выступаете на этой неделе. */
      currentClubId:    current?.clubId ?? null,
      currentSubclubId: current?.subclubId ?? null,
      /** Клуб и часть со следующей недели — с учётом решения, если оно принято. */
      nextClubId:       next?.clubId ?? null,
      nextSubclubId:    next?.subclubId ?? null,
      /**
       * Со следующей недели что-то меняется — значит, решение ещё можно отменить.
       *
       * Считается сравнением недель, а не наличием записи на следующую: раньше по одной записи
       * экран решал, что меняется клуб, и человеку, сменившему только часть, писал «перейдёте
       * в другой клуб».
       */
      changing: (current?.clubId ?? null) !== (next?.clubId ?? null)
        || (current?.subclubId ?? null) !== (next?.subclubId ?? null),
      nextWeek,
      nextWeekStart: nextWeekStart(now),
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
    // Закрытый клуб не принимает новых, но своих не выгоняет: остаться в нём, передумав
    // уходить, или сменить в нём часть — не вступление. Свой — и тот, кто уже записан со
    // следующей недели: клуб закрыли после того, как его приняли.
    if (!club.isOpen) {
      const now = new Date()
      const rosters = await Promise.all([
        clubRosterForWeek(this.prisma, clubId, weekKey(now)),
        clubRosterForWeek(this.prisma, clubId, nextWeekKey(now)),
      ])
      if (!rosters.flat().some((r) => r.userId === payload.sub)) return Errors.CLUB_CLOSED(reply)
    }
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
  return sendOk(reply, result)
}

/**
 * GET /api/v1/clubs/:clubId/week?week=2026-W40
 *
 * Неделя клуба — см. `getClubWeek`. Без параметра — текущая; с ключом — любая прошедшая:
 * по ней страница показывает итог прошлой недели. Будущей недели нет: состав на неё уже виден
 * в текущей, а результатов у неё быть не может.
 */
export async function showClubWeek(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { clubId: string }; Querystring: { week?: string } }>,
  reply: FastifyReply,
) {
  const clubId = parseInt(request.params.clubId, 10)
  if (isNaN(clubId)) return Errors.CLUB_NOT_FOUND(reply)

  const now = new Date()
  let when = now
  if (request.query.week) {
    const day = weekFromKey(request.query.week)
    if (!day) return Errors.VALIDATION_ERROR(reply, 'Неделя должна быть вида 2026-W32')
    // Ключи недель сравниваются как строки: год впереди, номер дополнен нулём.
    if (request.query.week > weekKey(now)) return Errors.VALIDATION_ERROR(reply, 'Эта неделя ещё не началась')
    when = day
  }

  const week = await getClubWeek(this.prisma, clubId, when, now)
  if (!week) return Errors.CLUB_NOT_FOUND(reply)

  // К текущей неделе — итог прошлой, тем же ответом. В понедельник это главный счёт на
  // странице, а отдельный запрос за ним сдвигал бы страницу, когда итог догрузится сверху.
  // null — встречи не было: одна из частей пуста или в частях никто не занимался.
  let lastWeek = null
  if (!request.query.week && week.score) {
    const prev = await getClubWeek(this.prisma, clubId, weekFromKey(week.prevWeek.key) ?? now, now)
    if (prev?.score?.comparable && prev.score.byExercise.length > 0) {
      lastWeek = { week: prev.week, parts: prev.parts, score: prev.score }
    }
  }
  return sendOk(reply, { ...week, lastWeek })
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
