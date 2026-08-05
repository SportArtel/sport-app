import { useState } from 'react'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { ProgressChart, AllProgressChart, LevelsChart, TournamentsChart, StatTile } from '@/components/charts/Charts'
import WorkoutDiary from '@/components/WorkoutDiary'
import type { ExerciseStats, StatsExercise } from '@/types'

function shortDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export default function StatsPage() {
  const { user } = useAuth()
  const [exerciseId, setExerciseId] = useState<number | null>(null)
  // Кого показывать в личном графике. null — «меня», если я выступал.
  const [personId, setPersonId] = useState<number | null>(null)

  const { data: exercises } = useQuery<{ items: StatsExercise[] }>(
    ['stats-exercises'],
    async () => (await api.get('/stats/exercises')).data,
    { onSuccess: (d) => { if (exerciseId === null && d.items.length > 0) setExerciseId(d.items[0].id) } },
  )

  const { data: stats, isLoading } = useQuery<ExerciseStats>(
    ['stats', exerciseId],
    async () => (await api.get('/stats', { params: { exerciseId } })).data,
    { enabled: exerciseId !== null },
  )

  const items = exercises?.items ?? []

  // При смене упражнения выбранный человек может в нём не выступать — тогда возвращаемся к себе.
  const selectedId = (() => {
    if (!stats) return null
    const candidates = [personId, user?.id, stats.series[0]?.userId]
    return candidates.find((id) => id != null && stats.series.some((s) => s.userId === id)) ?? null
  })()

  const person = stats?.series.find((s) => s.userId === selectedId) ?? null
  const personLevel = stats?.levels.find((l) => l.userId === selectedId) ?? null
  const isMe = selectedId === user?.id

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">Статистика</h1>
      <p className="text-sm text-neutral-600 mb-5">
        Уровень — среднее последних пяти результатов, тот же, по которому считаются турниры.
      </p>

      {/* Фильтр в одну строку над графиками */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {items.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => setExerciseId(ex.id)}
              className={`inline-flex items-center gap-2 h-9 px-3.5 text-sm font-medium rounded-lg border transition ${
                exerciseId === ex.id
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              {ex.name}
              <span className={exerciseId === ex.id ? 'text-white/70' : 'text-neutral-400'}>{ex.results}</span>
            </button>
          ))}
        </div>
      )}

      {items.length === 0 && !isLoading && (
        <p className="text-sm text-neutral-500 text-center py-10">
          Статистика появится, когда завершится первый турнир.
        </p>
      )}

      {stats && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatTile label="Турниров" value={String(stats.totals.tournaments)} />
            <StatTile label="Участников" value={String(stats.totals.participants)} />
            <StatTile label="Всего повторений" value={stats.totals.totalReps.toLocaleString('ru-RU')} />
            <StatTile
              label="Рекорд"
              value={stats.totals.record ? String(stats.totals.record.reps) : '—'}
              sub={stats.totals.record?.displayName}
            />
          </div>

          {stats.series.length > 0 && (
            <AllProgressChart
              title="Все участники"
              hint="Выберите человека — линия выделится, а под графиком откроется его личный прогресс."
              series={stats.series}
              labels={stats.tournaments.map((t) => shortDate(t.finishedAt))}
              meId={user?.id}
              selected={selectedId}
              onSelect={setPersonId}
            />
          )}

          {person && personLevel ? (
            <ProgressChart
              title={isMe ? 'Мой прогресс' : `Прогресс: ${person.displayName}`}
              hint={
                personLevel.inScoring
                  ? `Пунктир — текущий уровень ${personLevel.level.toFixed(2)}. Лучший результат: ${personLevel.best}, замеров: ${personLevel.resultsCount}.`
                  : `Пунктир — текущий уровень ${personLevel.level.toFixed(2)}. Ещё ${stats.calibrationTournaments - personLevel.resultsCount} турнир(а) до конца калибровки.`
              }
              level={personLevel.level}
              points={person.points.map((p) => ({
                label: shortDate(stats.tournaments[p.index]?.finishedAt ?? null),
                value: p.reps,
                title: stats.tournaments[p.index]?.title ?? '',
              }))}
            />
          ) : (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
              <h2 className="text-base font-semibold text-neutral-900">Мой прогресс</h2>
              <p className="mt-1 text-sm text-neutral-600">
                Здесь появится ваш график, как только вы отправите первый результат по этому упражнению.
              </p>
            </div>
          )}

          <WorkoutDiary exerciseId={stats.exercise.id} exerciseName={stats.exercise.name} />

          <LevelsChart
            title="Уровни участников"
            hint="Среднее последних пяти результатов каждого. У кого меньше трёх замеров — ещё калибруется."
            rows={stats.levels}
            meId={user?.id}
          />

          <TournamentsChart
            title="Сколько человек участвовало"
            hint="По завершённым турнирам, от старых к новым."
            unit="чел."
            bars={stats.tournaments.map((t) => ({
              id: t.id,
              label: shortDate(t.finishedAt),
              title: t.title,
              value: t.participants,
              extra: `${t.totalReps} повторений всего`,
            }))}
          />
        </div>
      )}
    </MainLayout>
  )
}
