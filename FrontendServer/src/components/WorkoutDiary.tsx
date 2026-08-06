import { useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import { DiaryChart, StatTile } from '@/components/charts/Charts'
import WeekDeadline, { weekTimeLeft } from '@/components/WeekDeadline'
import type { WorkoutLog, Measurement } from '@/types'
import { unitLabel } from '@/types'
import { compressVideo, canCompressVideo, formatSize } from '@/lib/videoCompress'

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Подходы участника. Каждый подход — отдельная запись со своим видео: за день их может быть
 * сколько угодно (18, потом 16, потом 15).
 *
 * В зачёт недели идёт лучший подход, поэтому записывать всё подряд безопасно — лишние лёгкие
 * подходы недельный максимум не уменьшают. Это прямо написано в интерфейсе, иначе люди будут
 * бояться «испортить себе статистику» и перестанут записывать.
 */
export default function WorkoutDiary({ exerciseId, exerciseName, measurement }: { exerciseId: number; exerciseName: string; measurement?: Measurement }) {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [reps, setReps] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [video, setVideo] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Сжатие идёт в реальном времени, поэтому у него свой индикатор: без него человек не
  // понимает, почему кнопка не нажимается, и жмёт её ещё раз.
  const [squeeze, setSqueeze] = useState<number | null>(null)
  const [videoInfo, setVideoInfo] = useState<{ saved: number; reason?: string } | null>(null)

  const { data } = useQuery<WorkoutLog>(
    ['workouts', exerciseId],
    async () => (await api.get('/me/workouts', { params: { exerciseId, days: 180 } })).data,
    { enabled: !!exerciseId },
  )

  const save = useMutation(
    async () => {
      const form = new FormData()
      form.append('exerciseId', String(exerciseId))
      form.append('repetitions', reps)
      form.append('performedOn', date)
      if (note.trim()) form.append('note', note.trim())
      form.append('video', video!, video!.name)
      setProgress(0)
      await api.post('/me/workouts', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => { if (e.total) setProgress(Math.round((e.loaded / e.total) * 100)) },
      })
    },
    {
      onSuccess: () => {
        setReps(''); setNote(''); setVideo(null); setError(null)
        if (fileRef.current) fileRef.current.value = ''
        qc.invalidateQueries(['workouts', exerciseId])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось сохранить подход'),
      onSettled: () => setProgress(null),
    },
  )

  const remove = useMutation(
    async (id: number) => api.delete(`/me/workouts/${id}`),
    { onSuccess: () => qc.invalidateQueries(['workouts', exerciseId]) },
  )

  const days = data?.days ?? []
  const totals = data?.totals
  const week = data?.currentWeek

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!reps || Number(reps) < 0) { setError('Введите количество повторений'); return }
    if (!video) { setError('К подходу нужно приложить видео'); return }
    save.mutate()
  }

  const busy = save.isLoading || progress !== null || squeeze !== null

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
        <h2 className="text-base font-semibold text-neutral-900">Записать подход</h2>
        <p className="mt-1 text-sm text-neutral-600">
          {exerciseName}. {measurement === 'MINUTES' ? 'Занятий' : 'Подходов'} в день сколько угодно —
          каждое со своим видео. Результат в {unitLabel(measurement, 'long')}.
        </p>

        {week && (
          <div className="mt-3 rounded-lg bg-neutral-50 border border-neutral-200 px-3 py-2.5">
            <p className="text-sm text-neutral-700">
              В зачёт недели идёт <span className="font-medium">лучший подход</span>.
              {week.best !== null
                ? <> Сейчас это <span className="font-medium">{week.best}</span> (подходов за неделю: {week.sets}).</>
                : ' На этой неделе подходов ещё нет.'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Записывать можно всё подряд: слабые подходы максимум не понижают и статистику не портят.
            </p>
            <WeekDeadline endsAt={week.endsAt} className="mt-1.5 text-xs text-neutral-500" />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">Дата</label>
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)}
                   className="h-10 rounded-lg border border-neutral-200 px-3 text-sm" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">
              {measurement === 'MINUTES' ? 'Минут' : 'Повторений'}
            </label>
            {/* Подсказка намеренно скромная: цифра в пустом поле читается как ожидаемая
                норма, и новичку незачем сравнивать себя с ней прямо на входе. */}
            <input type="number" min={0} value={reps} onChange={(e) => setReps(e.target.value)} placeholder="8"
                   className="h-10 w-28 rounded-lg border border-neutral-200 px-3 text-sm" />
          </div>
          <div className="space-y-1.5 flex-1 min-w-[10rem]">
            <label className="block text-xs font-medium text-neutral-700">Заметка (необязательно)</label>
            <input type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)}
                   placeholder="второй подход, тяжело"
                   className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          <label className="block text-xs font-medium text-neutral-700">
            Видео <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => fileRef.current?.click()}
                    className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
              {video ? 'Заменить видео' : 'Выбрать видео'}
            </button>
            {video && squeeze === null && (
              <span className="text-xs text-neutral-500">
                {formatSize(video.size)}
                {videoInfo && videoInfo.saved > 0 && (
                  <span className="text-emerald-700">
                    {' '}· сжато, сэкономлено {formatSize(videoInfo.saved)}
                  </span>
                )}
                {videoInfo?.reason && (
                  <span className="text-neutral-400"> · отправим как есть: {videoInfo.reason}</span>
                )}
              </span>
            )}
            <input ref={fileRef} type="file" accept="video/*" className="hidden"
                   onChange={async (e) => {
                     const f = e.target.files?.[0]
                     if (!f) return
                     setError(null); setVideoInfo(null); setVideo(f)
                     if (!canCompressVideo()) return
                     setSqueeze(0)
                     const res = await compressVideo(f, setSqueeze)
                     setSqueeze(null)
                     setVideo(res.file)
                     setVideoInfo(res.compressed
                       ? { saved: res.originalSize - res.file.size }
                       : { saved: 0, reason: res.reason })
                   }} />
          </div>
        </div>

        {squeeze !== null && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-xs text-neutral-500">
              <span>Сжимаю видео на телефоне, чтобы не тратить ваш трафик…</span><span>{squeeze}%</span>
            </div>
            <div className="h-2 rounded-full bg-neutral-200 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${squeeze}%` }} />
            </div>
            <p className="text-xs text-neutral-400">
              Идёт в реальном времени — примерно столько же, сколько длится ролик.
            </p>
          </div>
        )}

        {progress !== null && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-xs text-neutral-500">
              <span>Загрузка и конвертация видео…</span><span>{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-neutral-200 overflow-hidden">
              <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

        <button type="submit" disabled={busy}
                className="mt-4 h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50">
          {busy ? 'Сохраняю…' : 'Записать подход'}
        </button>
      </form>

      {days.length > 0 && totals && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatTile label="Тренировок за полгода" value={String(totals.trainings)} sub={`подходов: ${totals.sets}`} />
            <StatTile label="Лучший подход" value={totals.best !== null ? String(totals.best) : '—'} />
            <StatTile label={`Всего ${unitLabel(measurement, 'long')}`} value={totals.volume.toLocaleString('ru-RU')} />
            <StatTile
              label="Лучшее за неделю"
              value={week?.best !== null && week?.best !== undefined ? String(week.best) : '—'}
              sub={week ? `идёт в зачёт, ${weekTimeLeft(week.endsAt)}` : 'идёт в зачёт'}
            />
          </div>

          <DiaryChart
            title="Мои тренировки"
            hint="Столбец — лучший подход дня. В подсказке все подходы за день и объём."
            days={days}
            onDeleteSet={(id) => { if (confirm('Удалить подход вместе с видео?')) remove.mutate(id) }}
          />
        </>
      )}
    </div>
  )
}
