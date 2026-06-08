'use client'

import { RequireOnboarded } from '@/components/auth/RouteGuards'
import ProofViewPage from '@/views/ProofViewPage'

export default function Page() {
  return (
    <RequireOnboarded>
      <ProofViewPage />
    </RequireOnboarded>
  )
}
