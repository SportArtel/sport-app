import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import { DiaryChart, StatTile } from '@/components/charts/Charts'
import type { WorkoutLog } from '@/types'

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Дневник тренировок: записывать результат можно каждый день, независимо от турниров.
 * На турнирный уровень эти записи не влияют — об этом прямо сказано в подсказке,
 * иначе люди решат, что «накрутили дневник — испортили себе уровень».
 */
export default function WorkoutDiary({ exerciseId, exerciseName }: { exerciseId: number; exerciseName: string }) {
  const qc = useQueryClient()
  const [reps, setReps] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data } = useQuery<WorkoutLog>(
    ['workouts', exerciseId],
    async () => (await api.get('/me/workouts', { params: { exerciseId, days: 180 } })).data,
    { enabled: !!exerciseId },
  )

  const save = useMutation(
    async () => api.put('/me/workouts', {
      exerciseId,
      performedOn: date,
      repetitions: Number(reps),
      note: note.trim() || undefined,
    }),
    {
      onSuccess: () => {
        setReps(''); setNote(''); setError(null)
        qc.invalidateQueries(['workouts', exerciseId])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось сохранить запись'),
    },
  )

  const remove = useMutation(
    async (id: number) => api.delete(`/me/workouts/${id}`),
    { onSuccess: () => qc.invalidateQueries(['workouts', exerciseId]) },
  )

  const items = data?.items ?? []
  const totals = data?.totals

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!reps || Number(reps) < 0) { setError('Введите количество повторений'); return }
    save.mutate()
  }

  const existingForDate = items.find((i) => i.performedOn === date)

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
        <h2 className="text-base font-semibold text-neutral-900">Дневник тренировок</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Записывайте, сколько сделали в обычный день — {exerciseName.toLowerCase()}, без турнира и видео.
        </p>
        <p className="mt-1 text-xs text-neutral-500">
          На турнирный уровень эти записи не влияют: их никто не проверяет, поэтому уровень
          по-прежнему считается только по результатам турниров.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">Дата</label>
            <input
              type="date" value={date} max={today()}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 rounded-lg border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">Повторений</label>
            <input
              type="number" min={0} value={reps}
              onChange={(e) => setReps(e.target.value)}
              placeholder="18"
              className="h-10 w-28 rounded-lg border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div className="space-y-1.5 flex-1 min-w-[10rem]">
            <label className="block text-xs font-medium text-neutral-700">Заметка (необязательно)</label>
            <input
              type="text" value={note} maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              placeholder="3 подхода, тяжело шло"
              className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={save.isLoading}
            className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50"
          >
            {existingForDate ? 'Обновить' : 'Записать'}
          </button>
        </div>

        {existingForDate && (
          <p className="mt-2 text-xs text-amber-600">
            За {new Date(date).toLocaleDateString('ru-RU')} уже записано {existingForDate.repetitions} — отправка заменит запись.
          </p>
        )}
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </form>

      {items.length > 0 && totals && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatTile label="Тренировок за полгода" value={String(totals.entries)} />
            <StatTile label="Лучший день" value={totals.best !== null ? String(totals.best) : '—'} />
            <StatTile label="В среднем за тренировку" value={totals.average !== null ? totals.average.toFixed(2) : '—'} />
            <StatTile label="Всего повторений" value={totals.total.toLocaleString('ru-RU')} />
          </div>

          <DiaryChart
            title="Мои тренировки"
            hint="По календарным дням за последние полгода. Пропуски видны как разрывы."
            days={items.map((i) => ({ date: i.performedOn, reps: i.repetitions, note: i.note }))}
            onDelete={(d) => {
              const entry = items.find((i) => i.performedOn === d)
              if (entry && confirm('Удалить запись?')) remove.mutate(entry.id)
            }}
          />
        </>
      )}
    </div>
  )
}
