import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { TrophyIcon, PencilIcon } from '@/components/ui/Icons'

export default function OnboardingPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState('Иван Иванов')
  const [city, setCity] = useState('')
  const [age, setAge] = useState('')
  const [avatarUrl, setAvatarUrl] = useState(
    'https://ui-avatars.com/api/?name=Иван+Иванов&background=0284c7&color=fff&size=112',
  )

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setAvatarUrl(URL.createObjectURL(file))
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    // TODO: отправить данные профиля на /api/v1/users/me
    navigate('/tournaments')
  }

  const handleSkip = () => {
    navigate('/tournaments')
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
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-0 right-0 inline-flex items-center justify-center h-8 w-8 rounded-full bg-white border border-neutral-200 shadow-sm text-neutral-700 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                  aria-label="Изменить фото профиля"
                >
                  <PencilIcon className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs text-neutral-500">Фото предзаполнено из аккаунта. Можно изменить.</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
                aria-label="Загрузить фото профиля"
              />
            </div>

            <div className="space-y-5">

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
                  className={`h-10 w-full rounded-lg border px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition ${
                    !name.trim() ? 'border-red-300' : 'border-neutral-200 bg-white'
                  }`}
                />
                {!name.trim() ? (
                  <p className="text-xs text-red-600">Имя обязательно для продолжения</p>
                ) : (
                  <p className="text-xs text-neutral-500">Имя будет отображаться в турнирах</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium text-neutral-900">Город</label>
                  <span className="text-xs text-neutral-500">(необязательно)</span>
                </div>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Например, Москва"
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
                />
                <p className="text-xs text-neutral-500">Можно заполнить позже в настройках профиля</p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium text-neutral-900">Возраст</label>
                  <span className="text-xs text-neutral-500">(необязательно)</span>
                </div>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="Например, 25"
                  min={10}
                  max={100}
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
                />
                <p className="text-xs text-neutral-500">Можно заполнить позже в настройках профиля</p>
              </div>

            </div>

            <div className="mt-8 space-y-3">
              <button
                type="submit"
                disabled={!name.trim()}
                className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                Продолжить
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-neutral-200" />
                <span className="px-3 text-xs text-neutral-400">или</span>
                <div className="flex-1 border-t border-neutral-200" />
              </div>

              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center justify-center gap-2 w-full h-10 px-4 text-sm font-medium rounded-lg bg-transparent text-neutral-700 hover:bg-neutral-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
              >
                Пропустить, заполню позже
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
