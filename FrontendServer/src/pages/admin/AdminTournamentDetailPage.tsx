import { useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { api } from '@/lib/api'
import type { TournamentDetail, LeaderboardEntry, PaginatedResponse } from '@/types'

const statusLabels: Record<string, { label: string; classes: string }> = {
  draft:               { label: 'Черновик', classes: 'bg-amber-100 text-amber-700' },
  registration_open:   { label: 'Открыт',  classes: 'bg-blue-100 text-blue-700' },
  registration_closed: { label: 'Закрыт',  classes: 'bg-neutral-100 text-neutral-700' },
  active:              { label: 'Идёт',    classes: 'bg-emerald-100 text-emerald-700' },
  finished:            { label: 'Завершён', classes: 'bg-neutral-100 text-neutral-700' },
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function getInitials(name: string | null): string {
  if (!name) return '??'
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}

export default function AdminTournamentDetailPage() {
  const { id } = useParams<{ id: string }>()

  const { data: tournament } = useQuery<TournamentDetail>(['admin-tournament', id], async () => {
    const res = await api.get(`/tournaments/${id}`)
    return res.data
  })

  const { data: leaderboard } = useQuery<PaginatedResponse<LeaderboardEntry>>(
    ['admin-tournament-leaderboard', id],
    async () => {
      const res = await api.get(`/tournaments/${id}/leaderboard`, { params: { limit: 100 } })
      return res.data
    },
    { enabled: !!tournament },
  )

  if (!tournament) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  const st = statusLabels[tournament.status] || { label: tournament.status, classes: 'bg-neutral-100 text-neutral-700' }
  const teams = tournament.teams || []
  const teamA = teams.find((t) => t.ordinal === 1)
  const teamB = teams.find((t) => t.ordinal === 2)

  const teamAEntries = leaderboard?.items.filter((e) => e.teamId === teamA?.id) ?? []
  const teamBEntries = leaderboard?.items.filter((e) => e.teamId === teamB?.id) ?? []

  const totalParticipants = (teamA?.membersCount ?? 0) + (teamB?.membersCount ?? 0)

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <Link to="/admin/tournaments" className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 transition">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </Link>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">{tournament.title}</h1>
          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${st.classes}`}>{st.label}</span>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Info */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-neutral-200 bg-white shadow-sm p-5 space-y-4">
            <div className="h-40 rounded-lg bg-neutral-100 border border-dashed border-neutral-300 flex items-center justify-center">
              <span className="text-sm text-neutral-500">Баннер / обложка турнира</span>
            </div>
            <div>
              <h2 className="text-xl font-semibold text-neutral-900">{tournament.title}</h2>
              {tournament.description && <p className="mt-1 text-sm text-neutral-600">{tournament.description}</p>}
            </div>
            <div className="border-t border-neutral-200 pt-4 grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-neutral-500">Упражнение</p>
                <p className="text-sm font-medium text-neutral-900 mt-0.5">{tournament.exercise.name}</p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Дата и время</p>
                <p className="text-sm font-medium text-neutral-900 mt-0.5">{formatDate(tournament.startAt)}</p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Окно сдачи результата</p>
                <p className="text-sm font-medium text-neutral-900 mt-0.5">
                  {tournament.submissionOpenAt && tournament.submissionCloseAt
                    ? `${Math.round((new Date(tournament.submissionCloseAt).getTime() - new Date(tournament.submissionOpenAt).getTime()) / 3600000)} часов`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Метод подсчёта</p>
                <p className="text-sm font-medium text-neutral-900 mt-0.5">{tournament.scoringMethod}</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
              <p className="text-xs text-neutral-500">Всего участников</p>
              <p className="text-2xl font-semibold text-neutral-900 mt-1">{totalParticipants}</p>
            </div>
            {teamA && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 shadow-sm p-4">
                <p className="text-xs text-blue-600">{teamA.name}</p>
                <p className="text-2xl font-semibold text-blue-700 mt-1">{teamA.membersCount ?? 0}</p>
              </div>
            )}
            {teamB && (
              <div className="rounded-xl border border-red-200 bg-red-50 shadow-sm p-4">
                <p className="text-xs text-red-600">{teamB.name}</p>
                <p className="text-2xl font-semibold text-red-700 mt-1">{teamB.membersCount ?? 0}</p>
              </div>
            )}
          </div>
        </div>

        {/* Team A table */}
        {teamA && (
          <TeamTable
            teamName={teamA.name}
            teamColor="blue"
            entries={teamAEntries}
            membersCount={teamA.membersCount ?? 0}
          />
        )}

        {/* Team B table */}
        {teamB && (
          <TeamTable
            teamName={teamB.name}
            teamColor="red"
            entries={teamBEntries}
            membersCount={teamB.membersCount ?? 0}
          />
        )}
      </div>
    </>
  )
}

function TeamTable({ teamName, teamColor, entries, membersCount }: {
  teamName: string
  teamColor: 'blue' | 'red'
  entries: LeaderboardEntry[]
  membersCount: number
}) {
  const badgeClass = teamColor === 'blue' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
  const ringClass = teamColor === 'blue' ? 'bg-blue-100 ring-2 ring-blue-500 text-blue-700' : 'bg-red-100 ring-2 ring-red-500 text-red-700'

  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${badgeClass}`}>{teamName}</span>
          <span className="text-sm text-neutral-500">{membersCount} участников</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th className="text-left px-4 py-3 font-medium text-neutral-700">Участник</th>
              <th className="text-center px-4 py-3 font-medium text-neutral-700">Повторения</th>
              <th className="text-center px-4 py-3 font-medium text-neutral-700">Итого</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {entries.map((e) => (
              <tr key={e.resultId} className="hover:bg-neutral-50 transition">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-medium ${ringClass}`}>
                      {getInitials(e.user.displayName)}
                    </div>
                    <Link to={`/admin/users/${e.user.id}`} className="font-medium text-neutral-900 hover:text-primary-600 transition">
                      {e.user.displayName ?? 'Без имени'}
                    </Link>
                  </div>
                </td>
                <td className="px-4 py-3 text-center font-medium text-neutral-900">{e.repetitions}</td>
                <td className="px-4 py-3 text-center font-medium text-neutral-900">{e.finalRepetitions}</td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-neutral-500">Нет результатов</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
