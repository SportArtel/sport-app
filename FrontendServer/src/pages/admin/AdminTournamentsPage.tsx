import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import type { AdminTournamentItem, PaginatedResponse, Exercise } from '@/types'

const statusLabels: Record<string, { label: string; classes: string }> = {
  draft:               { label: 'Черновик', classes: 'bg-amber-100 text-amber-700' },
  registration_open:   { label: 'Открыт',  classes: 'bg-blue-100 text-blue-700' },
  registration_closed: { label: 'Закрыт',  classes: 'bg-neutral-100 text-neutral-700' },
  active:              { label: 'Идёт',    classes: 'bg-emerald-100 text-emerald-700' },
  finished:            { label: 'Завершён', classes: 'bg-neutral-100 text-neutral-700' },
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function AdminTournamentsPage() {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState('')
  const [exerciseId, setExerciseId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const { data: exercises } = useQuery<PaginatedResponse<Exercise>>(['exercises-list'], async () => {
    const res = await api.get('/exercises', { params: { limit: 100 } })
    return res.data
  })

  const { data, isLoading } = useQuery<PaginatedResponse<AdminTournamentItem>>(
    ['admin-tournaments', status, exerciseId, from, to],
    async () => {
      const params: Record<string, string> = { limit: '100' }
      if (status) params.status = status
      if (exerciseId) params.exerciseId = exerciseId
      if (from) params.from = from
      if (to) params.to = to
      const res = await api.get('/admin/tournaments', { params })
      return res.data
    },
  )

  const duplicateMut = useMutation(
    async (tournamentId: number) => {
      const res = await api.post(`/admin/tournaments/${tournamentId}/duplicate`)
      return res.data
    },
    { onSuccess: () => queryClient.invalidateQueries(['admin-tournaments']) },
  )

  const resetFilters = () => { setStatus(''); setExerciseId(''); setFrom(''); setTo('') }

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Турниры</h1>
        <Link to="/admin/tournaments/new" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition">
          <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          Создать турнир
        </Link>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Filters */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Статус</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 w-44 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900">
                <option value="">Все статусы</option>
                <option value="draft">Черновик</option>
                <option value="registration_open">Открыт</option>
                <option value="active">Идёт</option>
                <option value="finished">Завершён</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Упражнение</label>
              <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} className="h-10 w-44 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900">
                <option value="">Все упражнения</option>
                {exercises?.items.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Дата от</label>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 w-40 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Дата до</label>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 w-40 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900" />
            </div>
            <button onClick={resetFilters} className="h-10 px-4 rounded-lg bg-transparent text-neutral-700 text-sm font-medium hover:bg-neutral-100 transition">Сбросить</button>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50">
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Название</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Упражнение</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Дата/время</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Статус</th>
                  <th className="text-center px-4 py-3 font-medium text-neutral-700">Команд</th>
                  <th className="text-center px-4 py-3 font-medium text-neutral-700">Участников</th>
                  <th className="text-right px-4 py-3 font-medium text-neutral-700"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {isLoading && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-neutral-500">Загрузка...</td></tr>
                )}
                {data?.items.map((t) => {
                  const st = statusLabels[t.status] || { label: t.status, classes: 'bg-neutral-100 text-neutral-700' }
                  return (
                    <tr key={t.id} className="hover:bg-neutral-50 transition">
                      <td className="px-4 py-3 font-medium text-neutral-900">
                        <Link to={`/admin/tournaments/${t.id}`} className="hover:text-primary-600 transition">{t.title}</Link>
                      </td>
                      <td className="px-4 py-3 text-neutral-700">{t.exerciseName}</td>
                      <td className="px-4 py-3 text-neutral-700">{t.startAt ? formatDate(t.startAt) : '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${st.classes}`}>{st.label}</span>
                      </td>
                      <td className="px-4 py-3 text-center text-neutral-700">{t.teamsCount}</td>
                      <td className="px-4 py-3 text-center text-neutral-700">{t.participantsCount}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end">
                          <button onClick={() => duplicateMut.mutate(t.id)} className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 transition" title="Дублировать">
                            <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" /></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {data && data.items.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-neutral-500">Турниров не найдено</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}
