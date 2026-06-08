import { useState } from 'react'
import { useMutation, useQuery } from 'react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import type { Exercise, PaginatedResponse } from '@/types'

export default function AdminTournamentNewPage() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [exerciseId, setExerciseId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('10:00')
  const [submissionHours, setSubmissionHours] = useState(24)

  const { data: exercises } = useQuery<PaginatedResponse<Exercise>>(['exercises-list'], async () => {
    const res = await api.get('/exercises', { params: { limit: 100 } })
    return res.data
  })

  const createMut = useMutation(
    async () => {
      const startAt = new Date(`${startDate}T${startTime}:00`)
      const endAt = new Date(startAt.getTime() + submissionHours * 3600000)
      const res = await api.post('/tournaments', {
        title,
        description: description || undefined,
        exerciseId: parseInt(exerciseId, 10),
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        submissionOpenAt: startAt.toISOString(),
        submissionCloseAt: endAt.toISOString(),
        scoringMethod: 'SUM',
        teams: [{ name: 'Команда A' }, { name: 'Команда B' }],
      })
      return res.data
    },
    {
      onSuccess: () => router.push('/admin/tournaments'),
    },
  )

  const canSubmit = title.trim() && exerciseId && startDate

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center px-6">
        <div className="flex items-center gap-3">
          <Link href="/admin/tournaments" className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 transition">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </Link>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Создание турнира</h1>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-6 py-6">
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Название турнира</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Например: Весенний кубок отжиманий" className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Описание</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Расскажите о турнире..." className="min-h-[96px] w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Упражнение</label>
            <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500">
              <option value="">Выберите упражнение</option>
              {exercises?.items.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Дата начала</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Время начала</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Длительность окна сдачи результата (часы)</label>
            <input type="number" value={submissionHours} onChange={(e) => setSubmissionHours(parseInt(e.target.value, 10) || 24)} min={1} className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            <p className="text-xs text-neutral-500">Время, которое даётся участникам на сдачу результата после старта</p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200">
            <Link href="/admin/tournaments" className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">Отмена</Link>
            <button
              onClick={() => createMut.mutate()}
              disabled={!canSubmit || createMut.isLoading}
              className="inline-flex items-center justify-center h-10 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition disabled:opacity-50"
            >
              {createMut.isLoading ? 'Создание...' : 'Создать турнир'}
            </button>
          </div>

          {createMut.isError && (
            <p className="text-sm text-red-600">Ошибка при создании турнира. Проверьте данные.</p>
          )}
        </div>
      </div>
    </>
  )
}
