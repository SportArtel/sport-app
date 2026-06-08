'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TournamentParticipationPage from '@/views/TournamentParticipationPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TournamentParticipationPage />
    </RequireOnboarded>
  )
}
