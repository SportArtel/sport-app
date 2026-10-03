import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { PartScoreCard } from '@/components/ClubWeek'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { awardIcon, awardTitle, MEDAL_ICON } from '@/lib/awards'
import type { RecapCup, RecapExercise, RecapMedalist, WeekRecap } from '@/types'
import { unitLabel } from '@/types'

/**
 * Разбор завершившейся недели.
 *
 * Документ, а не событие: у него постоянный адрес по ключу недели, и он одинаково открывается
 * и в понедельник, и через полгода. В ленте про него только объявляют.
 *
 * Порядок разделов задан тем, зачем сюда приходят. Сначала награждение — ради него разбор и
 * существует. Потом «что это изменило»: уровень, с которым человек войдёт в следующую неделю.
 * И только потом числа недели: они справочные, и первыми их читать незачем.
 */

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

function signed(n: number): string {
  return n > 0 ? `+${fmt(n)}` : fmt(n)
}

/**
 * Пьедестал.
 *
 * Медалисты стоят рядом и крупно, а не строчками таблицы: это вручение, и оно должно
 * выглядеть как вручение. Значение под именем разное в разных зачётах — в «Абсолюте» это
 * результат, в «Прогрессе» прирост, — потому что медали там даны за разное.
 */
function Podium({ medals, mode, unit, meId, isCurrent }: {
  medals: RecapMedalist[]; mode: 'absolute' | 'progress'; unit: string; meId?: number
  isCurrent: boolean
}) {
  if (medals.length === 0) {
    return (
      <p className="text-sm text-neutral-500 py-3">
        {isCurrent
          ? 'Неделя ещё идёт — медали вручаются после её закрытия.'
          : 'Медали за этот зачёт не вручались.'}
      </p>
    )
  }

  return (
    <ul className="space-y-2">
      {medals.map((m) => (
        <li key={`${m.type}-${m.userId}`}
            className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3">
          <span className="text-2xl flex-shrink-0">{MEDAL_ICON[m.type]}</span>
          <img
            src={m.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(m.displayName)}&background=e7e5e4&color=57534e&size=40`}
            alt="" className="h-9 w-9 rounded-full object-cover flex-shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-neutral-900 truncate">
              {m.displayName}
              {m.userId === meId && <span className="text-neutral-400"> — вы</span>}
            </div>
            <div className="text-xs text-neutral-500">
              {mode === 'absolute'
                ? `${m.best} ${unit}`
                : m.firstWeek
                  ? `${m.best} ${unit} · первая неделя`
                  : `${signed(m.gain)} к уровню ${fmt(m.level)} · показал ${m.best} ${unit}`}
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Кубок берёт состав целиком, поэтому и показывается он составом, а не строчкой на человека. */
function Cup({ cup, meId }: { cup: RecapCup; meId?: number }) {
  // Командный «Абсолют» отменён: кубки за него остались у людей, но выдаются только за те
  // недели, когда это соревнование ещё существовало. Счёта у них сегодня нет — он считался
  // по форе, которой в нынешнем зачёте не бывает.
  const where = cup.category === 'CLUB'
    ? 'Клубный зачёт'
    : cup.category === 'TEAM_PROGRESS' ? 'Команды · прогресс' : 'Команды · абсолют (соревнование отменено)'

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      <div className="flex items-center gap-2">
        <span className="text-2xl">{awardIcon({ type: 'TEAM_CUP', category: cup.category })}</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-amber-900">«{cup.name}»</div>
          <div className="text-xs text-amber-800">{where}{cup.score && ` · счёт ${cup.score}`}</div>
        </div>
      </div>
      <p className="mt-2 text-xs text-amber-900">
        {cup.members.map((m, i) => (
          <span key={m.userId}>
            {i > 0 && ', '}
            {m.displayName}{m.userId === meId && ' (вы)'}
          </span>
        ))}
      </p>
    </div>
  )
}

/**
 * Что неделя изменила.
 *
 * Уровень — единственное число, которое переходит в следующую неделю: от него будет считаться
 * прирост, и по нему же разделятся команды. Поэтому разбор заканчивается им, а не итоговой
 * таблицей: таблица осталась в прошлом, уровень идёт дальше.
 */
function LevelChanges({ ex }: { ex: RecapExercise }) {
  const moved = ex.levels.filter((l) => !l.firstWeek && Math.abs(l.delta) >= 0.01)
  const newcomers = ex.levels.filter((l) => l.firstWeek)

  if (moved.length === 0 && newcomers.length === 0) {
    return <p className="text-sm text-neutral-500">Уровни за эту неделю не изменились.</p>
  }

  return (
    <div className="space-y-2">
      {moved.map((l) => (
        <div key={l.userId} className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-neutral-900 truncate">{l.displayName}</span>
          <span className="tabular-nums whitespace-nowrap text-neutral-500">
            {fmt(l.before)} → <b className={l.delta > 0 ? 'text-emerald-700' : 'text-neutral-700'}>{fmt(l.after)}</b>
            <span className={`ml-1.5 ${l.delta > 0 ? 'text-emerald-700' : 'text-neutral-400'}`}>{signed(l.delta)}</span>
          </span>
        </div>
      ))}
      {newcomers.length > 0 && (
        <p className="text-xs text-neutral-500 pt-1">
          Впервые на этой неделе: {newcomers.map((l) => l.displayName).join(', ')}. Уровень им
          пока равен показанному результату — сравнивать не с чем, это появится со следующей недели.
        </p>
      )}
    </div>
  )
}

function ExerciseSection({ ex, weekKey, meId, isCurrent }: {
  ex: RecapExercise; weekKey: string; meId?: number; isCurrent: boolean
}) {
  const unit = unitLabel(ex.exercise.measurement)

  return (
    <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold text-neutral-900">{ex.exercise.name}</h2>
        <span className="text-xs text-neutral-500 whitespace-nowrap">
          {ex.participants} чел. · {ex.sets} подходов
        </span>
      </div>

      <div className="space-y-4">
        <div>
          <div className="flex items-baseline gap-2 mb-2">
            <h3 className="text-sm font-medium text-neutral-900">Сила</h3>
            <span className="text-xs text-neutral-500">по лучшему результату</span>
          </div>
          <Podium medals={ex.medals.absolute} mode="absolute" unit={unit} meId={meId} isCurrent={isCurrent} />
        </div>

        <div>
          <div className="flex items-baseline gap-2 mb-2">
            <h3 className="text-sm font-medium text-neutral-900">Прогресс</h3>
            <span className="text-xs text-neutral-500">по приросту к своему уровню</span>
          </div>
          <Podium medals={ex.medals.progress} mode="progress" unit={unit} meId={meId} isCurrent={isCurrent} />
        </div>

        {ex.cups.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {ex.cups.map((c) => <Cup key={c.category} cup={c} meId={meId} />)}
          </div>
        )}

        <div>
          <h3 className="text-sm font-medium text-neutral-900 mb-2">Что изменилось</h3>
          <LevelChanges ex={ex} />
        </div>

        <Link
          to={`/weekly?week=${weekKey}&exercise=${ex.exercise.id}`}
          className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
        >
          Полная таблица недели →
        </Link>
      </div>
    </section>
  )
}

/**
 * Личный итог.
 *
 * Стоит первым, потому что первый вопрос к разбору — «а что там у меня». У кого неделя пустая,
 * таблицы нулей быть не должно: разбор не для того, чтобы ткнуть человека в то, что он
 * не занимался.
 */
function MyWeek({ recap }: { recap: WeekRecap }) {
  const { mine, week } = recap

  if (!mine.participated) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 mb-5">
        <p className="text-sm text-neutral-600">
          На этой неделе вы не записывали подходов, поэтому вашего результата в разборе нет.
        </p>
        <Link
          to="/log"
          className="mt-3 inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
        >
          Записать подход
        </Link>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-5">
      <h2 className="text-lg font-semibold text-neutral-900 mb-3">Ваша неделя</h2>

      {mine.awards.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 mb-4">
          <div className="text-sm font-semibold text-amber-900 mb-1.5">
            {mine.awards.length === 1 ? 'Ваша награда за неделю' : 'Ваши награды за неделю'}
          </div>
          <ul className="space-y-1">
            {mine.awards.map((a, i) => (
              <li key={i} className="text-sm text-amber-900">
                <span className="mr-1.5">{awardIcon(a)}</span>
                {awardTitle(a)}
                {a.exerciseName && <span className="text-amber-700"> · {a.exerciseName}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        {mine.results.map((r) => (
          <div key={r.exerciseId} className="text-sm">
            <div className="font-medium text-neutral-900">{r.exerciseName}</div>
            <div className="text-neutral-600">
              {r.best} {unitLabel(r.measurement)} за {r.sets}{' '}
              {r.sets === 1 ? 'подход' : 'подходов'} · {r.rankAbsolute}-е место из {r.ofAbsolute} в силе
              {r.rankProgress !== null && ` · ${r.rankProgress}-е из ${r.ofProgress} в прогрессе`}
            </div>
            <div className="text-neutral-500">
              {r.firstWeek
                ? 'Первая неделя: уровень пока равен показанному результату, прирост появится со следующей.'
                : <>Уровень {fmt(r.level)} → <b className="text-neutral-900">{fmt(r.levelAfter)}</b>, прирост за неделю {signed(r.gain)}.</>}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-3 text-xs text-neutral-500">
        Неделя {week.label} закрыта. Уровень справа — тот, с которым вы вошли в следующую.
      </p>
    </div>
  )
}

export default function RecapPage() {
  const { week = '' } = useParams()
  const { user } = useAuth()

  const { data, isLoading, isError } = useQuery<WeekRecap>(
    ['recap', week],
    async () => (await api.get(`/recap/${week}`)).data,
    { enabled: week.length > 0, retry: false },
  )

  return (
    <MainLayout>
      <div className="mb-1">
        <Link to="/feed" className="text-sm text-primary-600 hover:underline">← В ленту</Link>
      </div>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
        Разбор недели
      </h1>
      {data && (
        <p className="text-sm text-neutral-600 mb-5">
          {data.week.label}
          {data.week.isCurrent
            ? ' — неделя ещё идёт, награды за неё не вручены'
            : ` · занимались ${data.totals.participants} чел., ${data.totals.sets} подходов`}
        </p>
      )}

      {isLoading && <p className="text-sm text-neutral-500 py-10 text-center">Загрузка…</p>}

      {isError && (
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6 text-center">
          <p className="text-sm text-neutral-600">Такой недели нет. Адрес должен быть вида 2026-W32.</p>
        </div>
      )}

      {data && (
        <>
          <MyWeek recap={data} />

          {data.exercises.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6 text-center">
              <p className="text-sm text-neutral-600">
                На этой неделе никто не записывал подходов — разбирать нечего.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {data.exercises.map((ex) => (
                <ExerciseSection key={ex.exercise.id} ex={ex} weekKey={data.week.key}
                                 meId={user?.id} isCurrent={data.week.isCurrent} />
              ))}
            </div>
          )}

          {data.partMatches.length > 0 && (
            <section className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5">
              <h2 className="text-lg font-semibold text-neutral-900">Части клубов</h2>
              <p className="mt-0.5 mb-3 text-sm text-neutral-600">
                Встречи внутри клубов: медалей за них нет, но счёт ведётся.
              </p>
              <div className="space-y-3">
                {data.partMatches.map((m) => (
                  <PartScoreCard
                    key={m.clubId} title={`«${m.clubName}»`}
                    parts={m.parts} absolute={m.absolute} progress={m.progress} byExercise={m.byExercise}
                    exercises={data.exercises.map((e) => e.exercise)} final={!data.week.isCurrent}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Навигация по соседним неделям, а не по календарю: недели без подходов пропускаются,
              иначе кнопка «раньше» приводила бы на пустой разбор. */}
          <div className="flex items-center justify-between gap-3 mt-5">
            {data.prevWeek
              ? (
                <Link to={`/recap/${data.prevWeek}`}
                      className="h-9 px-3 inline-flex items-center text-sm rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 transition">
                  ← Прошлый разбор
                </Link>
              )
              : <span />}
            {data.nextWeek && (
              <Link to={`/recap/${data.nextWeek}`}
                    className="h-9 px-3 inline-flex items-center text-sm rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 transition">
                Следующий разбор →
              </Link>
            )}
          </div>
        </>
      )}
    </MainLayout>
  )
}
