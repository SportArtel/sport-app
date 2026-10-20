import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TrophyIcon, TelegramIcon, GoogleIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'

declare global {
  interface Window {
    onTelegramAuth?: (user: Record<string, string>) => void
  }
}

export default function AuthPage() {
  const [searchParams] = useSearchParams()
  const error = searchParams.get('error')
  /**
   * Страницу открыло android-приложение — в браузере поверх себя.
   *
   * Отличие ровно одно: закончив вход, сервер вернёт человека в приложение, а не на сайт.
   * challenge — отпечаток секрета, который приложение держит у себя: по нему сервер отдаст
   * сессию только ему. Всё остальное — те же кнопки и тот же виджет телеграма.
   */
  const appParams = searchParams.get('client') === 'app'
    ? { client: 'app', challenge: searchParams.get('challenge') ?? '' }
    : undefined

  const [telegramState, setTelegramState] = useState<{ botUsername: string; state: string } | null>(null)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const [loadingTelegram, setLoadingTelegram] = useState(false)
  const telegramScriptRef = useRef<HTMLDivElement>(null)

  const errorMessage = error === 'deleted'
    ? 'Аккаунт удалён'
    : error === 'oauth' || error === 'telegram'
    ? 'Ошибка авторизации. Попробуйте снова.'
    : null

  const handleGoogle = async () => {
    setLoadingGoogle(true)
    try {
      const res = await api.get<{ authUrl: string; state: string }>('/auth/oauth/google/start', { params: appParams })
      window.location.href = res.data.authUrl
    } catch {
      setLoadingGoogle(false)
    }
  }

  const handleTelegram = async () => {
    if (telegramState) {
      // Already loaded, just show widget (scroll to it)
      telegramScriptRef.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    setLoadingTelegram(true)
    try {
      const res = await api.get<{ botUsername: string; state: string }>('/auth/oauth/telegram/start', { params: appParams })
      setTelegramState(res.data)
    } catch {
      // ignore
    } finally {
      setLoadingTelegram(false)
    }
  }

  // Приложение открывает страницу уже с выбранным способом входа: кнопку человек нажал там, и
  // выбирать второй раз то же самое ему незачем. Google уводит сразу, у телеграма появляется
  // его виджет — нажать на него браузер позволит только самому человеку.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (!appParams || autoStarted.current) return
    autoStarted.current = true
    const provider = searchParams.get('provider')
    if (provider === 'google') void handleGoogle()
    if (provider === 'telegram') void handleTelegram()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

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
            {appParams
              ? 'Вход в приложение SportApp. Выберите способ — после входа вы вернётесь в приложение.'
              : 'Выберите удобный способ входа'}
          </p>

          {errorMessage && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {errorMessage}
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
          <p className="mt-4 text-xs text-neutral-500 text-center">
            Регистрируясь, вы соглашаетесь с&nbsp;условиями использования&nbsp;сервиса
          </p>
        </div>

      </div>
    </div>
  )
}
