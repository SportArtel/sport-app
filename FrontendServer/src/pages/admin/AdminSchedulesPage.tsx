import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { Exercise, TournamentSchedule } from '@/types'

const WEEK_MINUTES = 7 * 24 * 60

/** Значение для <input type="datetime-local"> в местном времени браузера. */
function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })
}

function formatDuration(minutes: number): string {
  const days = Math.floor(minutes / (24 * 60))
  const hours = Math.round((minutes % (24 * 60)) / 60)
  if (days && hours) return `${days} дн. ${hours} ч.`
  if (days) return `${days} дн.`
  return `${hours} ч.`
}

export default function AdminSchedulesPage() {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: schedules } = useQuery<{ items: TournamentSchedule[] }>(
    ['admin-schedules'],
    async () => (await api.get('/admin/tournament-schedules')).data,
  )
  const { data: exercises } = useQuery<{ items: Exercise[] }>(
    ['exercises'],
    async () => (await api.get('/exercises', { params: { limit: 100 } })).data,
  )

  const invalidate = () => {
    qc.invalidateQueries(['admin-schedules'])
    qc.invalidateQueries(['admin-tournaments'])
  }

  const createMut = useMutation(
    async (body: Record<string, unknown>) => (await api.post('/admin/tournament-schedules', body)).data,
    {
      onSuccess: () => { setShowForm(false); setError(null); invalidate() },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось создать конвейер'),
    },
  )
  const toggleMut = useMutation(
    async ({ id, active }: { id: number; active: boolean }) =>
      api.post(`/admin/tournament-schedules/${id}/${active ? 'start' : 'stop'}`),
    { onSuccess: invalidate },
  )
  const runMut = useMutation(
    async (id: number) => (await api.post(`/admin/tournament-schedules/${id}/run-now`)).data,
    {
      onSuccess: (d: { created: { title: string }[] }) => {
        invalidate()
        setError(d.created.length ? null : 'Создавать нечего: следующий турнир ещё не наступил')
      },
    },
  )
  const deleteMut = useMutation(
    async (id: number) => api.delete(`/admin/tournament-schedules/${id}`),
    { onSuccess: invalidate },
  )

  const [form, setForm] = useState({
    title: 'Соревнования по подтягиваниям {период}',
    description: '',
    exerciseId: '',
    startAt: '',
    durationMinutes: String(WEEK_MINUTES - 61),
    intervalDays: '7',
    createAheadDays: '7',
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.exerciseId || !form.startAt) {
      setError('Укажите упражнение и дату первого старта')
      return
    }
    createMut.mutate({
      title:           form.title,
      description:     form.description || null,
      exerciseId:      Number(form.exerciseId),
      nextStartAt:     new Date(form.startAt).toISOString(),
      durationMinutes: Number(form.durationMinutes),
      intervalDays:    Number(form.intervalDays),
      createAheadDays: Number(form.createAheadDays),
    })
  }

  const items = schedules?.items ?? []

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-2">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Регулярные турниры</h1>
        <button
          type="button"
          onClick={() => { setShowForm((v) => !v); setError(null) }}
          className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition flex-shrink-0"
        >
          {showForm ? 'Отмена' : 'Новый конвейер'}
        </button>
      </div>
      <p className="text-sm text-neutral-600 mb-6">
        Конвейер сам создаёт следующий турнир заранее и продолжает это делать, пока вы его
        не остановите. Вручную создавать турниры каждую неделю больше не нужно.
      </p>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 mb-4 text-sm text-amber-800">{error}</div>
      )}

      {showForm && (
        <form onSubmit={submit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Название турниров</label>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
              />
              <p className="text-xs text-neutral-500">
                <code className="bg-neutral-100 px-1 rounded">{'{период}'}</code> подставит «10–16 августа»,{' '}
                <code className="bg-neutral-100 px-1 rounded">{'{дата}'}</code> — «10 августа».
              </p>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Описание</label>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Упражнение</label>
              <select
                value={form.exerciseId}
                onChange={(e) => setForm({ ...form, exerciseId: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm bg-white"
              >
                <option value="">Выберите…</option>
                {(exercises?.items ?? []).map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Старт первого турнира</label>
              <input
                type="datetime-local"
                value={form.startAt}
                onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Повтор, дней</label>
              <input
                type="number" min={1}
                value={form.intervalDays}
                onChange={(e) => setForm({ ...form, intervalDays: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Создавать за, дней</label>
              <input
                type="number" min={0}
                value={form.createAheadDays}
                onChange={(e) => setForm({ ...form, createAheadDays: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Длительность турнира</label>
              <select
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm bg-white"
              >
                <option value={String(WEEK_MINUTES - 61)}>Неделя (без часа)</option>
                <option value={String(WEEK_MINUTES)}>Ровно неделя</option>
                <option value={String(24 * 60 - 61)}>Сутки (без часа)</option>
                <option value={String(2 * 24 * 60)}>Двое суток</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={createMut.isLoading}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50"
          >
            Запустить конвейер
          </button>
        </form>
      )}

      {items.length === 0 && !showForm && (
        <p className="text-sm text-neutral-500 text-center py-8">Конвейеров пока нет</p>
      )}

      <div className="space-y-3">
        {items.map((s) => (
          <div key={s.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                    s.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-neutral-100 text-neutral-600'
                  }`}>
                    {s.isActive ? 'Работает' : 'Остановлен'}
                  </span>
                  <span className="text-xs text-neutral-500">{s.exerciseName}</span>
                </div>
                <p className="text-base font-semibold text-neutral-900 truncate">{s.nextTitle}</p>
                <p className="text-xs text-neutral-500 mt-0.5">шаблон: {s.title}</p>
              </div>
            </div>

            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm mb-4">
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-500">Следующий турнир</dt>
                <dd className="text-neutral-900 text-right">{formatDateTime(s.nextStartAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-500">Будет создан</dt>
                <dd className="text-neutral-900 text-right">{formatDateTime(s.nextCreateAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-500">Повтор</dt>
                <dd className="text-neutral-900 text-right">каждые {s.intervalDays} дн.</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-500">Длительность</dt>
                <dd className="text-neutral-900 text-right">{formatDuration(s.durationMinutes)}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => toggleMut.mutate({ id: s.id, active: !s.isActive })}
                disabled={toggleMut.isLoading}
                className={`inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg transition disabled:opacity-50 ${
                  s.isActive
                    ? 'bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50'
                    : 'bg-primary-600 text-white hover:bg-primary-700'
                }`}
              >
                {s.isActive ? 'Остановить' : 'Запустить'}
              </button>
              <button
                type="button"
                onClick={() => runMut.mutate(s.id)}
                disabled={runMut.isLoading}
                className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition disabled:opacity-50"
              >
                Создать сейчас
              </button>
              <button
                type="button"
                onClick={() => { if (confirm('Удалить конвейер? Созданные турниры останутся.')) deleteMut.mutate(s.id) }}
                className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg text-red-600 hover:bg-red-50 transition"
              >
                Удалить
              </button>
            </div>
          </div>
        ))}
      </div>

      {items.length > 0 && (
        <p className="mt-4 text-xs text-neutral-500">
          Турниры создаются планировщиком, он проверяет расписания раз в минуту. Кнопка «Создать
          сейчас» не ждёт срока и делает следующий турнир немедленно.
          {' '}Значение поля «Старт первого турнира» указывается в вашем местном времени
          {' '}({toLocalInput(new Date().toISOString()).slice(11)} сейчас).
        </p>
      )}
    </div>
  )
}
