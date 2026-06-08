'use client'

import { Suspense } from 'react'
import AuthCallbackPage from '@/views/AuthCallbackPage'

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AuthCallbackPage />
    </Suspense>
  )
}
