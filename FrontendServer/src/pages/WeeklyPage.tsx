import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import WeekDeadline from '@/components/WeekDeadline'
import type { Exercise, PaginatedResponse, WeeklyStandings, WeeklyEntry, ClubStanding, TeamStanding } from '@/types'
import { unitLabel } from '@/types'

/**
 * Соревнование недели. Не создаётся администратором — неделя есть всегда, а результат
 * недели складывается сам из лучших подходов участников.
 *
 * Таблиц две, потому что одна не может быть честной для всех сразу: в «Абсолюте» выигрывает
 * самый сильный, в «Прогрессе» — тот, кто сильнее превзошёл свой обычный уровень.
 */
function Table({ rows, mode, meId }: { rows: WeeklyEntry[]; mode: 'absolute' | 'progress'; meId?: number }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-neutral-500 py-6 text-center">
        {mode === 'absolute'
          ? 'На этой неделе ещё никто не записал подход.'
          : 'Пока ни у кого нет истории прошлых недель — уровень не определён.'}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[26rem]">
        <thead>
          <tr className="border-b border-neutral-200 text-xs text-neutral-500">
            <th className="text-left font-medium px-3 py-2 w-8">#</th>
            <th className="text-left font-medium px-3 py-2">Участник</th>
            <th className="text-right font-medium px-3 py-2">
              {mode === 'absolute' ? 'Лучший подход' : 'Прирост'}
            </th>
            <th className="text-right font-medium px-3 py-2 hidden sm:table-cell">
              {mode === 'absolute' ? 'Подходов' : 'Уровень'}
            </th>
            <th className="text-right font-medium px-3 py-2">Команда</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((e, i) => (
            <tr key={e.userId} className={e.userId === meId ? 'bg-primary-50/60' : undefined}>
              <td className="px-3 py-2 text-neutral-500 tabular-nums">{i + 1}</td>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={e.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(e.displayName)}&background=6b7280&color=fff&size=32`}
                    alt="" className="h-7 w-7 rounded-full object-cover flex-shrink-0"
                  />
                  <span className="text-neutral-900">{e.displayName}</span>
                  {e.userId === meId && <span className="text-xs text-neutral-400">вы</span>}
                </div>
              </td>
              <td className="px-3 py-2 text-right tabular-nums font-medium text-neutral-900">
                {mode === 'absolute'
                  ? e.best
                  : (e.gain ?? 0) > 0 ? `+${e.gain?.toFixed(2)}` : e.gain?.toFixed(2)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-neutral-500 hidden sm:table-cell">
                {mode === 'absolute'
                  ? e.sets
                  : e.level?.toFixed(2) ?? '—'}
              </td>
              <td className="px-3 py-2 text-right">
                {e.team !== null && (
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                    e.team === 0 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                  }`}>
                    {e.team === 0 ? 'Синие' : 'Красные'}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Табло двух команд. В «Абсолюте» показываем сумму и фору раздельно — складывать их в одну
 * цифру можно, но тогда пропадает видно, откуда взялся перевес. В «Прогрессе» команды
 * сравниваются средним приростом, потому что состав может отличаться на человека.
 */
function TeamsScoreboard({ teams, mode }: { teams: TeamStanding[]; mode: 'absolute' | 'progress' }) {
  if (teams.length !== 2 || teams.every((t) => t.members === 0)) return null
  const [a, b] = teams
  const scoreOf = (t: TeamStanding) => (mode === 'absolute' ? t.total + t.handicap : t.avgGain)
  const leader = scoreOf(a) === scoreOf(b) ? null : scoreOf(a) > scoreOf(b) ? 0 : 1
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

  return (
    <div className="mb-4">
      <div className="flex rounded-xl overflow-hidden border border-neutral-200 shadow-sm">
        {teams.map((t, i) => (
          <div key={t.team} className={`flex-1 px-4 py-4 text-center text-white ${i === 0 ? 'bg-blue-600' : 'bg-red-600'}`}>
            <div className="text-xs font-medium opacity-80">{t.name}</div>
            <div className="mt-0.5 text-3xl font-bold tabular-nums">
              {mode === 'absolute' ? fmt(t.total + t.handicap) : (t.avgGain > 0 ? `+${fmt(t.avgGain)}` : fmt(t.avgGain))}
            </div>
            <div className="text-xs opacity-75 mt-1">
              {mode === 'absolute'
                ? (t.handicap > 0 ? `${t.total} + ${fmt(t.handicap)} форы` : `${t.total} повторений`)
                : `в счёте ${t.counted} из ${t.members}`}
            </div>
            {leader === i && <div className="mt-1.5 text-xs font-semibold">ведёт</div>}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        {mode === 'absolute'
          ? 'Составы собираются автоматически при первом подходе недели и по ходу не меняются. Разница в силе составов компенсируется форой.'
          : 'Команды сравниваются средним приростом, а не суммой: иначе побеждала бы та, где больше зачётных участников.'}
      </p>
    </div>
  )
}

function ClubsTable({ rows }: { rows: ClubStanding[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-neutral-500 py-6 text-center">
        На этой неделе никто из выступавших не состоит в клубе.
      </p>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[26rem]">
        <thead>
          <tr className="border-b border-neutral-200 text-xs text-neutral-500">
            <th className="text-left font-medium px-3 py-2 w-8">#</th>
            <th className="text-left font-medium px-3 py-2">Клуб</th>
            <th className="text-right font-medium px-3 py-2">Средний прирост</th>
            <th className="text-right font-medium px-3 py-2 hidden sm:table-cell">Участников</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((c, i) => (
            <tr key={c.clubId}>
              <td className="px-3 py-2 text-neutral-500 tabular-nums">{i + 1}</td>
              <td className="px-3 py-2 text-neutral-900">{c.name}</td>
              <td className="px-3 py-2 text-right tabular-nums font-medium text-neutral-900">
                {c.counted > 0 ? (c.avgGain > 0 ? `+${c.avgGain.toFixed(2)}` : c.avgGain.toFixed(2)) : '—'}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-neutral-500 hidden sm:table-cell">
                {c.members}
                {c.counted < c.members && (
                  <span className="text-neutral-400"> (в счёте {c.counted})</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function WeeklyPage() {
  const { user } = useAuth()
  const [exerciseId, setExerciseId] = useState<number | null>(null)
  const [offset, setOffset] = useState(0)
  const [tab, setTab] = useState<'absolute' | 'progress' | 'clubs'>('absolute')

  const { data: exercises } = useQuery<PaginatedResponse<Exercise>>(
    ['exercises', 'active'],
    async () => (await api.get('/exercises', { params: { limit: 100 } })).data,
    {
      onSuccess: (d) => {
        if (exerciseId !== null) return
        const items = d.items.filter((e) => e.isActive)
        const saved = Number(localStorage.getItem('lastExerciseId'))
        setExerciseId((items.find((e) => e.id === saved) ?? items[0])?.id ?? null)
      },
    },
  )

  const { data } = useQuery<WeeklyStandings>(
    ['weekly', exerciseId, offset],
    async () => (await api.get('/stats/weekly', { params: { exerciseId, offset } })).data,
    { enabled: exerciseId !== null },
  )

  const items = (exercises?.items ?? []).filter((e) => e.isActive)

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">
        Соревнование недели
      </h1>
      <p className="text-sm text-neutral-600 mb-5">
        Записываться никуда не нужно: в зачёт автоматически идёт ваш лучший подход за неделю.
      </p>

      {items.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {items.map((ex) => (
            <button
              key={ex.id} type="button" onClick={() => setExerciseId(ex.id)}
              className={`h-9 px-3.5 text-sm font-medium rounded-lg border transition ${
                exerciseId === ex.id
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              {ex.name}
            </button>
          ))}
        </div>
      )}

      {data && (
        <>
          <div className="flex items-center justify-between gap-3 mb-4">
            <button type="button" onClick={() => setOffset((o) => o - 1)}
                    className="h-9 px-3 text-sm rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 transition">
              ← Раньше
            </button>
            <div className="text-center">
              <div className="text-sm font-semibold text-neutral-900">{data.week.label}</div>
              <div className="text-xs text-neutral-500">
                {data.week.isCurrent ? 'идёт сейчас' : 'завершена'}
              </div>
            </div>
            <button type="button" onClick={() => setOffset((o) => Math.min(o + 1, 0))} disabled={offset >= 0}
                    className="h-9 px-3 text-sm rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 transition disabled:opacity-40">
              Позже →
            </button>
          </div>

          {data.week.isCurrent && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 mb-4">
              <WeekDeadline endsAt={data.week.endsAt} />
            </div>
          )}

          <div className="flex border-b border-neutral-200 mb-3">
            {([['absolute', 'Абсолют'], ['progress', 'Прогресс'], ['clubs', 'Клубы']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)}
                      className={`px-5 pb-2.5 pt-1 text-sm font-medium border-b-2 transition ${
                        tab === id ? 'border-primary-600 text-primary-600' : 'border-transparent text-neutral-500 hover:text-neutral-900'
                      }`}>
                {label}
              </button>
            ))}
          </div>

          <p className="text-xs text-neutral-500 mb-3">
            {tab === 'absolute'
              ? `По результату лучшего подхода (${unitLabel(data.exercise.measurement, 'long')}). Здесь выигрывает самый сильный.`
              : tab === 'progress'
              ? `По превышению своего обычного уровня — среднего из лучших результатов прошлых недель. Здесь у новичка те же шансы, что у ветерана. Нужно минимум ${data.calibrationWeeks} недели истории.`
              : 'Место клуба — по среднему приросту его участников, а не по сумме: иначе большой клуб выигрывал бы численностью, а не тем, как занимались люди.'}
          </p>

          {tab !== 'clubs' && <TeamsScoreboard teams={data.teams} mode={tab} />}

          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            {tab === 'clubs'
              ? <ClubsTable rows={data.clubs} />
              : <Table rows={tab === 'absolute' ? data.absolute : data.progress} mode={tab} meId={user?.id} />}
          </div>

          <p className="mt-4 text-xs text-neutral-500">
            Нет вашего результата? Запишите подход на странице{' '}
            <Link to="/log" className="text-primary-600 hover:underline">Записать</Link>.
          </p>
        </>
      )}
    </MainLayout>
  )
}
