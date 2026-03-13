import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { Exercise, PaginatedResponse } from '@/types'

export default function AdminExercisesPage() {
  const queryClient = useQueryClient()
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')

  const { data, isLoading } = useQuery<PaginatedResponse<Exercise>>(['admin-exercises'], async () => {
    const res = await api.get('/exercises', { params: { limit: 100 } })
    return res.data
  })

  const createMut = useMutation(
    async () => {
      await api.post('/admin/exercises', { name: newName.trim() })
    },
    { onSuccess: () => { queryClient.invalidateQueries(['admin-exercises']); queryClient.invalidateQueries(['exercises-list']); setNewName('') } },
  )

  const updateMut = useMutation(
    async ({ id, name }: { id: number; name: string }) => {
      await api.patch(`/admin/exercises/${id}`, { name })
    },
    { onSuccess: () => { queryClient.invalidateQueries(['admin-exercises']); queryClient.invalidateQueries(['exercises-list']); setEditingId(null) } },
  )

  const toggleActiveMut = useMutation(
    async ({ id, isActive }: { id: number; isActive: boolean }) => {
      await api.patch(`/admin/exercises/${id}`, { isActive })
    },
    { onSuccess: () => { queryClient.invalidateQueries(['admin-exercises']); queryClient.invalidateQueries(['exercises-list']) } },
  )

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Упражнения</h1>
      </header>

      <div className="max-w-3xl mx-auto px-6 py-6 space-y-6">
        {/* Add exercise */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <h2 className="text-base font-semibold text-neutral-900 mb-4">Добавить упражнение</h2>
          <div className="flex items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Название упражнения</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Например: Берпи"
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim()) createMut.mutate() }}
              />
            </div>
            <button
              onClick={() => createMut.mutate()}
              disabled={!newName.trim() || createMut.isLoading}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition shrink-0 disabled:opacity-50"
            >
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
              Добавить
            </button>
          </div>
          {createMut.isError && <p className="mt-2 text-sm text-red-600">Ошибка. Возможно, такое упражнение уже существует.</p>}
        </div>

        {/* Exercises list */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200">
            <h2 className="text-base font-semibold text-neutral-900">Список упражнений</h2>
          </div>
          {isLoading && <div className="px-5 py-8 text-center text-neutral-500">Загрузка...</div>}
          <ul className="divide-y divide-neutral-200">
            {data?.items.map((ex) => (
              <li key={ex.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-neutral-50 transition">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-primary-600/10 flex items-center justify-center">
                    <svg className="h-4 w-4 text-primary-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" /></svg>
                  </div>
                  <div>
                    {editingId === ex.id ? (
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        onKeyDown={(e) => { if (e.key === 'Enter') updateMut.mutate({ id: ex.id, name: editName }); if (e.key === 'Escape') setEditingId(null) }}
                        autoFocus
                      />
                    ) : (
                      <p className="text-sm font-medium text-neutral-900">{ex.name}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => toggleActiveMut.mutate({ id: ex.id, isActive: !ex.isActive })}
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium cursor-pointer transition ${
                      ex.isActive ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                    }`}
                  >
                    {ex.isActive ? 'Активно' : 'Неактивно'}
                  </button>
                  {editingId === ex.id ? (
                    <>
                      <button onClick={() => updateMut.mutate({ id: ex.id, name: editName })} className="h-8 w-8 rounded-lg flex items-center justify-center text-emerald-600 hover:bg-emerald-50 transition" title="Сохранить">
                        <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                      </button>
                      <button onClick={() => setEditingId(null)} className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 transition" title="Отмена">
                        <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                      </button>
                    </>
                  ) : (
                    <button onClick={() => { setEditingId(ex.id); setEditName(ex.name) }} className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 transition" title="Редактировать">
                      <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" /></svg>
                    </button>
                  )}
                </div>
              </li>
            ))}
            {data && data.items.length === 0 && (
              <li className="px-5 py-8 text-center text-neutral-500">Упражнений пока нет</li>
            )}
          </ul>
        </div>
      </div>
    </>
  )
}
