'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import TopParticipantsPage from '@/views/TopParticipantsPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <TopParticipantsPage />
    </RequireOnboarded>
  )
}
