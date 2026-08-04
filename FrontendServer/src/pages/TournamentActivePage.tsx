import { useNavigate, Link, useParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import { TrophyIcon, ArrowLeftIcon, PlayIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { TournamentDetail, LeaderboardEntry, PaginatedResponse } from '@/types'

const ChevronRight = () => (
  <svg className="h-4 w-4 text-neutral-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
  </svg>
)

export default function TournamentActivePage() {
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
      const res = await api.get(`/tournaments/${id}/leaderboard`, { params: { limit: 50, sort: '-finalRepetitions' } })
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

  // Сырая сумма и решающий счёт живут в разных единицах: сумма считается по головам,
  // а счёт — по взвешенным отклонениям. Складывать их нельзя, поэтому показываем раздельно:
  // крупно привычную сумму повторений, под ней — прирост, который и определяет победителя.
  const handicap = tournament.score?.handicap ?? 0
  const isHandicapMode = tournament.score?.appliedMethod?.startsWith('DEVIATION') ?? false
  // Два знака: доля повторения решает исход, округление до десятых её теряет.
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
  const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n))
  const gainA = tournament.score?.teamA.score ?? 0
  const gainB = tournament.score?.teamB.score ?? 0
  const leaderTeamId = tournament.score?.leaderTeamId ?? null

  const leaderboard = leaderboardData?.items ?? []
  const submittedA = leaderboard.filter((e) => e.teamId === teamA?.id).length
  const submittedB = leaderboard.filter((e) => e.teamId === teamB?.id).length
  const totalA = teamA?.membersCount ?? 0
  const totalB = teamB?.membersCount ?? 0

  const isParticipant = !!myParticipation

  const now = new Date()
  const end = new Date(tournament.endAt)
  const diffMs = end.getTime() - now.getTime()
  const diffH = Math.floor(diffMs / 3600000)
  const diffD = Math.floor(diffH / 24)
  const timeLeft = diffMs <= 0
    ? 'Завершается'
    : diffD > 0
    ? `${diffD} дн. ${diffH % 24} ч.`
    : `${diffH} ч. ${Math.floor((diffMs % 3600000) / 60000)} мин.`

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-neutral-100 transition text-neutral-700">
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

          {/* Кнопка участия — доступна всем, предварительная запись не нужна */}
          {user && (
            <div>
              <Link
                to={`/tournaments/${id}/participate`}
                className="flex items-center justify-center gap-2.5 w-full h-14 px-5 text-base font-semibold rounded-xl bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 shadow-sm"
              >
                <PlayIcon className="h-5 w-5" />
                {isParticipant ? 'Мой результат' : 'Участвовать'}
              </Link>
              {!isParticipant && (
                <p className="mt-2 text-center text-xs text-neutral-500">
                  Команда назначится автоматически при отправке результата
                </p>
              )}
            </div>
          )}

          {/* Шапка */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-emerald-100 text-emerald-700">
                Активный
              </span>
              {myParticipation && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${myParticipation.teamOrdinal === 0 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                  Вы в команде {myParticipation.teamName}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">{tournament.title}</h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600">{tournament.description}</p>
            <p className="mt-1 text-xs text-neutral-500">Завершается: {new Date(tournament.endAt).toLocaleString('ru-RU')}</p>
            <p className="mt-0.5 text-xs text-neutral-400">До конца: {timeLeft}</p>
          </div>

          {/* Счёт команд */}
          <div>
            <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-3">Текущий счёт</div>
            <div className="flex rounded-xl overflow-hidden border border-neutral-200 shadow-sm">
              <div className="flex-1 bg-blue-600 text-white px-4 py-5 text-center">
                <div className="text-xs font-medium opacity-80 mb-1">{teamA?.name ?? 'Команда A'}</div>
                <div className="text-4xl font-bold tabular-nums">{scoreA}</div>
                <div className="text-xs opacity-75 mt-1">повторений</div>
                {isHandicapMode && (
                  <div className={`mt-2 text-sm font-semibold tabular-nums ${leaderTeamId === teamA?.id ? 'opacity-100' : 'opacity-70'}`}>
                    {signed(gainA)} к своему уровню
                  </div>
                )}
                {totalA > 0 && (
                  <div className="text-xs opacity-60 mt-1.5">{submittedA} из {totalA} сдали</div>
                )}
              </div>
              <div className="flex items-center justify-center bg-neutral-900 text-white px-3 text-xs font-bold tracking-widest">
                VS
              </div>
              <div className="flex-1 bg-red-600 text-white px-4 py-5 text-center">
                <div className="text-xs font-medium opacity-80 mb-1">{teamB?.name ?? 'Команда Б'}</div>
                <div className="text-4xl font-bold tabular-nums">{scoreB}</div>
                <div className="text-xs opacity-75 mt-1">повторений</div>
                {isHandicapMode && (
                  <div className={`mt-2 text-sm font-semibold tabular-nums ${leaderTeamId === teamB?.id ? 'opacity-100' : 'opacity-70'}`}>
                    {signed(gainB)} к своему уровню
                  </div>
                )}
                {totalB > 0 && (
                  <div className="text-xs opacity-60 mt-1.5">{submittedB} из {totalB} сдали</div>
                )}
              </div>
            </div>
            {isHandicapMode && (
              <p className="mt-2 text-xs text-neutral-500">
                Побеждает не команда с большей суммой, а та, что сильнее превзошла свой обычный
                уровень{handicap > 0 && ` — составы вышли неравными по силе, и разница в ${fmt(handicap)} уже учтена`}.
              </p>
            )}
            {tournament.score?.isCalibration && (
              <p className="mt-2 text-xs text-neutral-500">
                Калибровочный турнир: ни у кого из сдавших пока нет достаточной истории
                по этому упражнению, поэтому счёт идёт по сырой сумме повторений.
              </p>
            )}
          </div>

          {/* Разбор подсчёта — чтобы цифры не приходилось объяснять на словах */}
          {isHandicapMode && leaderboard.length > 0 && (
            <div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 mb-2">
                Как считается счёт
              </h2>
              <p className="text-sm text-neutral-600 mb-4">
                Уровень — медиана последних пяти результатов участника. Вклад в команду — насколько
                он превзошёл этот уровень. Первые три турнира уровень ещё определяется, поэтому
                результат идёт только в личный зачёт.
              </p>

              <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-x-auto">
                <table className="w-full text-sm min-w-[34rem]">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                      <th className="text-left font-medium px-4 py-2.5">Участник</th>
                      <th className="text-right font-medium px-3 py-2.5">Сделал</th>
                      <th className="text-right font-medium px-3 py-2.5">Его уровень</th>
                      <th className="text-right font-medium px-4 py-2.5">Вклад</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {leaderboard.map((r) => {
                      const isTeamA = r.teamId === teamA?.id
                      const counted = r.inScoring ?? false
                      return (
                        <tr key={r.resultId}>
                          <td className="px-4 py-2.5">
                            <span className={isTeamA ? 'text-blue-700' : 'text-red-700'}>
                              {r.user.displayName ?? 'Участник'}
                            </span>
                          </td>
                          <td className="text-right tabular-nums px-3 py-2.5">{r.finalRepetitions}</td>
                          <td className="text-right tabular-nums px-3 py-2.5 text-neutral-500">
                            {counted ? fmt(r.baseline ?? 0) : '—'}
                          </td>
                          <td className="text-right tabular-nums px-4 py-2.5 font-medium">
                            {counted ? (
                              signed(r.contribution ?? 0)
                            ) : (
                              <span className="text-xs font-normal text-amber-600">
                                калибровка {r.baselineN ?? 0}/3
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot className="border-t border-neutral-200 bg-neutral-50">
                    <tr>
                      <td className="px-4 py-2.5 text-xs text-neutral-500" colSpan={3}>
                        {teamA?.name ?? 'Команда A'} — сумма вкладов
                      </td>
                      <td className="text-right tabular-nums px-4 py-2.5 font-semibold text-blue-700">
                        {signed(gainA)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-xs text-neutral-500" colSpan={3}>
                        {teamB?.name ?? 'Команда Б'} — сумма вкладов
                      </td>
                      <td className="text-right tabular-nums px-4 py-2.5 font-semibold text-red-700">
                        {signed(gainB)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Результаты */}
          {leaderboard.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Результаты</h2>
                <span className="text-sm text-neutral-500">{leaderboard.length} сдали</span>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden divide-y divide-neutral-100">
                {leaderboard.map((r) => {
                  const isTeamA = r.teamId === teamA?.id
                  const name = r.user.displayName ?? 'Участник'
                  return (
                    <Link key={r.resultId} to={`/results/${r.resultId}/proof`} className="flex items-center px-4 py-3 hover:bg-neutral-50 transition">
                      {isTeamA ? (
                        <>
                          <div className="flex items-center gap-2.5 flex-1 min-w-0">
                            <img src={r.user.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=2563eb&color=fff&size=36`} alt="" className="h-9 w-9 rounded-full object-cover ring-2 ring-blue-500 flex-shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-blue-700 truncate">{name}</div>
                              <div className="text-xs text-neutral-500">{teamA?.name ?? 'Команда A'}</div>
                            </div>
                          </div>
                          <div className="text-sm font-semibold text-blue-700 tabular-nums text-center w-24 flex-shrink-0">{r.finalRepetitions} повт.</div>
                          <div className="flex-1 flex justify-end"><ChevronRight /></div>
                        </>
                      ) : (
                        <>
                          <div className="flex-1" />
                          <div className="text-sm font-semibold text-red-700 tabular-nums text-center w-24 flex-shrink-0">{r.finalRepetitions} повт.</div>
                          <div className="flex-1 flex items-center justify-end gap-2">
                            <div className="min-w-0 text-right">
                              <div className="text-sm font-medium text-red-700 truncate">{name}</div>
                              <div className="text-xs text-neutral-500">{teamB?.name ?? 'Команда Б'}</div>
                            </div>
                            <img src={r.user.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=dc2626&color=fff&size=36`} alt="" className="h-9 w-9 rounded-full object-cover ring-2 ring-red-500 flex-shrink-0" />
                            <ChevronRight />
                          </div>
                        </>
                      )}
                    </Link>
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
