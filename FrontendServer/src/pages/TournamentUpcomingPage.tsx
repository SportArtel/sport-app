import { useNavigate, useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { TrophyIcon, ArrowLeftIcon } from '@/components/ui/Icons'
import { useCountdown } from '@/hooks/useCountdown'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { TournamentDetail } from '@/types'

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export default function TournamentUpcomingPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const { data: tournament, isLoading } = useQuery<TournamentDetail>(
    ['tournamentDetail', id],
    async () => {
      const res = await api.get(`/tournaments/${id}`)
      return res.data
    },
    { enabled: !!id },
  )

  const startDate = tournament ? new Date(tournament.startAt) : new Date()
  const { days, hours, minutes, seconds } = useCountdown(startDate)

  const displayName = user?.displayName ?? 'Пользователь'
  const avatarSrc =
    user?.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0284c7&color=fff&size=32`

  if (isLoading || !tournament) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <p className="text-sm text-neutral-500">Загрузка...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-neutral-100 transition text-neutral-700"
            >
              <ArrowLeftIcon className="h-5 w-5" />
            </button>
            <Link to="/tournaments" className="flex items-center gap-2.5">
              <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
                <TrophyIcon className="h-4 w-4 text-white" />
              </div>
              <span className="font-semibold text-neutral-900 hidden sm:inline">SportApp</span>
            </Link>
          </div>
          <Link to="/profile" className="flex items-center gap-2 text-neutral-700 hover:text-neutral-900 transition">
            <img src={avatarSrc} alt={displayName} className="h-8 w-8 rounded-full object-cover" />
            <span className="text-sm font-medium hidden sm:inline">{displayName}</span>
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-10">
        <div className="space-y-6 sm:space-y-8">

          {/* Шапка турнира */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                Предстоящий
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              {tournament.title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600">{tournament.description}</p>
            <p className="mt-1 text-xs text-neutral-500">
              Начало: {new Date(tournament.startAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>

          {/* Упражнение */}
          {tournament.exercise && (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-start gap-4">
                <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-primary-600 text-white flex-shrink-0">
                  <svg className="h-6 w-6" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                  </svg>
                </div>
                <div>
                  <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-1">Упражнение</div>
                  <div className="text-base font-semibold text-neutral-900">{tournament.exercise.name}</div>
                </div>
              </div>
            </div>
          )}

          {/* Обратный отсчёт */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 text-center">
            <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-4">До начала турнира</div>
            <div className="flex items-center justify-center gap-3 sm:gap-6">
              <div>
                <div className="text-3xl sm:text-4xl font-bold text-neutral-900 tabular-nums">{pad(days)}</div>
                <div className="text-xs text-neutral-500 mt-1">дней</div>
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-neutral-300">:</div>
              <div>
                <div className="text-3xl sm:text-4xl font-bold text-neutral-900 tabular-nums">{pad(hours)}</div>
                <div className="text-xs text-neutral-500 mt-1">часов</div>
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-neutral-300">:</div>
              <div>
                <div className="text-3xl sm:text-4xl font-bold text-neutral-900 tabular-nums">{pad(minutes)}</div>
                <div className="text-xs text-neutral-500 mt-1">минут</div>
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-neutral-300">:</div>
              <div>
                <div className="text-3xl sm:text-4xl font-bold text-primary-600 tabular-nums">{pad(seconds)}</div>
                <div className="text-xs text-neutral-500 mt-1">секунд</div>
              </div>
            </div>
          </div>

          {/* Как принять участие */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <h2 className="text-base font-semibold text-neutral-900 mb-2">Как принять участие</h2>
            <p className="text-sm text-neutral-600">
              Записываться заранее не нужно — этого шага больше нет. Когда турнир начнётся,
              отправьте результат с видео, и система сама определит вас в команду.
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              Команда подбирается так, чтобы составы получились равными по ожидаемой силе.
              Выбрать её нельзя, поэтому уйти в лидирующую команду не получится ни у кого.
            </p>
            <p className="mt-2 text-xs text-neutral-500">
              Если составы всё же выйдут неравными, более слабой команде начислят фору — счёт
              сравнивается с её учётом, и побеждает та команда, которая сильнее превзошла
              свой обычный уровень.
            </p>
          </div>

        </div>
      </main>
    </div>
  )
}
