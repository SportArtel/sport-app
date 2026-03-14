import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { TournamentDetail, PaginatedResponse, AdminUserItem, Exercise } from '@/types'

const statusLabels: Record<string, { label: string; classes: string }> = {
  draft:               { label: 'Черновик', classes: 'bg-amber-100 text-amber-700' },
  registration_open:   { label: 'Открыт',  classes: 'bg-blue-100 text-blue-700' },
  registration_closed: { label: 'Закрыт',  classes: 'bg-neutral-100 text-neutral-700' },
  active:              { label: 'Идёт',    classes: 'bg-emerald-100 text-emerald-700' },
  finished:            { label: 'Завершён', classes: 'bg-neutral-100 text-neutral-700' },
}

interface ParticipantItem {
  id: number
  userId: number
  teamId: number
  user: { id: number; displayName: string }
  joinedAt: string
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function toLocalDatetime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function getInitials(name: string | null): string {
  if (!name) return '??'
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}

export default function AdminTournamentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const invalidate = () => {
    qc.invalidateQueries(['admin-tournament', id])
    qc.invalidateQueries(['admin-tournament-participants', id])
  }

  // --- State ---
  const [currentStatus, setCurrentStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editExerciseId, setEditExerciseId] = useState<number>(0)
  const [editStartAt, setEditStartAt] = useState('')
  const [editEndAt, setEditEndAt] = useState('')
  const [editScoringMethod, setEditScoringMethod] = useState('')
  const [addingToTeamId, setAddingToTeamId] = useState<number | null>(null)
  const [userSearch, setUserSearch] = useState('')

  // --- Queries ---
  const { data: tournament } = useQuery<TournamentDetail>(['admin-tournament', id], async () => {
    const res = await api.get(`/tournaments/${id}`)
    return res.data
  })

  const { data: participants } = useQuery<PaginatedResponse<ParticipantItem>>(
    ['admin-tournament-participants', id],
    async () => {
      const res = await api.get(`/tournaments/${id}/participations`, { params: { limit: 200 } })
      return res.data
    },
    { enabled: !!tournament },
  )

  const { data: searchResults } = useQuery<PaginatedResponse<AdminUserItem>>(
    ['admin-user-search', userSearch],
    async () => {
      const res = await api.get('/admin/users', { params: { q: userSearch, limit: 10 } })
      return res.data
    },
    { enabled: userSearch.length >= 2 },
  )

  const { data: exercises } = useQuery<PaginatedResponse<Exercise>>(['exercises-list'], async () => {
    const res = await api.get('/exercises', { params: { limit: 100 } })
    return res.data
  })

  // --- Mutations ---
  const patchMut = useMutation(
    async (body: Record<string, unknown>) => {
      await api.patch(`/tournaments/${id}`, body)
    },
    { onSuccess: () => { invalidate(); setEditing(false) } },
  )

  const deleteMut = useMutation(
    async () => { await api.delete(`/tournaments/${id}`) },
    { onSuccess: () => navigate('/admin/tournaments') },
  )

  const addParticipantMut = useMutation(
    async ({ userId, teamId }: { userId: number; teamId: number }) => {
      await api.post(`/admin/tournaments/${id}/participations`, { userId, teamId })
    },
    { onSuccess: () => { invalidate(); setAddingToTeamId(null); setUserSearch('') } },
  )

  const removeParticipantMut = useMutation(
    async (participationId: number) => {
      await api.delete(`/admin/tournaments/${id}/participations/${participationId}`)
    },
    { onSuccess: invalidate },
  )

  const moveParticipantMut = useMutation(
    async ({ participationId, teamId }: { participationId: number; teamId: number }) => {
      await api.patch(`/admin/tournaments/${id}/participations/${participationId}`, { teamId })
    },
    { onSuccess: invalidate },
  )

  // Sync local status with server data
  useEffect(() => {
    if (tournament) {
      setCurrentStatus(tournament.status)
    }
  }, [tournament?.status])

  // --- Loading ---
  if (!tournament) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  const st = statusLabels[currentStatus || tournament.status] || { label: tournament.status, classes: 'bg-neutral-100 text-neutral-700' }
  const teams = tournament.teams || []
  const allParticipants = participants?.items ?? []

  const startEdit = () => {
    setEditTitle(tournament.title)
    setEditDesc(tournament.description ?? '')
    setEditExerciseId(tournament.exercise.id)
    setEditStartAt(toLocalDatetime(tournament.startAt))
    setEditEndAt(toLocalDatetime(tournament.endAt))
    setEditScoringMethod(tournament.scoringMethod)
    setEditing(true)
  }

  const handleStatusChange = (newStatus: string) => {
    setCurrentStatus(newStatus)
    if (newStatus !== tournament.status) {
      patchMut.mutate({ status: newStatus })
    }
  }

  return (
    <>
      {/* Header */}
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <Link to="/admin/tournaments" className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 transition">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </Link>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">{tournament.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={currentStatus || tournament.status}
            onChange={(e) => handleStatusChange(e.target.value)}
            className={`h-8 rounded-full px-3 text-xs font-medium border-0 cursor-pointer ${st.classes}`}
          >
            <option value="draft">Черновик</option>
            <option value="registration_open">Открыт</option>
            <option value="registration_closed">Закрыт</option>
            <option value="active">Идёт</option>
            <option value="finished">Завершён</option>
          </select>
          <button
            onClick={() => { if (confirm('Удалить турнир?')) deleteMut.mutate() }}
            className="h-9 px-4 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition"
          >
            Удалить
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Tournament info */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 space-y-4">
          {editing ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-sm font-medium text-neutral-900">Название</label>
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="mt-1 w-full h-10 rounded-lg border border-neutral-200 px-3 text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-sm font-medium text-neutral-900">Описание</label>
                  <textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-sm font-medium text-neutral-900">Упражнение</label>
                  <select value={editExerciseId} onChange={(e) => setEditExerciseId(Number(e.target.value))} className="mt-1 w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm">
                    {exercises?.items.map((ex) => (
                      <option key={ex.id} value={ex.id}>{ex.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-neutral-900">Метод подсчёта</label>
                  <select value={editScoringMethod} onChange={(e) => setEditScoringMethod(e.target.value)} className="mt-1 w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm">
                    <option value="SUM">SUM (сумма)</option>
                    <option value="AVERAGE">AVERAGE (среднее)</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-neutral-900">Начало</label>
                  <input type="datetime-local" value={editStartAt} onChange={(e) => setEditStartAt(e.target.value)} className="mt-1 w-full h-10 rounded-lg border border-neutral-200 px-3 text-sm" />
                </div>
                <div>
                  <label className="text-sm font-medium text-neutral-900">Окончание</label>
                  <input type="datetime-local" value={editEndAt} onChange={(e) => setEditEndAt(e.target.value)} className="mt-1 w-full h-10 rounded-lg border border-neutral-200 px-3 text-sm" />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => patchMut.mutate({
                    title: editTitle,
                    description: editDesc,
                    exerciseId: editExerciseId,
                    scoringMethod: editScoringMethod,
                    startAt: new Date(editStartAt).toISOString(),
                    endAt: new Date(editEndAt).toISOString(),
                    submissionOpenAt: new Date(editStartAt).toISOString(),
                    submissionCloseAt: new Date(editEndAt).toISOString(),
                  })}
                  disabled={patchMut.isLoading}
                  className="h-9 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition"
                >
                  Сохранить
                </button>
                <button onClick={() => setEditing(false)} className="h-9 px-4 rounded-lg bg-neutral-100 text-neutral-700 text-sm font-medium hover:bg-neutral-200 transition">Отмена</button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-neutral-900">{tournament.title}</h2>
                  {tournament.description && <p className="mt-1 text-sm text-neutral-600">{tournament.description}</p>}
                </div>
                <button onClick={startEdit} className="h-8 px-3 rounded-lg text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 transition">Редактировать</button>
              </div>
              <div className="border-t border-neutral-200 pt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-neutral-500">Упражнение</p>
                  <p className="text-sm font-medium text-neutral-900 mt-0.5">{tournament.exercise.name}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Начало</p>
                  <p className="text-sm font-medium text-neutral-900 mt-0.5">{formatDate(tournament.startAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Окончание</p>
                  <p className="text-sm font-medium text-neutral-900 mt-0.5">{formatDate(tournament.endAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Метод подсчёта</p>
                  <p className="text-sm font-medium text-neutral-900 mt-0.5">{tournament.scoringMethod}</p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Teams */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {teams.map((team) => {
            const color = team.ordinal === 0 ? 'blue' : 'red'
            const badgeClass = color === 'blue' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
            const ringClass = color === 'blue' ? 'bg-blue-100 ring-2 ring-blue-500 text-blue-700' : 'bg-red-100 ring-2 ring-red-500 text-red-700'
            const teamParticipants = allParticipants.filter((p) => p.teamId === team.id)
            const otherTeam = teams.find((t) => t.id !== team.id)

            return (
              <div key={team.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${badgeClass}`}>{team.name}</span>
                    <span className="text-sm text-neutral-500">{teamParticipants.length} уч.</span>
                  </div>
                  <button
                    onClick={() => { setAddingToTeamId(addingToTeamId === team.id ? null : team.id); setUserSearch('') }}
                    className="h-8 px-3 rounded-lg text-xs font-medium text-primary-600 bg-primary-50 hover:bg-primary-100 transition"
                  >
                    {addingToTeamId === team.id ? 'Отмена' : '+ Добавить'}
                  </button>
                </div>

                {/* Add user search */}
                {addingToTeamId === team.id && (
                  <div className="px-5 py-3 border-b border-neutral-200 bg-neutral-50">
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Поиск по имени..."
                      className="w-full h-9 rounded-lg border border-neutral-200 px-3 text-sm"
                      autoFocus
                    />
                    {searchResults && userSearch.length >= 2 && (
                      <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                        {searchResults.items.map((u) => {
                          const alreadyIn = allParticipants.some((p) => p.userId === u.id)
                          return (
                            <button
                              key={u.id}
                              disabled={alreadyIn || addParticipantMut.isLoading}
                              onClick={() => addParticipantMut.mutate({ userId: u.id, teamId: team.id })}
                              className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center justify-between ${alreadyIn ? 'text-neutral-400' : 'hover:bg-white text-neutral-900'}`}
                            >
                              <span>{u.displayName}</span>
                              {alreadyIn && <span className="text-xs text-neutral-400">уже участвует</span>}
                            </button>
                          )
                        })}
                        {searchResults.items.length === 0 && <p className="text-xs text-neutral-500 px-3 py-2">Не найдено</p>}
                      </div>
                    )}
                  </div>
                )}

                {/* Participants table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50">
                        <th className="text-left px-4 py-3 font-medium text-neutral-700">Участник</th>
                        <th className="text-left px-4 py-3 font-medium text-neutral-700">Дата</th>
                        <th className="text-right px-4 py-3 font-medium text-neutral-700"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {teamParticipants.map((p) => (
                        <tr key={p.id} className="hover:bg-neutral-50 transition">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-medium ${ringClass}`}>
                                {getInitials(p.user.displayName)}
                              </div>
                              <Link to={`/admin/users/${p.user.id}`} className="font-medium text-neutral-900 hover:text-primary-600 transition">
                                {p.user.displayName ?? 'Без имени'}
                              </Link>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-neutral-500">{formatDate(p.joinedAt)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {otherTeam && (
                                <button
                                  onClick={() => moveParticipantMut.mutate({ participationId: p.id, teamId: otherTeam.id })}
                                  disabled={moveParticipantMut.isLoading}
                                  className="h-8 px-2 rounded-lg text-xs font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 transition"
                                  title={`Переместить в ${otherTeam.name}`}
                                >
                                  <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" /></svg>
                                </button>
                              )}
                              <button
                                onClick={() => { if (confirm('Удалить участника?')) removeParticipantMut.mutate(p.id) }}
                                className="h-8 px-2 rounded-lg text-xs font-medium text-red-500 hover:bg-red-50 hover:text-red-700 transition"
                                title="Удалить"
                              >
                                <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {teamParticipants.length === 0 && (
                        <tr><td colSpan={3} className="px-4 py-6 text-center text-neutral-500">Нет участников</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
