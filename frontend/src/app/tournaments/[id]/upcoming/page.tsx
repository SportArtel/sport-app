'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TournamentUpcomingPage from '@/views/TournamentUpcomingPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TournamentUpcomingPage />
    </RequireOnboarded>
  )
}
