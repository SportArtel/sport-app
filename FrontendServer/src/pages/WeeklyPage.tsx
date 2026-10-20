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
 *
 * Команды живут только в «Прогрессе». В «Абсолюте» их нет и быть не может: вклад человека
 * там равен его силе, а она отличается в разы, и никакое деление составов этого не уравняет.
 */
/** Строка командной таблицы. Команды бывают только в «Прогрессе», поэтому и счёт тут один. */
function Row({ e, meId, side, onPlay }: {
  e: WeeklyEntry; meId?: number; side: 'left' | 'right'
  onPlay: (e: WeeklyEntry) => void
}) {
  const value = e.gain > 0 ? `+${e.gain.toFixed(2)}` : e.gain.toFixed(2)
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
      <div className="text-xs text-neutral-500">уровень {e.level.toFixed(2)}</div>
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
function Table({ rows, meId, teams, onPlay }: {
  rows: WeeklyEntry[]; meId?: number; teams: TeamStanding[]
  onPlay: (e: WeeklyEntry) => void
}) {
  const blue = rows.filter((r) => r.team === 0)
  const red  = rows.filter((r) => r.team === 1)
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
            {blue[i] ? <Row e={blue[i]} meId={meId} side="left" onPlay={onPlay} />
                     : <div className="border-r border-neutral-100" />}
            {red[i] ? <Row e={red[i]} meId={meId} side="right" onPlay={onPlay} /> : <div />}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Таблица без команд — просто места сверху вниз.
 *
 * Так всегда выглядит «Абсолют»: там соревнуются люди, а не составы. И так же выглядит
 * «Прогресс» в неделю, когда зачётных участников слишком мало для команд.
 */
function RankedTable({ rows, mode, meId, empty, onPlay }: {
  rows: WeeklyEntry[]; mode: 'absolute' | 'progress'; meId?: number
  empty: string; onPlay: (e: WeeklyEntry) => void
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-neutral-500 py-6 text-center">{empty}</p>
  }

  const fmtGain = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2))

  return (
    <div className="divide-y divide-neutral-100">
      {rows.map((e, i) => {
        const firstWeek = e.weeksCounted === 0
        const value = mode === 'absolute' ? String(e.best) : firstWeek ? '—' : fmtGain(e.gain)
        return (
          <div key={e.userId} className="flex items-center gap-3 px-3 py-2.5">
            {/* Место — первое, что ищут глазами, поэтому и стоит первым. */}
            <div className={`w-6 text-sm tabular-nums text-center flex-shrink-0 ${
              i === 0 ? 'font-bold text-amber-600' : 'text-neutral-400'
            }`}>
              {i + 1}
            </div>
            <img
              src={e.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(e.displayName)}&background=525252&color=fff&size=36`}
              alt="" className="h-9 w-9 rounded-full object-cover flex-shrink-0 ring-2 ring-neutral-200"
            />
            <div className="min-w-0">
              <div className="text-sm font-medium text-neutral-900 truncate">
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
            <div className="ml-auto">
              {e.videoUrl
                ? (
                  <button type="button" onClick={() => onPlay(e)} title="Посмотреть видео"
                          className="text-sm font-semibold tabular-nums text-neutral-900 underline decoration-dotted underline-offset-4 hover:opacity-70 transition">
                    {value}
                  </button>
                )
                : <span className="text-sm font-semibold tabular-nums text-neutral-900">{value}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Табло двух команд «Прогресса».
 *
 * Счёт — средний прирост, а не сумма: иначе побеждала бы численность, и четверо, прибавившие
 * по одному повторению, обходили бы одного, прибавившего три. Форы здесь нет и не нужно —
 * ожидаемый прирост у всех одинаково нулевой, компенсировать нечего.
 */
function TeamsScoreboard({ teams }: { teams: TeamStanding[] }) {
  if (teams.length !== 2) return null
  const [a, b] = teams
  const leader = a.avgGain === b.avgGain ? null : a.avgGain > b.avgGain ? 0 : 1
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

  return (
    <div className="mb-4">
      <div className="flex rounded-xl overflow-hidden border border-neutral-200 shadow-sm">
        {teams.map((t, i) => (
          <div key={t.team} className={`flex-1 px-4 py-4 text-center text-white ${i === 0 ? 'bg-blue-600' : 'bg-red-600'}`}>
            <div className="text-xs font-medium opacity-80">{t.name}</div>
            <div className="mt-0.5 text-3xl font-bold tabular-nums">
              {t.avgGain > 0 ? `+${fmt(t.avgGain)}` : fmt(t.avgGain)}
            </div>
            <div className="text-xs opacity-75 mt-1">средний прирост · {t.members} чел.</div>
            {leader === i && <div className="mt-1.5 text-xs font-semibold">ведёт</div>}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Команды делятся автоматически по уровням, посчитанным до начала недели, — поэтому
        повлиять на свой состав нельзя ничем, и порядок, в котором люди записали подходы,
        на него не влияет. Счёт — средний прирост: ни сила состава, ни его численность
        преимущества не дают.
      </p>
    </div>
  )
}

/**
 * Почему команд нет.
 *
 * Пустое место себя не объясняет: человек видел табло на прошлой неделе и вправе спросить,
 * куда оно делось, — а «команд нет» без причины читается как поломка. Причин ровно две,
 * и обе про то, кого пускают в зачёт прироста.
 */
function NoTeamsNotice({ eligible, total, minimum }: {
  eligible: number; total: number; minimum: number
}) {
  return (
    <div className="mb-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="text-sm font-medium text-neutral-900">
        Команды на этой неделе не сформированы
      </div>
      <p className="mt-1 text-xs text-neutral-600">
        {eligible === 0
          ? <>
              В «Прогресс» пока никто не попадает: прирост считается от уровня — среднего
              за прошлые недели, — а прошлых недель по этому упражнению ещё ни у кого нет.
              Команды собираются от {minimum} участников с историей.
            </>
          : <>
              В зачёте {eligible} из {total}, а команды собираются от {minimum} участников.
              В «Прогресс» попадают со второй недели по упражнению: в первую прирост считать
              не от чего.
            </>}
      </p>
      <p className="mt-1.5 text-xs text-neutral-500">
        Порог нужен потому, что счёт команды — средний прирост её участников: по двоим он
        скачет вдвое сильнее, чем по четверым, и вдвоём это уже не команды, а дуэль —
        та же личная таблица, только другими словами.
      </p>
    </div>
  )
}

/**
 * Как собрались команды.
 *
 * Автоматическое деление — единственное на странице, чего человек не выбирал сам, и потому
 * единственное, что вызывает вопрос «почему я здесь». Показываем расчёт по шагам: кого куда
 * отправило, что было на весах в тот момент и какое правило решило.
 *
 * Числа тут — уровни, а не результаты недели. Их легко перепутать, поэтому результат в этой
 * таблице не показывается вовсе: он рядом, в основной.
 */
function AssignmentLog({ steps, teams, unit }: {
  steps: AssignmentStep[]; teams: TeamStanding[]; unit: string
}) {
  const [open, setOpen] = useState(false)
  if (steps.length === 0) return null

  const name = (t: number) => teams[t]?.name ?? (t === 0 ? 'Синие' : 'Красные')
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
  const why: Record<AssignmentStep['reason'], string> = {
    count: 'там меньше людей',
    gap:   'людей поровну — ушёл туда, где сумма уровней меньше',
    hash:  'разницы нет — решил жребий',
  }

  return (
    <div className="mt-1.5">
      <button type="button" onClick={() => setOpen((v) => !v)}
              className="text-xs text-primary-600 hover:underline">
        {open ? 'Скрыть, как собрались команды' : 'Как собрались команды'}
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700 space-y-2.5">
          <p>
            Делим по уровням, посчитанным <b>до</b> начала недели, — от сильного к слабому,
            каждого в ту команду, где меньше людей. Результаты этой недели в деление не входят
            вовсе, поэтому повлиять на свой состав нельзя, а расчёт можно повторить в любой
            момент и получить тот же ответ.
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
                  Уровень <b>{fmt(s.level)}</b> {unit}.
                </div>
                <div className="text-neutral-600">
                  {i === 0
                    ? 'Самый сильный — раскладку начинают с него.'
                    : <>
                        На весах было: {name(0)} {fmt(s.sumBefore[0])} ({s.countBefore[0]} чел.),{' '}
                        {name(1)} {fmt(s.sumBefore[1])} ({s.countBefore[1]} чел.). {why[s.reason]}.
                      </>}
                </div>
              </li>
            ))}
          </ol>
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
        // Выбор «Разного» на странице записи сюда не переносится: у него нет таблицы недели.
        const items = d.items.filter((e) => e.isActive && e.measurement !== 'FREE')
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

  // «Разное» вне зачёта — соревноваться в нём не в чем.
  const items = (exercises?.items ?? []).filter((e) => e.isActive && e.measurement !== 'FREE')
  // Сервер отдаёт команды, только если участников хватает на соревнование; пустой список —
  // это и есть ответ «команд на этой неделе нет».
  const hasTeams = data?.teams.length === 2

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
              ? `По результату лучшего подхода (${unitLabel(data.exercise.measurement, 'long')}). Здесь выигрывает самый сильный, и команд тут нет: вклад человека равен его силе, а она отличается в разы — делить составы поровну всё равно не получится.`
              : tab === 'progress'
              ? 'По превышению своего обычного уровня — среднего из лучших результатов прошлых недель. Здесь у новичка те же шансы, что у ветерана, и только здесь есть команды: ожидаемый прирост у всех одинаково нулевой, поэтому состав преимущества не даёт. Первая неделя человека сюда не попадает — прироста без прошлых недель не бывает.'
              : 'Место клуба — по среднему приросту его участников, а не по сумме: иначе большой клуб выигрывал бы численностью, а не тем, как занимались люди.'}
          </p>

          {/* Команды — только в «Прогрессе», и только когда их хватает на соревнование:
              двое — это дуэль, и «средний прирост» по одному человеку равен ему самому.
              Когда не хватило — говорим об этом прямо, а не оставляем пустое место. */}
          {tab === 'progress' && (hasTeams ? (
            <>
              <TeamsScoreboard teams={data.teams} />
              <AssignmentLog
                steps={data.assignment}
                teams={data.teams}
                unit={unitLabel(data.exercise.measurement)}
              />
            </>
          ) : data.absolute.length > 0 && (
            /* В пустую неделю объяснять нечего: там не то что команд — подходов ещё нет,
               и об этом говорит сама таблица. */
            <NoTeamsNotice
              eligible={data.progress.length}
              total={data.absolute.length}
              minimum={data.minTeamParticipants}
            />
          ))}

          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            {tab === 'clubs'
              ? <ClubsTable rows={data.clubs} />
              : tab === 'progress' && hasTeams
              ? <Table rows={data.progress} meId={user?.id} teams={data.teams} onPlay={setPlaying} />
              : <RankedTable
                  rows={tab === 'absolute' ? data.absolute : data.progress}
                  mode={tab} meId={user?.id} onPlay={setPlaying}
                  empty={tab === 'absolute'
                    ? 'На этой неделе ещё никто не записал подход.'
                    : 'Пока никого: в «Прогресс» попадают со второй недели, когда появляется с чем сравнивать.'}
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
