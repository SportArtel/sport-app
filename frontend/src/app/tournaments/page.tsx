'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TournamentsPage from '@/views/TournamentsPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TournamentsPage />
    </RequireOnboarded>
  )
}
