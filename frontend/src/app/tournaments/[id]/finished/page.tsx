'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TournamentFinishedPage from '@/views/TournamentFinishedPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TournamentFinishedPage />
    </RequireOnboarded>
  )
}
