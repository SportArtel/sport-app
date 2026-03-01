import type { TournamentStatus } from '@prisma/client'

type TeamWithCount = { id: number; name: string; ordinal: number; _count: { participations: number } }
type TournamentWithRelations = {
  id: number; title: string; description: string | null; status: TournamentStatus
  exercise: { id: number; name: string }
  teams: TeamWithCount[]
  scoringMethod: string; startAt: Date; endAt: Date
  submissionOpenAt: Date; submissionCloseAt: Date
  winnerTeamId?: number | null; finishedAt?: Date | null
}

export function toTournamentSummary(t: TournamentWithRelations) {
  return {
    id:            t.id,
    title:         t.title,
    description:   t.description,
    status:        t.status,
    exerciseId:    t.exercise.id,
    scoringMethod: t.scoringMethod,
    startAt:       t.startAt.toISOString(),
    endAt:         t.endAt.toISOString(),
  }
}

export function toTournamentDetail(t: TournamentWithRelations) {
  return {
    id:                t.id,
    title:             t.title,
    description:       t.description,
    status:            t.status,
    exercise:          { id: t.exercise.id, name: t.exercise.name },
    scoringMethod:     t.scoringMethod,
    startAt:           t.startAt.toISOString(),
    endAt:             t.endAt.toISOString(),
    submissionOpenAt:  t.submissionOpenAt.toISOString(),
    submissionCloseAt: t.submissionCloseAt.toISOString(),
    teams: t.teams.map((tm) => ({
      id:           tm.id,
      name:         tm.name,
      ordinal:      tm.ordinal,
      membersCount: tm._count.participations,
    })),
    winnerTeamId: t.winnerTeamId ?? null,
    finishedAt:   t.finishedAt?.toISOString() ?? null,
  }
}

export function buildPage<T>(items: T[], toDto: (item: T) => unknown, getId: (item: T) => number, limit: number) {
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return {
    items:       page.map(toDto),
    page: {
      limit,
      nextCursor: hasMore ? String(getId(page[page.length - 1])) : null,
    },
  }
}

const TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  draft:               ['registration_open'],
  registration_open:   ['registration_closed', 'active'],
  registration_closed: ['active'],
  active:              ['finished'],
  finished:            [],
}

export function canTransition(from: TournamentStatus, to: TournamentStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false
}
