import type { PrismaClient } from '@prisma/client'
import { weekKey } from './week.service.js'

/**
 * Членство в клубе.
 *
 * Клуб общий: вступаешь один раз и выступаешь за него во всех упражнениях сразу — клуб это
 * компания людей, а не секция по упражнению.
 *
 * Решение о клубе привязано к неделе, а не к моменту времени. Действующий клуб на неделю W —
 * это последний выбор с fromWeek <= W. Поэтому смена клуба, сделанная посреди недели,
 * записывается на следующую и не меняет текущий зачёт: иначе можно было бы перебежать
 * к лидеру в воскресенье вечером, увидев, кто выигрывает.
 *
 * Отсутствие записи означает «без клуба» — это нормальное состояние, человек выступает
 * только в общем зачёте.
 */

/** Неделя, с которой вступит в силу выбор, сделанный сейчас, — всегда следующая. */
export function nextWeekKey(now = new Date()): string {
  return weekKey(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000))
}

/** Клуб участника на заданную неделю: последний выбор, сделанный не позже неё. */
export async function clubForWeek(prisma: PrismaClient, userId: number, week: string) {
  const membership = await prisma.clubMembership.findFirst({
    where:   { userId, fromWeek: { lte: week } },
    orderBy: { fromWeek: 'desc' },
    include: { club: true },
  })
  // NULL в записи — явный выход. Клуб мог быть и удалён после вступления.
  if (!membership || !membership.club || membership.club.deletedAt) return null
  return membership.club
}

/** Клубы всех участников на неделю — одним запросом, для таблиц зачёта. */
export async function clubsForWeek(prisma: PrismaClient, userIds: number[], week: string) {
  if (userIds.length === 0) return new Map<number, { id: number; name: string }>()

  const memberships = await prisma.clubMembership.findMany({
    where:   { userId: { in: userIds }, fromWeek: { lte: week } },
    orderBy: { fromWeek: 'desc' },
    include: { club: { select: { id: true, name: true, deletedAt: true } } },
  })

  const byUser = new Map<number, { id: number; name: string }>()
  const decided = new Set<number>()
  for (const m of memberships) {
    // Записи отсортированы по убыванию недели: первая встреченная и есть действующее
    // решение, даже если это выход (club = null).
    if (decided.has(m.userId)) continue
    decided.add(m.userId)
    if (m.club && !m.club.deletedAt) byUser.set(m.userId, { id: m.club.id, name: m.club.name })
  }
  return byUser
}

/**
 * Выбор клуба. Вступает в силу со следующей недели; повторный выбор до её начала
 * переписывает решение.
 *
 * clubId = null означает «выйти из клуба»: записываем это тем же способом, чтобы выход
 * тоже вступал в силу со следующей недели, а не задним числом.
 *
 * Выбор, совпадающий с тем, что действует на этой неделе, — это отмена решения, а не новое
 * решение: запись на следующую неделю удаляется. Так одним правилом работают все «передумал»
 * на экране — остаться в клубе после «Выйти», остаться в своей части, отменить вступление, —
 * и в базе не копятся записи, которые ничего не меняют. Раньше отменить выход было нечем
 * вовсе: случайное «Выйти» стоило недели без клуба.
 */
export async function chooseClub(
  prisma: PrismaClient,
  userId: number,
  clubId: number | null,
  now = new Date(),
  subclubId: number | null = null,
) {
  const fromWeek = nextWeekKey(now)

  // Выход записывается той же строкой с clubId = null: без явной отметки предыдущее
  // членство продолжало бы действовать. Часть клуба уходит вместе с клубом: остаться
  // в половине состава, выйдя из самого клуба, нельзя.
  const part = clubId === null ? null : subclubId

  const current = await prisma.clubMembership.findFirst({
    where:   { userId, fromWeek: { lte: weekKey(now) } },
    orderBy: { fromWeek: 'desc' },
    select:  { clubId: true, subclubId: true },
  })
  if ((current?.clubId ?? null) === clubId && (current?.subclubId ?? null) === part) {
    await prisma.clubMembership.deleteMany({ where: { userId, fromWeek } })
    return { fromWeek, clubId, subclubId: part, cancelled: true }
  }

  await prisma.clubMembership.upsert({
    where:  { userId_fromWeek: { userId, fromWeek } },
    create: { userId, clubId, subclubId: part, fromWeek },
    update: { clubId, subclubId: part },
  })
  return { fromWeek, clubId, subclubId: part, cancelled: false }
}

export type RosterEntry = {
  userId: number
  /** Неделя, с которой действует решение, по которому человек в составе. */
  sinceWeek: string
  subclub: { id: number; name: string } | null
}

/**
 * Действующие составы всех клубов на неделю: кто в каком клубе и в какой его части.
 *
 * Считается тем же правилом, что и всё остальное про клубы, — по последнему решению не
 * позже этой недели. Наивное `WHERE club_id = ?` вернуло бы и тех, кто давно ушёл: запись
 * о выходе не удаляет прошлую, а перекрывает её.
 *
 * Все клубы разом, потому что списку клубов нужны численности каждого — и на эту неделю,
 * и на следующую. Удалённых участников и удалённые клубы не считаем: в составе их не видно,
 * и число рядом с клубом расходилось бы со списком под ним.
 */
export async function rostersForWeek(prisma: PrismaClient, week: string) {
  const memberships = await prisma.clubMembership.findMany({
    where:   { fromWeek: { lte: week }, user: { deletedAt: null } },
    orderBy: { fromWeek: 'desc' },
    select: {
      userId: true, clubId: true, fromWeek: true,
      club:    { select: { deletedAt: true } },
      subclub: { select: { id: true, name: true, deletedAt: true } },
    },
  })

  const rosters = new Map<number, RosterEntry[]>()
  const decided = new Set<number>()
  for (const m of memberships) {
    if (decided.has(m.userId)) continue
    decided.add(m.userId)
    if (m.clubId === null || !m.club || m.club.deletedAt) continue
    rosters.set(m.clubId, [...(rosters.get(m.clubId) ?? []), {
      userId:    m.userId,
      sinceWeek: m.fromWeek,
      // Распущенную часть не показываем: человек остаётся в клубе, но уже вне половин.
      subclub:   m.subclub && !m.subclub.deletedAt ? { id: m.subclub.id, name: m.subclub.name } : null,
    }])
  }
  return rosters
}

/** Действующий состав одного клуба на неделю — см. `rostersForWeek`. */
export async function clubRosterForWeek(prisma: PrismaClient, clubId: number, week: string) {
  return (await rostersForWeek(prisma, week)).get(clubId) ?? []
}
