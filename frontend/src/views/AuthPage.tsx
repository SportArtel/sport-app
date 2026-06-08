import { useState, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { TrophyIcon, TelegramIcon, GoogleIcon } from '@/components/ui/Icons'
import { api, setAccessToken } from '@/lib/api'
import type { UserProfile } from '@/types'

declare global {
  interface Window {
    onTelegramAuth?: (user: Record<string, string>) => void
  }
}

const DEV_USERS = [
  { label: 'Admin',           email: 'admin@sport.local' },
  { label: 'Иван Петров',     email: 'ivan@sport.local' },
  { label: 'Мария Сидорова',  email: 'maria@sport.local' },
  { label: 'Алексей Козлов',  email: 'alexei@sport.local' },
  { label: 'Дмитрий Волков',  email: 'dmitry@sport.local' },
]

export default function AuthPage() {
  const searchParams = useSearchParams() ?? new URLSearchParams()
  const router = useRouter()
  const error = searchParams.get('error')

  const [telegramState, setTelegramState] = useState<{ botUsername: string; state: string } | null>(null)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const [loadingTelegram, setLoadingTelegram] = useState(false)
  const [providerError, setProviderError] = useState<string | null>(null)
  const [devLoading, setDevLoading] = useState<string | null>(null)
  const telegramScriptRef = useRef<HTMLDivElement>(null)

  const handleDevLogin = async (email: string) => {
    setDevLoading(email)
    try {
      const res = await api.post<{ accessToken: string }>('/auth/dev/login', { email })
      setAccessToken(res.data.accessToken)
      const me = await api.get<UserProfile>('/me')
      if (!me.data.displayName) {
        router.replace(`/onboarding?hint=${encodeURIComponent(me.data.displayName ?? '')}`)
      } else {
        router.replace('/tournaments')
      }
    } catch {
      setProviderError('Dev login failed')
    } finally {
      setDevLoading(null)
    }
  }

  const errorMessage = error === 'deleted'
    ? 'Аккаунт удалён'
    : error === 'oauth' || error === 'telegram'
    ? 'Ошибка авторизации. Попробуйте снова.'
    : null

  const handleGoogle = async () => {
    setLoadingGoogle(true)
    setProviderError(null)
    try {
      const res = await api.get<{ authUrl: string; state: string }>('/auth/oauth/google/start')
      window.location.href = res.data.authUrl
    } catch {
      setProviderError('Вход через Google сейчас не настроен.')
      setLoadingGoogle(false)
    }
  }

  const handleTelegram = async () => {
    setProviderError(null)
    if (telegramState) {
      // Already loaded, just show widget (scroll to it)
      telegramScriptRef.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    setLoadingTelegram(true)
    try {
      const res = await api.get<{ botUsername: string; state: string }>('/auth/oauth/telegram/start')
      const botUsername = res.data.botUsername?.trim()
      if (!botUsername) {
        setProviderError('Вход через Telegram сейчас не настроен.')
        return
      }
      setTelegramState({ botUsername, state: res.data.state })
    } catch {
      setProviderError('Вход через Telegram сейчас не настроен.')
    } finally {
      setLoadingTelegram(false)
    }
  }

  // Inject Telegram Login Widget script when botUsername is ready
  useEffect(() => {
    if (!telegramState || !telegramScriptRef.current) return

    const container = telegramScriptRef.current
    container.innerHTML = ''

    const script = document.createElement('script')
    script.src = 'https://telegram.org/js/telegram-widget.js?22'
    script.setAttribute('data-telegram-login', telegramState.botUsername)
    script.setAttribute('data-size', 'large')
    script.setAttribute('data-radius', '8')
    script.setAttribute('data-onauth', 'onTelegramAuth(user)')
    script.setAttribute('data-request-access', 'write')
    script.async = true
    container.appendChild(script)

    window.onTelegramAuth = async (userData: Record<string, string>) => {
      const params = new URLSearchParams({ ...userData, state: telegramState.state })
      window.location.href = `/api/v1/auth/oauth/telegram/callback?${params.toString()}`
    }

    return () => {
      delete window.onTelegramAuth
    }
  }, [telegramState])

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md mx-auto">

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-primary-600 mb-4">
            <TrophyIcon className="h-9 w-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
            SportApp
          </h1>
          <p className="mt-2 text-sm sm:text-base text-neutral-500">
            Соревнуйся в командных турнирах и&nbsp;доказывай свои результаты
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6 sm:p-8">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 mb-1">
            Войдите в аккаунт
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 mb-6">
            Выберите удобный способ входа
          </p>

          {errorMessage && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {errorMessage}
            </div>
          )}
          {providerError && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {providerError}
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={handleTelegram}
              disabled={loadingTelegram}
              className="inline-flex items-center justify-center gap-3 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <TelegramIcon className="h-5 w-5 flex-shrink-0" />
              {loadingTelegram ? 'Загрузка...' : 'Войти через Telegram'}
            </button>

            <button
              onClick={handleGoogle}
              disabled={loadingGoogle}
              className="inline-flex items-center justify-center gap-3 w-full h-12 px-5 text-base font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <GoogleIcon className="h-5 w-5 flex-shrink-0" />
              {loadingGoogle ? 'Перенаправление...' : 'Войти через Google'}
            </button>
          </div>

          {/* Telegram Login Widget */}
          {telegramState && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <p className="text-xs text-neutral-500">Нажмите кнопку ниже для входа через Telegram:</p>
              <div ref={telegramScriptRef} />
            </div>
          )}
          {!telegramState && <div ref={telegramScriptRef} />}

          <div className="mt-6 border-t border-neutral-200" />

          {process.env.NODE_ENV === 'development' && (
            <div className="mt-4">
              <p className="text-xs font-medium text-neutral-400 mb-2">⚙ Dev login</p>
              <div className="flex flex-wrap gap-2">
                {DEV_USERS.map((u) => (
                  <button
                    key={u.email}
                    onClick={() => handleDevLogin(u.email)}
                    disabled={devLoading !== null}
                    className="px-3 py-1 text-xs rounded-md bg-neutral-100 text-neutral-700 hover:bg-neutral-200 transition disabled:opacity-50"
                  >
                    {devLoading === u.email ? '...' : u.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-4 text-xs text-neutral-500 text-center">
            Регистрируясь, вы соглашаетесь с&nbsp;условиями использования&nbsp;сервиса
          </p>
        </div>

      </div>
    </div>
  )
}
