import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import WeekDeadline from '@/components/WeekDeadline'
import VideoModal from '@/components/VideoModal'
import type { Exercise, PaginatedResponse, WeeklyStandings, WeeklyEntry, ClubStanding, TeamStanding, AssignmentStep } from '@/types'
import { unitLabel } from '@/types'

/**
 * Соревнование недели. Не создаётся администратором — неделя есть всегда, а результат
 * недели складывается сам из лучших подходов участников.
 *
 * Таблиц две, потому что одна не может быть честной для всех сразу: в «Абсолюте» выигрывает
 * самый сильный, в «Прогрессе» — тот, кто сильнее превзошёл свой обычный уровень.
 */
function Row({ e, mode, meId, side, onPlay }: {
  e: WeeklyEntry; mode: 'absolute' | 'progress'; meId?: number; side: 'left' | 'right'
  onPlay: (e: WeeklyEntry) => void
}) {
  const firstWeek = e.weeksCounted === 0
  const value = mode === 'absolute'
    ? String(e.best)
    // В первую неделю прирост нулевой по построению, и в счёт команды он не идёт: показываем
    // прочерк, иначе ноль читается как «стоял на месте».
    : firstWeek ? '—' : e.gain > 0 ? `+${e.gain.toFixed(2)}` : e.gain.toFixed(2)
  const tone = side === 'left' ? 'text-blue-700' : 'text-red-700'
  // Результат кликабелен, когда есть видео: цифра в таблице должна проверяться на месте,
  // иначе за ней приходится идти в ленту и искать нужный подход глазами.
  const score = e.videoUrl
    ? (
      <button type="button" onClick={() => onPlay(e)} title="Посмотреть видео"
              className={`text-sm font-semibold tabular-nums ${tone} underline decoration-dotted underline-offset-4 hover:opacity-70 transition`}>
        {value}
      </button>
    )
    : <span className={`text-sm font-semibold tabular-nums ${tone}`}>{value}</span>
  const name = (
    <div className="min-w-0">
      <div className={`text-sm font-medium truncate ${side === 'left' ? 'text-blue-700' : 'text-red-700'}`}>
        {e.displayName}{e.userId === meId && <span className="text-neutral-400"> — вы</span>}
      </div>
      <div className="text-xs text-neutral-500">
        {mode === 'absolute'
          ? `подходов ${e.sets}`
          : firstWeek
            ? `первая неделя · ${e.best} — с чем сравнивать, появится на следующей`
            : `уровень ${e.level.toFixed(2)}`}
      </div>
    </div>
  )
  const avatar = (
    <img
      src={e.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(e.displayName)}&background=${side === 'left' ? '2563eb' : 'dc2626'}&color=fff&size=36`}
      alt="" className={`h-9 w-9 rounded-full object-cover flex-shrink-0 ring-2 ${side === 'left' ? 'ring-blue-500' : 'ring-red-500'}`}
    />
  )

  return side === 'left' ? (
    <div className="flex items-center gap-2.5 px-3 py-2.5 border-r border-neutral-100">
      {avatar}{name}
      <div className="ml-auto">{score}</div>
    </div>
  ) : (
    <div className="flex items-center gap-2.5 px-3 py-2.5">
      <div>{score}</div>
      <div className="ml-auto flex items-center gap-2.5 min-w-0">
        <div className="text-right min-w-0">{name}</div>
        {avatar}
      </div>
    </div>
  )
}

/**
 * Участники разнесены по колонкам: слева синие, справа красные. Одним списком с колонкой
 * «команда» противостояние не читается — а именно оно тут главное.
 */
function Table({ rows, mode, meId, teams, empty, onPlay }: {
  rows: WeeklyEntry[]; mode: 'absolute' | 'progress'; meId?: number; teams: TeamStanding[]
  empty: string; onPlay: (e: WeeklyEntry) => void
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-neutral-500 py-6 text-center">{empty}</p>
  }

  const blue = rows.filter((r) => r.team === 0)
  const red  = rows.filter((r) => r.team === 1)
  const noTeam = rows.filter((r) => r.team === null)
  const lines = Math.max(blue.length, red.length)

  return (
    <div>
      <div className="grid grid-cols-2 text-xs text-neutral-500 border-b border-neutral-200">
        <div className="px-3 py-2 border-r border-neutral-100">
          {teams[0]?.name ?? 'Синие'} · {blue.length} чел.
        </div>
        <div className="px-3 py-2 text-right">
          {teams[1]?.name ?? 'Красные'} · {red.length} чел.
        </div>
      </div>

      <div className="divide-y divide-neutral-100">
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="grid grid-cols-2">
            {blue[i] ? <Row e={blue[i]} mode={mode} meId={meId} side="left" onPlay={onPlay} />
                     : <div className="border-r border-neutral-100" />}
            {red[i] ? <Row e={red[i]} mode={mode} meId={meId} side="right" onPlay={onPlay} /> : <div />}
          </div>
        ))}
      </div>

      {noTeam.length > 0 && (
        <div className="border-t border-neutral-200 px-3 py-2 text-xs text-neutral-500">
          Без команды: {noTeam.map((r) => r.displayName).join(', ')}
        </div>
      )}
    </div>
  )
}

/**
 * Табло двух команд. В «Абсолюте» показываем сумму и фору раздельно — складывать их в одну
 * цифру можно, но тогда пропадает видно, откуда взялся перевес. В «Прогрессе» команды
 * сравниваются средним приростом, потому что состав может отличаться на человека.
 */
function TeamsScoreboard({ teams, mode, entries, unit }: {
  teams: TeamStanding[]; mode: 'absolute' | 'progress'
  /** Нужны, чтобы разложить фору по людям: из чего сложилось ожидание каждой команды. */
  entries: WeeklyEntry[]
  unit: string
}) {
  const [showMath, setShowMath] = useState(false)
  if (teams.length !== 2 || teams.every((t) => t.members === 0)) return null
  const [a, b] = teams
  const scoreOf = (t: TeamStanding) => (mode === 'absolute' ? t.total + t.handicap : t.avgGain)
  const leader = scoreOf(a) === scoreOf(b) ? null : scoreOf(a) > scoreOf(b) ? 0 : 1
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
  const weaker = teams.find((t) => t.handicap > 0) ?? null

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
          : 'Свой состав, не такой как в «Абсолюте». Сравниваются средним приростом, а не суммой, поэтому форы здесь нет: ожидаемый прирост у всех одинаково нулевой, компенсировать нечего.'}
      </p>

      {/* Фора — единственное число на экране, которое человек не может проверить сам:
          остальные он видит своими глазами в таблице. Поэтому её расчёт показываем целиком,
          по людям, а не просим верить на слово. */}
      {mode === 'absolute' && (
        <div className="mt-1.5">
          <button
            type="button"
            onClick={() => setShowMath((v) => !v)}
            className="text-xs text-primary-600 hover:underline"
          >
            {showMath ? 'Скрыть расчёт форы' : 'Как посчитана фора'}
          </button>

          {showMath && (
            <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700 space-y-2.5">
              <p>
                Ожидание команды — сумма уровней её участников. Уровень это среднее лучших
                результатов за прошлые недели, а у того, кто выступает впервые, — его же
                сегодняшний результат.
              </p>

              {teams.map((t) => {
                const mine = entries.filter((e) => e.team === t.team)
                return (
                  <div key={t.team}>
                    <div className="font-medium text-neutral-900">
                      {t.name}: ожидание {fmt(t.expected)}
                    </div>
                    <ul className="mt-0.5 space-y-0.5">
                      {mine.map((e) => (
                        <li key={e.userId} className="flex justify-between gap-3">
                          <span className="truncate">
                            {e.displayName}
                            {e.weeksCounted === 0 && (
                              <span className="text-neutral-400"> · первая неделя</span>
                            )}
                          </span>
                          <span className="tabular-nums whitespace-nowrap">
                            уровень {fmt(e.level)} · показал {e.best} {unit}
                          </span>
                        </li>
                      ))}
                      {mine.length === 0 && <li className="text-neutral-400">пока никого</li>}
                    </ul>
                  </div>
                )
              })}

              <p>
                {weaker
                  ? <>
                      Разница ожиданий {fmt(Math.abs(a.expected - b.expected))} отдаётся более
                      слабому составу — это {weaker.name}. Итог: {teams.map((t, i) => (
                        <span key={t.team}>
                          {i > 0 && ', '}
                          {t.name} {t.handicap > 0 ? `${t.total} + ${fmt(t.handicap)} = ` : ''}
                          <b>{fmt(t.total + t.handicap)}</b>
                        </span>
                      ))}.
                    </>
                  : 'Составы равны по ожиданию, поэтому форы нет.'}
              </p>

              <p className="text-neutral-500">
                Смысл форы: соревнование должно быть про то, кто превзошёл свой уровень, а не
                про то, кому достался состав посильнее. Кто выступает впервые, на фору не
                влияет — его ожидание равно его же результату.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Как собрались команды.
 *
 * Автоматическое деление — единственное на странице, чего человек не выбирал сам, и потому
 * единственное, что вызывает вопрос «почему я здесь». Показываем расчёт по шагам: кто пришёл,
 * каким числом его посчитали, что было на весах в тот момент и какое правило решило.
 *
 * Числа тут — оценки силы, а не результаты. Их легко перепутать, поэтому результат недели
 * в этой таблице не показывается вовсе: он рядом, в основной.
 */
function AssignmentLog({ steps, teams, unit }: {
  steps: AssignmentStep[]; teams: TeamStanding[]; unit: string
}) {
  const [open, setOpen] = useState(false)
  if (steps.length === 0) return null

  const name = (t: number) => teams[t]?.name ?? (t === 0 ? 'Синие' : 'Красные')
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
  const source: Record<AssignmentStep['estimateFrom'], string> = {
    history: 'уровень по прошлым неделям',
    result:  'выступает впервые — считаем по его результату этой недели',
    median:  'выступает впервые и результата ещё нет — считаем как среднего из уже назначенных',
  }
  const why: Record<AssignmentStep['reason'], string> = {
    gap:   'перекос сил меньше',
    count: 'силы поровну — выровняли по числу людей',
    hash:  'разницы нет — решил жребий',
  }
  const mismatch = steps.some((s) => !s.matchesStored)

  return (
    <div className="mt-1.5">
      <button type="button" onClick={() => setOpen((v) => !v)}
              className="text-xs text-primary-600 hover:underline">
        {open ? 'Скрыть, как собрались команды' : 'Как собрались команды'}
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700 space-y-2.5">
          <p>
            Команду назначают в момент первого подхода недели, и дальше она не меняется —
            иначе можно было бы перебежать к тем, кто выигрывает. Каждый следующий участник
            уходит туда, где после его прихода разница сил окажется меньше.
          </p>

          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={s.userId} className="border-t border-neutral-200 pt-2 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-neutral-400 tabular-nums">{i + 1}.</span>
                  <span className="font-medium text-neutral-900">{s.displayName}</span>
                  <span className={s.team === 0 ? 'text-blue-700' : 'text-red-700'}>
                    → {name(s.team)}
                  </span>
                </div>
                <div className="mt-0.5 text-neutral-600">
                  Считаем за <b>{fmt(s.estimate)}</b> {unit} — {source[s.estimateFrom]}.
                </div>
                <div className="text-neutral-600">
                  {i === 0
                    ? 'Пришёл первым — сравнивать не с кем.'
                    : <>
                        На весах было: {name(0)} {fmt(s.sumBefore[0])} ({s.countBefore[0]} чел.),{' '}
                        {name(1)} {fmt(s.sumBefore[1])} ({s.countBefore[1]} чел.). {why[s.reason]}.
                      </>}
                </div>
              </li>
            ))}
          </ol>

          {mismatch && (
            <p className="text-amber-700">
              Часть шагов не сходится с записанным составом: правила менялись уже после
              деления, и пересчёт сегодня дал бы другой ответ. Команды при этом остаются
              теми, что были назначены.
            </p>
          )}
        </div>
      )}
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
                {c.counted > 0
                  ? (c.avgGain > 0 ? `+${c.avgGain.toFixed(2)}` : c.avgGain.toFixed(2))
                  : <span className="text-xs font-normal text-amber-700">идёт калибровка</span>}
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
  /**
   * Неделю можно открыть по ссылке: `?week=2026-W32&exercise=5`.
   *
   * Так на конкретную неделю ссылается разбор: смещением такую ссылку не сделать — через
   * неделю то же самое смещение указывало бы уже на другую. Ключ работает якорем, а листание
   * «раньше/позже» идёт смещением от него; без якоря первое же нажатие увело бы к неделе,
   * отсчитанной от сегодняшнего дня, а не к соседней.
   */
  const [params] = useSearchParams()
  const pinnedWeek = params.get('week')

  const [exerciseId, setExerciseId] = useState<number | null>(() => {
    const fromUrl = Number(params.get('exercise'))
    return fromUrl > 0 ? fromUrl : null
  })
  const [offset, setOffset] = useState(0)
  const [tab, setTab] = useState<'absolute' | 'progress' | 'clubs'>('absolute')
  const [playing, setPlaying] = useState<WeeklyEntry | null>(null)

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
    ['weekly', exerciseId, pinnedWeek, offset],
    async () => (await api.get('/stats/weekly', {
      params: { exerciseId, offset, ...(pinnedWeek ? { week: pinnedWeek } : {}) },
    })).data,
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
            {/* Дальше текущей недели ходить некуда — на ней сервер и останавливает. */}
            <button type="button" onClick={() => setOffset((o) => o + 1)} disabled={data.week.isCurrent}
                    className="h-9 px-3 text-sm rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 transition disabled:opacity-40">
              Позже →
            </button>
          </div>

          {/* Закрытая неделя — это уже разбор: из таблицы должен быть выход к тому, кому что
              вручили, иначе итог недели приходится собирать глазами. */}
          {!data.week.isCurrent && (
            <Link
              to={`/recap/${data.week.key}`}
              className="mb-4 flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
            >
              Разбор недели {data.week.label} →
            </Link>
          )}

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
              ? 'По превышению своего обычного уровня — среднего из лучших результатов прошлых недель. Здесь у новичка те же шансы, что у ветерана. Команды тут СВОИ, не такие как в «Абсолюте»: соревнования разные, и делить людей в них надо по-разному. Первая неделя человека сюда не попадает — прироста без прошлых недель не бывает.'
              : 'Место клуба — по среднему приросту его участников, а не по сумме: иначе большой клуб выигрывал бы численностью, а не тем, как занимались люди.'}
          </p>

          {tab !== 'clubs' && (
            <TeamsScoreboard
              teams={tab === 'absolute' ? data.teams : data.progressTeams}
              mode={tab}
              entries={tab === 'absolute' ? data.absolute : data.progress}
              unit={unitLabel(data.exercise.measurement)}
            />
          )}

          {tab !== 'clubs' && (
            <AssignmentLog
              steps={tab === 'absolute' ? data.assignment.absolute : data.assignment.progress}
              teams={tab === 'absolute' ? data.teams : data.progressTeams}
              unit={unitLabel(data.exercise.measurement)}
            />
          )}

          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            {tab === 'clubs'
              ? <ClubsTable rows={data.clubs} />
              : <Table
                  rows={tab === 'absolute' ? data.absolute : data.progress}
                  mode={tab} meId={user?.id}
                  teams={tab === 'absolute' ? data.teams : data.progressTeams}
                  onPlay={setPlaying}
                  empty="На этой неделе ещё никто не записал подход."
                />}
          </div>


          {playing?.videoUrl && (
            <VideoModal
              url={playing.videoUrl}
              title={playing.displayName}
              subtitle={`${data.exercise.name} · ${playing.best} ${unitLabel(data.exercise.measurement)} · зачёт недели`}
              onClose={() => setPlaying(null)}
            />
          )}

          <p className="mt-4 text-xs text-neutral-500">
            Нет вашего результата? Запишите подход на странице{' '}
            <Link to="/log" className="text-primary-600 hover:underline">Записать</Link>.
          </p>
        </>
      )}
    </MainLayout>
  )
}
