import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useQuery } from 'react-query'
import { TrophyIcon, ArrowLeftIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { TournamentDetail, LeaderboardEntry, PaginatedResponse } from '@/types'

const MEDALS = ['🥇', '🥈', '🥉']

export default function TournamentFinishedPage() {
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

  const { data: leaderboardData } = useQuery<PaginatedResponse<LeaderboardEntry>>(
    ['leaderboard', id],
    async () => {
      const res = await api.get(`/tournaments/${id}/leaderboard`, { params: { limit: 100, sort: '-finalRepetitions' } })
      return res.data
    },
    { enabled: !!id },
  )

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

  const teamA = tournament.teams.find((tm) => tm.ordinal === 0)
  const teamB = tournament.teams.find((tm) => tm.ordinal === 1)

  const scoreA = tournament.score?.teamA.sum ?? 0
  const scoreB = tournament.score?.teamB.sum ?? 0
  const winnerTeamId = tournament.winnerTeamId
  const winnerIsA = winnerTeamId === teamA?.id

  const rankings = leaderboardData?.items ?? []

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.back()} className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-neutral-100 transition text-neutral-700">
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

          {/* Шапка */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                Завершён
              </span>
              {myParticipation && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${myParticipation.teamOrdinal === 0 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                  Вы в команде {myParticipation.teamName}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">{tournament.title}</h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600">{tournament.description}</p>
            {tournament.finishedAt && (
              <p className="mt-1 text-xs text-neutral-500">
                Завершился: {new Date(tournament.finishedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            )}
          </div>

          {/* Итоговый счёт */}
          <div>
            <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-3">Итоговый счёт</div>
            <div className="flex rounded-xl overflow-hidden border border-neutral-200 shadow-sm">
              {winnerIsA ? (
                <>
                  <div className="flex-1 bg-blue-600 text-white px-4 py-5 flex items-center gap-2">
                    <span className="text-5xl flex-shrink-0">🏆</span>
                    <div className="text-center flex-1">
                      <div className="text-xs font-medium opacity-80">Победитель</div>
                      <div className="text-sm font-semibold mt-0.5">{teamA?.name ?? 'Команда A'}</div>
                      <div className="text-4xl font-bold tabular-nums mt-1">{scoreA.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75 mt-1">повторений</div>
                    </div>
                  </div>
                  <div className="flex-1 bg-red-50 px-4 py-5 text-center flex flex-col justify-center">
                    <div className="text-sm font-semibold text-red-700">{teamB?.name ?? 'Команда Б'}</div>
                    <div className="text-4xl font-bold text-red-600 tabular-nums mt-1">{scoreB.toLocaleString('ru')}</div>
                    <div className="text-xs text-red-400 mt-1">повторений</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex-1 bg-blue-50 px-4 py-5 text-center flex flex-col justify-center">
                    <div className="text-sm font-semibold text-blue-700">{teamA?.name ?? 'Команда A'}</div>
                    <div className="text-4xl font-bold text-blue-600 tabular-nums mt-1">{scoreA.toLocaleString('ru')}</div>
                    <div className="text-xs text-blue-400 mt-1">повторений</div>
                  </div>
                  <div className="flex-1 bg-red-600 text-white px-4 py-5 flex items-center gap-2">
                    <span className="text-5xl flex-shrink-0">🏆</span>
                    <div className="text-center flex-1">
                      <div className="text-xs font-medium opacity-80">Победитель</div>
                      <div className="text-sm font-semibold mt-0.5">{teamB?.name ?? 'Команда Б'}</div>
                      <div className="text-4xl font-bold tabular-nums mt-1">{scoreB.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75 mt-1">повторений</div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Итоговая таблица */}
          {rankings.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Итоговая таблица</h2>
                <span className="text-sm text-neutral-500">{rankings.length} участников</span>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden divide-y divide-neutral-100">
                {rankings.map((r, i) => {
                  const isTeamA = r.teamId === teamA?.id
                  const name = r.user.displayName ?? 'Участник'
                  return (
                    <div key={r.resultId} className="flex items-center gap-3 px-4 py-3.5">
                      <span className="flex-shrink-0 w-7 text-center">
                        {i < 3 ? (
                          <span className="text-xl">{MEDALS[i]}</span>
                        ) : (
                          <span className="text-sm text-neutral-400 font-medium">{i + 1}</span>
                        )}
                      </span>
                      <img
                        src={`https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=${isTeamA ? '2563eb' : 'dc2626'}&color=fff&size=36`}
                        alt=""
                        className={`h-9 w-9 rounded-full object-cover ring-2 ${isTeamA ? 'ring-blue-500' : 'ring-red-500'} flex-shrink-0`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-neutral-900 truncate">{name}</div>
                        <div className={`text-xs ${isTeamA ? 'text-blue-600' : 'text-red-600'}`}>
                          {isTeamA ? (teamA?.name ?? 'Команда A') : (teamB?.name ?? 'Команда Б')}
                        </div>
                      </div>
                      <div className={`text-sm font-semibold tabular-nums flex-shrink-0 ${isTeamA ? 'text-blue-700' : 'text-red-700'}`}>
                        {r.finalRepetitions} повт.
                      </div>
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
