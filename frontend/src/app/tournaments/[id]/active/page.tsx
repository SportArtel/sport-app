'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TournamentActivePage from '@/views/TournamentActivePage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TournamentActivePage />
    </RequireOnboarded>
  )
}
