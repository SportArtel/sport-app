'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
      <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
    </div>
  )
}

function RedirectScreen({ to }: { to: string }) {
  const router = useRouter()

  useEffect(() => {
    router.replace(to)
  }, [router, to])

  return <LoadingScreen />
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) return <LoadingScreen />
  if (!user) return <RedirectScreen to="/auth" />

  return <>{children}</>
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) return <LoadingScreen />
  if (!user) return <RedirectScreen to="/auth" />
  if (user.role !== 'admin' && user.role !== 'superuser') {
    return <RedirectScreen to="/tournaments" />
  }

  return <>{children}</>
}

export function RequireOnboarded({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) return <LoadingScreen />
  if (!user) return <RedirectScreen to="/auth" />
  if (!user.displayName) return <RedirectScreen to="/onboarding" />

  return <>{children}</>
}
