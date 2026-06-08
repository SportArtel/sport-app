import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { TrophyIcon, PencilIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'

export default function OnboardingPage() {
  const router = useRouter()
  const searchParams = useSearchParams() ?? new URLSearchParams()
  const { user, refetch } = useAuth()

  const hint = searchParams.get('hint') ?? ''
  const [name, setName] = useState(user?.displayName ?? hint)
  const [city, setCity] = useState(user?.city ?? '')
  const [age, setAge] = useState(user?.age ? String(user.age) : '')
  const avatarUrl =
    user?.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(hint || 'User')}&background=0284c7&color=fff&size=112`
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const body: Record<string, unknown> = { displayName: name.trim() }
      if (city.trim()) body.city = city.trim()
      if (age && Number(age) > 0) body.age = Number(age)
      await api.patch('/me', body)
      await refetch()
      router.replace('/tournaments')
    } catch {
      setError('Не удалось сохранить данные. Попробуйте снова.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md mx-auto">

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-primary-600 mb-4">
            <TrophyIcon className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
            Расскажи о себе
          </h1>
          <p className="mt-2 text-sm sm:text-base text-neutral-500">
            Несколько шагов — и ты готов участвовать в&nbsp;турнирах
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6 sm:p-8">
          <form onSubmit={handleSubmit} noValidate>

            <div className="flex flex-col items-center mb-6">
              <div className="relative inline-block">
                <img
                  src={avatarUrl}
                  alt="Фото профиля"
                  className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover"
                />
                <div className="absolute bottom-0 right-0 inline-flex items-center justify-center h-8 w-8 rounded-full bg-white border border-neutral-200 shadow-sm text-neutral-700">
                  <PencilIcon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-xs text-neutral-500">Фото из аккаунта OAuth</p>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="space-y-4">

              {/* Имя */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-neutral-900">
                  Имя
                  <span className="text-red-500 ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Введите ваше имя"
                  autoFocus
                  className={`h-10 w-full rounded-lg border px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition ${
                    !name.trim() ? 'border-red-300 bg-white' : 'border-neutral-200 bg-white'
                  }`}
                />
                {!name.trim() && (
                  <p className="text-xs text-red-600">Имя обязательно для продолжения</p>
                )}
              </div>

              {/* Город */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-neutral-900">
                  Город
                  <span className="ml-1.5 text-xs font-normal text-neutral-400">необязательно</span>
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Например: Москва"
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
                />
              </div>

              {/* Возраст */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-neutral-900">
                  Возраст
                  <span className="ml-1.5 text-xs font-normal text-neutral-400">необязательно</span>
                </label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="Например: 25"
                  min={5}
                  max={120}
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
                />
              </div>

            </div>

            <div className="mt-8">
              <button
                type="submit"
                disabled={!name.trim() || saving}
                className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                {saving ? 'Сохранение...' : 'Продолжить'}
              </button>
            </div>

          </form>
        </div>

        <p className="mt-6 text-center text-xs text-neutral-400">
          Шаг 1 из 1 — вы почти готовы!
        </p>

      </div>
    </div>
  )
}
