export type Team = 'A' | 'B'

export type TournamentStatus = 'upcoming' | 'active' | 'finished'

export interface User {
  id: string
  name: string
  avatarUrl: string
  city?: string
  age?: number
}

export interface Tournament {
  id: string
  title: string
  description: string
  status: TournamentStatus
  startsAt: string
  endsAt?: string
  exercise: Exercise
  teamAScore: number
  teamBScore: number
  teamAParticipants: number
  teamBParticipants: number
  userTeam?: Team
}

export interface Exercise {
  id: string
  name: string
  description: string
  unit: string
}

export interface Participant {
  id: string
  user: User
  team: Team
  score: number
  rank: number
  hasSubmitted: boolean
}

export interface Result {
  id: string
  user: User
  team: Team
  score: number
  videoUrl?: string
  videoChanged: boolean
  likesCount: number
  dislikesCount: number
}

export interface LeaderboardEntry {
  rank: number
  user: User
  goldMedals: number
  silverMedals: number
  bronzeMedals: number
  trophies: number
  totalScore: number
}
