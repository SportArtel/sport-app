import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { api } from '@/lib/api'
import { MEDAL_ICON, awardIcon } from '@/lib/awards'
import type { PartMatch, RecapMedalist, WeekRecap } from '@/types'
import { unitLabel } from '@/types'

/**
 * Итоги закрывшейся недели — прямо на её границе в ленте.
 *
 * Почему на границе, а не отдельной закреплённой карточкой. Карточка сверху решает задачу
 * одного дня и создаёт вторую: до какого момента её держать. Граница недели решает обе сама.
 * В понедельник утром новых подходов ещё нет, и блок стоит на самом верху — ровно там, где
 * его и ждут. К среде над ним нарастают свежие подходы, и он опускается, оставаясь на своём
 * месте в истории: прокрутил ленту назад — прошёл через итоги каждой недели.
 *
 * Показывает то же, что и страница разбора, только коротко: это объявление, а не документ.
 * Данные берутся из того же ответа, поэтому разойтись с разбором они не могут.
 */

/** Строка пьедестала: значок, имя и то, чем медаль взята. */
function Line({ m, mode, unit }: { m: RecapMedalist; mode: 'absolute' | 'progress'; unit: string }) {
  const value = mode === 'absolute'
    ? `${m.best} ${unit}`
    : m.firstWeek ? `${m.best} ${unit}` : `${m.gain > 0 ? '+' : ''}${m.gain} к уровню`

  return (
    <li className="flex items-baseline gap-1.5 text-sm">
      <span>{MEDAL_ICON[m.type]}</span>
      <span className="text-neutral-900 truncate">{m.displayName}</span>
      <span className="text-neutral-500 whitespace-nowrap ml-auto tabular-nums">{value}</span>
    </li>
  )
}

/** Встреча частей клуба одной строкой: в объявлении нужен счёт, а разбор — по ссылке. */
function PartMatchLine({ m }: { m: PartMatch }) {
  const [a, b] = m.parts
  if (!a || !b) return null
  const score = (list: { partId: number; wins: number }[]) =>
    [a, b].map((p) => list.find((w) => w.partId === p.id)?.wins ?? 0).join(' : ')
  return (
    <div className="text-sm text-neutral-700">
      <div className="text-xs font-medium text-neutral-500">Части клуба «{m.clubName}»</div>
      <div>
        «{a.name}» — «{b.name}»: Абсолют <span className="tabular-nums">{score(m.absolute)}</span>
        {' · '}Прогресс <span className="tabular-nums">{score(m.progress)}</span>
      </div>
    </div>
  )
}

export default function WeekRecapBlock({ weekKey }: { weekKey: string }) {
  const { data } = useQuery<WeekRecap>(
    ['recap', weekKey],
    async () => (await api.get(`/recap/${weekKey}`)).data,
    { retry: false, staleTime: 5 * 60_000 },
  )

  // Пока грузится — не занимаем место заглушкой: блок вклинивается между подходами, и
  // прыгающая высота ленты раздражает сильнее, чем его позднее появление.
  if (!data || data.week.isCurrent || data.exercises.length === 0) return null

  const awarded = data.exercises.some(
    (e) => e.medals.absolute.length > 0 || e.medals.progress.length > 0 || e.cups.length > 0,
  )
  if (!awarded && data.partMatches.length === 0) return null

  return (
    <section className="rounded-xl border border-amber-200 bg-gradient-to-b from-amber-50 to-white shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-amber-200/70">
        <div className="text-sm font-semibold text-amber-900">
          Неделя {data.week.label} закрыта
        </div>
        <div className="text-xs text-amber-800/80">
          занимались {data.totals.participants} чел. · {data.totals.sets} подходов
        </div>
      </div>

      <div className="p-4 space-y-3">
        {data.exercises.map((ex) => {
          const unit = unitLabel(ex.exercise.measurement)
          return (
            <div key={ex.exercise.id}>
              {data.exercises.length > 1 && (
                <div className="text-xs font-medium text-neutral-500 mb-1.5">{ex.exercise.name}</div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {([['absolute', 'Сила'], ['progress', 'Прогресс']] as const).map(([mode, title]) => (
                  ex.medals[mode].length > 0 && (
                    <div key={mode}>
                      <div className="text-xs text-neutral-500 mb-1">{title}</div>
                      <ul className="space-y-0.5">
                        {ex.medals[mode].map((m) => (
                          <Line key={`${m.type}-${m.userId}`} m={m} mode={mode} unit={unit} />
                        ))}
                      </ul>
                    </div>
                  )
                ))}
              </div>

              {ex.cups.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {ex.cups.map((c) => (
                    <span key={c.category} className="text-sm text-neutral-700">
                      {awardIcon({ type: 'TEAM_CUP', category: c.category })} «{c.name}»
                      <span className="text-neutral-500 text-xs"> · {c.score}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        {data.partMatches.map((m) => <PartMatchLine key={m.clubId} m={m} />)}

        <Link
          to={`/recap/${data.week.key}`}
          className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 transition"
        >
          Разбор недели →
        </Link>
      </div>
    </section>
  )
}
