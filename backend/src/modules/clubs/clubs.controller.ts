import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { writeAudit } from '../../common/audit.js'
import { chooseClub, clubRosterForWeek, nextWeekKey, rostersForWeek } from '../../services/club.service.js'
import type { RosterEntry } from '../../services/club.service.js'
import { dayLabel, weekEndsAt, weekKey, weekLabel, weekRange } from '../../services/week.service.js'
import { getWeeklyStandings } from '../../services/weeklyStandings.service.js'
import { mean, round2 } from '../../services/scoring.service.js'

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

type WeekResult = { exerciseId: number; best: number; sets: number; gain: number | null }

type PartSide = {
  partId: number
  /** Сколько человек из части делали упражнение на этой неделе. */
  trained: number
  /** Сумма их лучших подходов — счёт «Абсолюта». */
  sum: number
  /** Сколько из них идёт в «Прогресс»: у остальных первая неделя, сравнивать не с чем. */
  counted: number
  /** Средний прирост к своему уровню — счёт «Прогресса». */
  avgGain: number | null
}

/**
 * Победитель встречи частей в одном упражнении — только при явном перевесе и только когда
 * в каждой части есть кого сравнивать: «победа» части, у которой соперник просто не выходил,
 * ничего не говорит. Ничья остаётся ничьёй: назначать победителя из двух равных значит
 * обесценить победу.
 */
function winnerOf(sides: PartSide[], present: (s: PartSide) => boolean, value: (s: PartSide) => number) {
  if (sides.length < 2 || !sides.every(present)) return null
  const top = [...sides].sort((a, b) => value(b) - value(a))
  return value(top[0]) !== value(top[1]) ? top[0].partId : null
}

/** Счёт частей за неделю: встреча в каждом упражнении и итог в обоих зачётах — см. `getClubWeek`. */
function scoreParts(
  parts: { id: number }[],
  members: { partId: number | null; results: WeekResult[] }[],
  nextPartIds: (number | null)[],
  exerciseIds: number[],
) {
  const byExercise = exerciseIds
    .map((exerciseId) => {
      const sides: PartSide[] = parts.map((p) => {
        const rows = members
          .filter((m) => m.partId === p.id)
          .flatMap((m) => m.results.filter((x) => x.exerciseId === exerciseId))
        const gains = rows.flatMap((x) => (x.gain === null ? [] : [x.gain]))
        return {
          partId:  p.id,
          trained: rows.length,
          sum:     rows.reduce((a, x) => a + x.best, 0),
          counted: gains.length,
          avgGain: gains.length ? round2(mean(gains)) : null,
        }
      })
      return {
        exerciseId,
        parts:          sides,
        absoluteWinner: winnerOf(sides, (s) => s.trained > 0, (s) => s.sum),
        progressWinner: winnerOf(sides, (s) => s.counted > 0, (s) => s.avgGain ?? 0),
      }
    })
    // Упражнение, которого в частях на этой неделе не делал никто, — не встреча.
    .filter((x) => x.parts.some((s) => s.trained > 0))

  const wins = (pick: (x: (typeof byExercise)[number]) => number | null) =>
    parts.map((p) => ({ partId: p.id, wins: byExercise.filter((x) => pick(x) === p.id).length }))

  return {
    /** В каждой части на этой неделе кто-то есть — иначе счёта нет вовсе. */
    comparable:     parts.every((p) => members.some((m) => m.partId === p.id)),
    /** То же на следующую неделю: по нему видно, когда части встретятся впервые. */
    nextComparable: parts.every((p) => nextPartIds.includes(p.id)),
    byExercise,
    absolute: wins((x) => x.absoluteWinner),
    progress: wins((x) => x.progressWinner),
  }
}

/**
 * GET /api/v1/clubs/:clubId/week
 *
 * Неделя клуба: кто в нём, что каждый сделал за неделю и, если клуб поделён, счёт частей.
 *
 * Упражнения — все сразу. Раньше счёт считался по одному упражнению, которое страница брала
 * незаметно для человека, — последнему, выбранному при записи подхода, — и в неделю, когда
 * его не делал никто, клуб выглядел пустым: у всех «не выходил» и счёт 0 : 0, хотя люди
 * занимались другим.
 *
 * Счёта частей два — те же, что у личного зачёта:
 *
 * - «Абсолют» — сумма лучших подходов участников части: кто сильнее;
 * - «Прогресс» — средний прирост к своему уровню: кто больше прибавил. Здесь у новичка те же
 *   шансы, что у самого сильного, — по одной сумме сильнейший выигрывал бы каждую неделю.
 *
 * Каждое упражнение — отдельная встреча: подтягивания с минутами зарядки не складываются.
 * Итог недели в каждом зачёте — сколько упражнений выиграла часть.
 *
 * Уровень и прирост берутся из недельного зачёта, а не считаются здесь заново: прирост
 * человека в клубе обязан совпадать с тем, что стоит против его имени в таблице «Прогресс».
 */
export async function getClubWeek(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { clubId: string } }>,
  reply: FastifyReply,
) {
  const clubId = parseInt(request.params.clubId, 10)
  if (isNaN(clubId)) return Errors.CLUB_NOT_FOUND(reply)

  const club = await this.prisma.club.findFirst({ where: { id: clubId, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  const now = new Date()

  // Состав нужен на обе недели: решение о клубе и части вступает в силу со следующей, и уже
  // принятое должно быть видно сразу — иначе человек, только что выбравший часть, не поймёт,
  // записался ли его выбор вообще.
  const [rostersNow, rostersNext, parts, exercises] = await Promise.all([
    rostersForWeek(this.prisma, weekKey(now)),
    rostersForWeek(this.prisma, nextWeekKey(now)),
    this.prisma.subclub.findMany({
      where:   { clubId, deletedAt: null },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true },
    }),
    this.prisma.exercise.findMany({
      where:   { isActive: true, deletedAt: null },
      orderBy: { id: 'asc' },
      select:  { id: true, name: true, measurement: true },
    }),
  ])
  const roster = rostersNow.get(clubId) ?? []
  const nextRoster = rostersNext.get(clubId) ?? []
  const userIds = [...new Set([...roster, ...nextRoster].map((r) => r.userId))]

  const [users, standings, lastSets] = await Promise.all([
    this.prisma.user.findMany({
      where:  { id: { in: userIds }, deletedAt: null },
      select: { id: true, fullName: true, avatarUrl: true },
    }),
    Promise.all(userIds.length > 0 ? exercises.map((e) => getWeeklyStandings(this.prisma, e.id, now)) : []),
    this.prisma.workoutSet.groupBy({
      by:    ['userId'],
      where: { userId: { in: userIds }, deletedAt: null },
      _max:  { performedOn: true },
    }),
  ])
  const byId = new Map(users.map((u) => [u.id, u]))
  const inRoster = new Set(roster.map((r) => r.userId))
  const nextByUser = new Map(nextRoster.map((r) => [r.userId, r]))
  const lastByUser = new Map(lastSets.map((s) => [s.userId, s._max.performedOn]))

  // Результаты недели по каждому упражнению. В «Прогресс» человек идёт, только если ему есть
  // с чем сравнивать: в первую неделю прирост нулевой по построению, и в среднем части он
  // стал бы штрафом за новичка — то же правило, что у команд и клубов.
  const results = new Map<number, WeekResult[]>()
  standings.forEach((s, i) => {
    if (!s) return
    for (const e of s.absolute) {
      if (!inRoster.has(e.userId)) continue
      results.set(e.userId, [...(results.get(e.userId) ?? []), {
        exerciseId: exercises[i].id,
        best:       e.best,
        sets:       e.sets,
        gain:       e.weeksCounted > 0 ? e.gain : null,
      }])
    }
  })

  const members = roster
    .filter((r) => byId.has(r.userId))
    .map((r) => {
      const own = results.get(r.userId) ?? []
      const next = nextByUser.get(r.userId)
      const last = lastByUser.get(r.userId)
      return {
        userId:      r.userId,
        displayName: byId.get(r.userId)!.fullName,
        avatarUrl:   byId.get(r.userId)!.avatarUrl,
        partId:      r.subclub?.id ?? null,
        /** Со следующей недели не в клубе: вышел или перешёл в другой. */
        leaving:     !next,
        /** Часть со следующей недели, если человек остаётся. */
        nextPartId:  next?.subclub?.id ?? null,
        results:     own,
        sets:        own.reduce((a, x) => a + x.sets, 0),
        /**
         * Когда человек занимался в последний раз — для тех, у кого неделя пустая.
         *
         * Пустая неделя названа датой, а не «не выходил»: так читалось «не выходил из клуба»,
         * а дата к тому же говорит, давно ли человек пропал.
         */
        lastSetLabel: last ? dayLabel(last, now) : null,
      }
    })
    // Кто занимался — выше: состав читают, чтобы увидеть живых.
    .sort((a, b) => b.sets - a.sets || a.displayName.localeCompare(b.displayName, 'ru'))

  // Новички: со следующей недели в клубе, на этой — ещё нет.
  const joining = nextRoster
    .filter((r) => !inRoster.has(r.userId) && byId.has(r.userId))
    .map((r) => ({
      userId:      r.userId,
      displayName: byId.get(r.userId)!.fullName,
      avatarUrl:   byId.get(r.userId)!.avatarUrl,
      partId:      r.subclub?.id ?? null,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ru'))

  const score = parts.length >= 2
    ? scoreParts(parts, members, nextRoster.map((r) => r.subclub?.id ?? null), exercises.map((e) => e.id))
    : null

  return sendOk(reply, {
    club:     { id: club.id, name: club.name },
    week:     { key: weekKey(now), label: weekLabel(now), endsAt: weekEndsAt(now).toISOString() },
    nextWeek: { key: nextWeekKey(now), start: nextWeekStart(now) },
    parts,
    exercises,
    members,
    joining,
    activity: {
      members: members.length,
      trained: members.filter((m) => m.sets > 0).length,
      sets:    members.reduce((a, m) => a + m.sets, 0),
    },
    /** null — клуб не поделён на части. */
    score,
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
