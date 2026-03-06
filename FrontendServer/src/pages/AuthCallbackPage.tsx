import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { TrophyIcon } from '@/components/ui/Icons'
import { api, setAccessToken } from '@/lib/api'
import type { UserProfile } from '@/types'

export default function AuthCallbackPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current) return
    handled.current = true

    const token = searchParams.get('token')
    if (!token) {
      navigate('/auth', { replace: true })
      return
    }

    setAccessToken(token)

    api.get<UserProfile>('/me')
      .then((res) => {
        const user = res.data
        if (!user.displayName) {
          // New user — pass OAuth name as hint for the onboarding form
          const hint = searchParams.get('hint')
          const dest = hint ? `/onboarding?hint=${encodeURIComponent(hint)}` : '/onboarding'
          navigate(dest, { replace: true })
        } else {
          navigate('/tournaments', { replace: true })
        }
      })
      .catch(() => {
        setAccessToken(null)
        navigate('/auth?error=oauth', { replace: true })
      })
  }, [navigate, searchParams])

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-4">
      <div className="text-center">
        <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary-600 mb-4">
          <TrophyIcon className="h-8 w-8 text-white" />
        </div>
        <p className="text-sm text-neutral-500 mt-4">Выполняется вход...</p>
        <div className="mt-3 flex justify-center">
          <div className="h-5 w-5 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
        </div>
      </div>
    </div>
  )
}
