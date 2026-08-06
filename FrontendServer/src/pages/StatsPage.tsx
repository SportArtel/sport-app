import { useState } from 'react'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { ProgressChart, AllProgressChart, LevelsChart, BarsChart, StatTile } from '@/components/charts/Charts'
import type { ExerciseStats, StatsExercise } from '@/types'
import { unitLabel } from '@/types'

/**
 * Графики по упражнению.
 *
 * Ось — недели, а не турниры: турниров больше нет, и страница на них замерла бы навсегда.
 * История турниров при этом никуда не делась — она лежит в той же недельной шкале.
 *
 * В зачёт недели идёт только лучший подход, но остальные не пропадают: объём и число
 * подходов показаны отдельным графиком. Смешивать их с зачётной линией нельзя — тогда
 * человек с пятью подходами по 12 выглядел бы сильнее того, кто сделал один на 15.
 */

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
  const unit = unitLabel(stats?.exercise.measurement)
  const unitLong = unitLabel(stats?.exercise.measurement, 'long')

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">Статистика</h1>
      <p className="text-sm text-neutral-600 mb-5">
        По неделям. Уровень — среднее лучших результатов последних пяти недель, тот же,
        по которому считается «Прогресс».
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
              <span className={exerciseId === ex.id ? 'text-white/70' : 'text-neutral-400'}>{ex.records}</span>
            </button>
          ))}
        </div>
      )}

      {items.length === 0 && !isLoading && (
        <p className="text-sm text-neutral-500 text-center py-10">
          Статистика появится, когда кто-нибудь запишет первый подход.
        </p>
      )}

      {stats && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatTile label="Недель" value={String(stats.totals.weeks)} />
            <StatTile label="Участников" value={String(stats.totals.participants)} />
            <StatTile
              label={`Всего ${unitLong}`}
              value={stats.totals.totalReps.toLocaleString('ru-RU')}
              sub={`за ${stats.totals.totalSets.toLocaleString('ru-RU')} подх.`}
            />
            <StatTile
              label="Рекорд"
              value={stats.totals.record ? String(stats.totals.record.reps) : '—'}
              sub={stats.totals.record?.displayName}
            />
          </div>

          {stats.series.length > 0 && (
            <AllProgressChart
              title="Все участники"
              hint="Лучший результат каждой недели. Выберите человека — линия выделится, а под графиком откроется его личный прогресс."
              series={stats.series}
              labels={stats.weeks.map((w) => shortDate(w.from))}
              meId={user?.id}
              selected={selectedId}
              onSelect={setPersonId}
            />
          )}

          {person && personLevel ? (
            <>
              <ProgressChart
                title={isMe ? 'Мой прогресс' : `Прогресс: ${person.displayName}`}
                hint={
                  personLevel.inScoring
                    ? `Пунктир — текущий уровень ${personLevel.level.toFixed(2)}. Лучший результат: ${personLevel.best}, недель в истории: ${personLevel.resultsCount}.`
                    : `Пунктир — текущий уровень ${personLevel.level.toFixed(2)}. Идёт калибровка: ещё ${stats.calibrationWeeks - personLevel.resultsCount} недел(и), и результат начнёт учитываться в «Прогрессе».`
                }
                level={personLevel.level}
                points={person.points.map((p) => ({
                  label: shortDate(stats.weeks[p.index]?.from ?? null),
                  value: p.reps,
                  title: stats.weeks[p.index]?.label ?? '',
                }))}
              />

              <BarsChart
                title={isMe ? 'Моя нагрузка по неделям' : `Нагрузка: ${person.displayName}`}
                hint={`Весь объём за неделю, а не только зачётный подход. В соревновании считается лучший подход, но вырастает он именно отсюда.`}
                unit={unit}
                bars={person.points.map((p) => ({
                  id: p.index,
                  label: shortDate(stats.weeks[p.index]?.from ?? null),
                  title: stats.weeks[p.index]?.label ?? '',
                  value: p.volume,
                  extra: `подходов: ${p.sets} · лучший: ${p.reps}`,
                }))}
              />
            </>
          ) : (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
              <h2 className="text-base font-semibold text-neutral-900">Мой прогресс</h2>
              <p className="mt-1 text-sm text-neutral-600">
                Здесь появится ваш график, как только вы запишете первый подход по этому упражнению.
              </p>
            </div>
          )}

          <LevelsChart
            title="Уровни участников"
            hint="Среднее лучших результатов последних пяти недель. У кого меньше трёх недель — ещё калибруется."
            rows={stats.levels}
            meId={user?.id}
          />

          <BarsChart
            title="Сколько человек занималось"
            hint="По неделям, от старых к новым."
            unit="чел."
            bars={stats.weeks.map((w, i) => ({
              id: i,
              label: shortDate(w.from),
              title: w.label,
              value: w.participants,
              extra: `${w.totalReps} ${unitLong} за ${w.sets} подх.`,
            }))}
          />
        </div>
      )}
    </MainLayout>
  )
}
