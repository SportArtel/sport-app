import { useNavigate } from 'react-router-dom'
import { Link } from 'react-router-dom'
import MainLayout from '@/components/layout/MainLayout'
import { TrophyIcon, ArrowLeftIcon } from '@/components/ui/Icons'
import { useCountdown } from '@/hooks/useCountdown'

// Моковые данные
const MOCK_TOURNAMENT = {
  id: '1',
  title: 'Отжимания — Мартовский кубок',
  description: 'Командное соревнование по количеству отжиманий. Сумма повторений всей команды определяет победителя. Каждый участник загружает видео-доказательство своего результата.',
  startsAt: '5 марта 2026, 12:00',
  startsAtDate: new Date('2026-03-05T12:00:00'),
  userTeam: 'A' as 'A' | 'B' | null,
  exercise: {
    name: 'Отжимания от пола',
    description: 'Классические отжимания с прямой спиной. Грудь касается пола — засчитывается одно повторение. Загрузите видео целиком без монтажа.',
  },
  teamACount: 8,
  teamBCount: 8,
  participants: [
    { name: 'Иван Иванов', team: 'A' as 'A' | 'B' },
    { name: 'Алексей Смирнов', team: 'B' as 'A' | 'B' },
    { name: 'Дмитрий Козлов', team: 'A' as 'A' | 'B' },
    { name: 'Михаил Волков', team: 'B' as 'A' | 'B' },
    { name: 'Артём Карпов', team: 'A' as 'A' | 'B' },
    { name: 'Сергей Петров', team: 'B' as 'A' | 'B' },
    { name: 'Павел Морозов', team: 'A' as 'A' | 'B' },
    { name: 'Роман Новиков', team: 'B' as 'A' | 'B' },
  ],
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export default function TournamentUpcomingPage() {
  const navigate = useNavigate()
  const { days, hours, minutes, seconds } = useCountdown(MOCK_TOURNAMENT.startsAtDate)

  const teamAParticipants = MOCK_TOURNAMENT.participants.filter((p) => p.team === 'A')
  const teamBParticipants = MOCK_TOURNAMENT.participants.filter((p) => p.team === 'B')
  const rows = Math.max(teamAParticipants.length, teamBParticipants.length)

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Navbar with back button */}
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
            <img
              src="https://ui-avatars.com/api/?name=Иван+Иванов&background=0284c7&color=fff&size=32"
              alt="Иван Иванов"
              className="h-8 w-8 rounded-full object-cover"
            />
            <span className="text-sm font-medium hidden sm:inline">Иван Иванов</span>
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
              {MOCK_TOURNAMENT.userTeam && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                  MOCK_TOURNAMENT.userTeam === 'A' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                }`}>
                  Вы в команде {MOCK_TOURNAMENT.userTeam === 'A' ? 'A' : 'Б'}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              {MOCK_TOURNAMENT.title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600">{MOCK_TOURNAMENT.description}</p>
            <p className="mt-1 text-xs text-neutral-500">Начало: {MOCK_TOURNAMENT.startsAt}</p>
          </div>

          {/* Упражнение */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-start gap-4">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-primary-600 text-white flex-shrink-0">
                <svg className="h-6 w-6" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
              </div>
              <div>
                <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-1">Упражнение</div>
                <div className="text-base font-semibold text-neutral-900">{MOCK_TOURNAMENT.exercise.name}</div>
                <p className="mt-1 text-sm text-neutral-600">{MOCK_TOURNAMENT.exercise.description}</p>
              </div>
            </div>
          </div>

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

          {/* Список участников */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Участники</h2>
              <span className="text-sm text-neutral-500">{MOCK_TOURNAMENT.participants.length} человек</span>
            </div>

            <div className="grid grid-cols-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700">
                  Команда A
                </span>
                <span className="text-xs text-neutral-500">{MOCK_TOURNAMENT.teamACount} чел.</span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <span className="text-xs text-neutral-500">{MOCK_TOURNAMENT.teamBCount} чел.</span>
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700">
                  Команда Б
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden divide-y divide-neutral-100">
              {Array.from({ length: rows }).map((_, i) => {
                const a = teamAParticipants[i]
                const b = teamBParticipants[i]
                return (
                  <div key={i} className="grid grid-cols-2">
                    {a ? (
                      <div className="flex items-center gap-2.5 px-4 py-3 border-r border-neutral-100">
                        <img
                          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(a.name)}&background=2563eb&color=fff&size=36`}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover ring-2 ring-blue-500 flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-neutral-900 truncate">{a.name}</div>
                          <div className="text-xs text-blue-600">Команда A</div>
                        </div>
                      </div>
                    ) : <div className="border-r border-neutral-100" />}

                    {b ? (
                      <div className="flex items-center justify-end gap-2.5 px-4 py-3">
                        <div className="min-w-0 text-right">
                          <div className="text-sm font-medium text-neutral-900 truncate">{b.name}</div>
                          <div className="text-xs text-red-600">Команда Б</div>
                        </div>
                        <img
                          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(b.name)}&background=dc2626&color=fff&size=36`}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover ring-2 ring-red-500 flex-shrink-0"
                        />
                      </div>
                    ) : <div />}
                  </div>
                )
              })}
            </div>
          </div>

        </div>
      </main>
    </div>
  )
}
