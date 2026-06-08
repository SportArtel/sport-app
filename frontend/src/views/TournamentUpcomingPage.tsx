import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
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
  const router = useRouter()
  const { id } = useParams<{ id: string }>() ?? { id: '' }
  const { user } = useAuth()

  const { data: tournament, isLoading } = useQuery<TournamentDetail>(
    ['tournamentDetail', id],
    async () => {
      const res = await api.get(`/tournaments/${id}`)
      return res.data
    },
    { enabled: !!id },
  )

  // My participation
  const { data: myParticipation } = useQuery<{ teamId: number; teamOrdinal: number; teamName: string } | null>(
    ['myParticipation', id],
    async () => {
      if (!user || !tournament) return null
      try {
        const res = await api.get(`/tournaments/${id}/participations/me`)
        const teamId = res.data.teamId
        const team = tournament.teams.find((tm) => tm.id === teamId)
        return team ? { teamId, teamOrdinal: team.ordinal, teamName: team.name } : null
      } catch {
        return null
      }
    },
    { enabled: !!user && !!tournament },
  )

  // Fetch participations to render the participant list
  const { data: participationsData } = useQuery(
    ['participations', id],
    async () => {
      const res = await api.get(`/tournaments/${id}/participations`, { params: { limit: 200 } })
      return res.data
    },
    { enabled: !!id },
  )

  const startDate = tournament ? new Date(tournament.startAt) : new Date()
  const { days, hours, minutes, seconds } = useCountdown(startDate)

  const teamA = tournament?.teams.find((tm) => tm.ordinal === 0)
  const teamB = tournament?.teams.find((tm) => tm.ordinal === 1)

  const participants: Array<{ name: string; team: 'A' | 'B' }> = (participationsData?.items ?? []).map((p: any) => ({
    name: p.user.displayName ?? 'Участник',
    team: tournament?.teams.find((tm) => tm.id === p.teamId)?.ordinal === 0 ? 'A' : 'B',
  }))

  const teamAParticipants = participants.filter((p) => p.team === 'A')
  const teamBParticipants = participants.filter((p) => p.team === 'B')
  const rows = Math.max(teamAParticipants.length, teamBParticipants.length)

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
              onClick={() => router.back()}
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-neutral-100 transition text-neutral-700"
            >
              <ArrowLeftIcon className="h-5 w-5" />
            </button>
            <Link href="/tournaments" className="flex items-center gap-2.5">
              <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
                <TrophyIcon className="h-4 w-4 text-white" />
              </div>
              <span className="font-semibold text-neutral-900 hidden sm:inline">SportApp</span>
            </Link>
          </div>
          <Link href="/profile" className="flex items-center gap-2 text-neutral-700 hover:text-neutral-900 transition">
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
              {myParticipation && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                  myParticipation.teamOrdinal === 0 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                }`}>
                  Вы в команде {myParticipation.teamName}
                </span>
              )}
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

          {/* Список участников */}
          {rows > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Участники</h2>
                <span className="text-sm text-neutral-500">{participants.length} человек</span>
              </div>

              <div className="grid grid-cols-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700">
                    {teamA?.name ?? 'Команда A'}
                  </span>
                  <span className="text-xs text-neutral-500">{teamAParticipants.length} чел.</span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <span className="text-xs text-neutral-500">{teamBParticipants.length} чел.</span>
                  <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700">
                    {teamB?.name ?? 'Команда Б'}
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
                            <div className="text-xs text-blue-600">{teamA?.name ?? 'Команда A'}</div>
                          </div>
                        </div>
                      ) : <div className="border-r border-neutral-100" />}

                      {b ? (
                        <div className="flex items-center justify-end gap-2.5 px-4 py-3">
                          <div className="min-w-0 text-right">
                            <div className="text-sm font-medium text-neutral-900 truncate">{b.name}</div>
                            <div className="text-xs text-red-600">{teamB?.name ?? 'Команда Б'}</div>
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
          )}

        </div>
      </main>
    </div>
  )
}
