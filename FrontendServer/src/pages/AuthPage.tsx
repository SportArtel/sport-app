import { TrophyIcon, TelegramIcon, GoogleIcon } from '@/components/ui/Icons'

export default function AuthPage() {
  const handleTelegram = () => {
    window.location.href = '/api/v1/auth/oauth/telegram/start'
  }

  const handleGoogle = () => {
    window.location.href = '/api/v1/auth/oauth/google/start'
  }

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

          <div className="space-y-3">
            <button
              onClick={handleTelegram}
              className="inline-flex items-center justify-center gap-3 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            >
              <TelegramIcon className="h-5 w-5 flex-shrink-0" />
              Войти через Telegram
            </button>

            <button
              onClick={handleGoogle}
              className="inline-flex items-center justify-center gap-3 w-full h-12 px-5 text-base font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            >
              <GoogleIcon className="h-5 w-5 flex-shrink-0" />
              Войти через Google
            </button>
          </div>

          <div className="mt-6 border-t border-neutral-200" />
          <p className="mt-4 text-xs text-neutral-500 text-center">
            Регистрируясь, вы соглашаетесь с&nbsp;условиями использования&nbsp;сервиса
          </p>
        </div>

      </div>
    </div>
  )
}
