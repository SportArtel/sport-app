'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import ProfilePage from '@/views/ProfilePage'

export default function Page() {
  return (
    <RequireOnboarded>
      <ProfilePage />
    </RequireOnboarded>
  )
}
