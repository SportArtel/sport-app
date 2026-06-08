'use client'

import { Suspense } from 'react'
import { RequireAuth } from '@/components/auth/RouteGuards'
import OnboardingPage from '@/views/OnboardingPage'

export default function Page() {
  return (
    <Suspense fallback={null}>
      <RequireAuth>
        <OnboardingPage />
      </RequireAuth>
    </Suspense>
  )
}
