// ─── Auth ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: number
  role: string
  status: string
  displayName: string | null
  avatarUrl: string | null
}

export interface AuthTokenResponse {
  accessToken: string
  expiresInSec: number
  user: AuthUser
}

// ─── Users ───────────────────────────────────────────────────────────────────

export interface UserProfile {
  id: number
  role: string
  status: string
  displayName: string | null
  avatarUrl: string | null
  city: string | null
  age: number | null
  rating: number
  createdAt: string
}

export interface PublicUserProfile {
  id: number
  displayName: string | null
  avatarUrl: string | null
  rating: number | null
  achievementsSummary?: {
    gold: number
    silver: number
    bronze: number
    teamCup: number
  }
}

// ─── Exercises ───────────────────────────────────────────────────────────────

export interface Exercise {
  id: number
  name: string
  description: string | null
  rules: string | null
  isActive: boolean
}

// ─── Tournaments ─────────────────────────────────────────────────────────────

export type TournamentStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'active'
  | 'finished'

export interface TournamentTeam {
  id: number
  name: string
  ordinal: number
  membersCount?: number
}

export interface TournamentListItem {
  id: number
  title: string
  description: string | null
  status: TournamentStatus
  exerciseId: number
  scoringMethod: string
  startAt: string
  endAt: string
  submissionOpenAt: string | null
  submissionCloseAt: string | null
}

export interface TournamentDetail extends TournamentListItem {
  exercise: { id: number; name: string }
  teams: TournamentTeam[]
  score?: {
    teamA: { sum: number; avg: number }
    teamB: { sum: number; avg: number }
  }
  winnerTeamId?: number | null
  finishedAt?: string | null
}

export interface PaginatedResponse<T> {
  items: T[]
  page: { limit: number; nextCursor: string | null }
}

// ─── Participations ──────────────────────────────────────────────────────────

export interface Participation {
  id: number
  tournamentId: number
  userId: number
  teamId: number
  joinedAt: string
  leftAt: string | null
}

// ─── Results ─────────────────────────────────────────────────────────────────

export interface Result {
  id: number
  tournamentId: number
  userId: number
  teamId: number
  repetitions: number
  finalRepetitions: number
  isVideoEdited: boolean
  videoUrl: string | null
  videoProvider: string | null
  videoExternalId: string | null
  submittedAt: string
}

// ─── Leaderboard ─────────────────────────────────────────────────────────────

export interface LeaderboardEntry {
  user: { id: number; displayName: string | null; avatarUrl: string | null }
  teamId: number
  repetitions: number
  finalRepetitions: number
  resultId: number
}

// ─── Votes ───────────────────────────────────────────────────────────────────

export interface VoteResponse {
  resultId: number
  myVote: { type: 'LIKE' | 'DISLIKE'; reasonCode?: string } | null
  counts: { likes: number; dislikes: number }
}

// ─── Achievements ────────────────────────────────────────────────────────────

export interface Achievement {
  id: number
  type: 'GOLD' | 'SILVER' | 'BRONZE' | 'TEAM_CUP'
  tournamentId: number
  awardedAt: string
}
