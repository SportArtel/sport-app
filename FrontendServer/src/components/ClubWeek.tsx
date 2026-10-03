import { Fragment, useState } from 'react'
import { useQuery } from 'react-query'
import { api } from '@/lib/api'
import { weekTimeLeft } from '@/components/WeekDeadline'
import { ChevronDownIcon } from '@/components/ui/Icons'
import type { ClubExerciseScore, ClubPartSide, ClubWeekJoining, ClubWeekMember, ClubWeekResponse, Measurement, Subclub } from '@/types'
import { unitLabel } from '@/types'

/**
 * Неделя клуба: кто в нём, что каждый сделал за неделю и, если клуб поделён, счёт частей.
 *
 * Раньше здесь был состав со счётом по одному упражнению, которое страница выбирала сама, —
 * последнему, выбранному при записи подхода. Человек этого выбора не видел и поменять не мог,
 * а в неделю, когда это упражнение не делал никто, клуб выглядел пустым: у всех «не выходил»
 * и счёт 0 : 0, хотя люди занимались другим. Поэтому теперь видно всё сразу: у каждого — его
 * упражнения за неделю, у частей — встреча в каждом упражнении.
 *
 * Счёта частей два, те же, что у личного зачёта: «Абсолют» — кто сильнее (сумма лучших
 * подходов), «Прогресс» — кто больше прибавил к своему уровню. По одной сумме сильнейший
 * выигрывал бы каждую неделю, по одному приросту обесценилась бы сила, поэтому показаны оба.
 *
 * Части стоят слева и справа, у каждой свой цвет, и он один и тот же везде — в счёте,
 * в колонках, на кнопках выбора части: состав читается по цвету и месту, а не по меткам
 * у каждого имени. Изменения со следующей недели показаны прямо в составе — отдельная вкладка
 * «со следующей недели» требовала понимать, как устроена заморозка составов, чтобы вообще
 * догадаться туда заглянуть.
 */

/** Цвета частей по порядку: первая — синяя, вторая — жёлтая. Различаются и оттенком, и светлотой. */
const PART_TONES = [
  { text: 'text-sky-800', soft: 'text-sky-700', bg: 'bg-sky-50', border: 'border-sky-200', dot: 'bg-sky-600' },
  { text: 'text-amber-800', soft: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-600' },
]

export const partTone = (index: number) => PART_TONES[index % PART_TONES.length]

/** Название части в её цвете — так часть выглядит везде на странице. */
export function PartChip({ name, index }: { name: string; index: number }) {
  const t = partTone(index)
  return (
    <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-sm font-semibold ${t.bg} ${t.border} ${t.text}`}>
      <span className={`h-2 w-2 rounded-full ${t.dot}`} />
      {name}
    </span>
  )
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

/** Прирост — в том же виде, что в таблице «Прогресс»: со знаком и двумя знаками после точки. */
const fmtGain = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2))

function Avatar({ name, url }: { name: string; url: string | null }) {
  return (
    <img
      src={url ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=e7e5e4&color=57534e&size=32`}
      alt=""
      className="h-8 w-8 rounded-full object-cover flex-shrink-0"
    />
  )
}

function Name({ name, isMe }: { name: string; isMe: boolean }) {
  return (
    <p className="text-sm text-neutral-900 break-words">
      {name}
      {isMe && <span className="text-neutral-500"> — вы</span>}
    </p>
  )
}

function MemberRow({ m, isMe, results, change }: {
  m: ClubWeekMember
  isMe: boolean
  /**
   * Результаты недели — по строке на упражнение. Одной строкой через точку они в узкой
   * колонке части рассыпались на обрывки вроде «Подтягивания 17 · Отжимания на».
   */
  results: { name: string; value: string }[]
  /** Что изменится со следующей недели, если что-то меняется. */
  change: string | null
}) {
  return (
    <li className="flex items-start gap-2.5">
      <Avatar name={m.displayName} url={m.avatarUrl} />
      <div className="min-w-0 flex-1">
        <Name name={m.displayName} isMe={isMe} />
        {m.sets > 0 ? (
          <>
            <ul className="mt-0.5 text-xs">
              {results.map((r) => (
                <li key={r.name} className="text-neutral-600">
                  {r.name} <span className="font-medium tabular-nums text-neutral-900">{r.value}</span>
                </li>
              ))}
            </ul>
            <p className="mt-0.5 text-xs text-neutral-500">{m.sets} {plural(m.sets, 'подход', 'подхода', 'подходов')}</p>
          </>
        ) : (
          // Пустая неделя названа датой, а не «не выходил»: так читалось «не выходил из клуба»,
          // да и про участницу было бы неверно.
          <p className="mt-0.5 text-xs text-neutral-500">
            {m.lastSetLabel ? `последний подход — ${m.lastSetLabel}` : 'подходов пока нет'}
          </p>
        )}
        {change && (
          <span className="mt-1.5 inline-block rounded-md bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700">
            {change}
          </span>
        )}
      </div>
    </li>
  )
}

/** Тот, кто окажется в части со следующей недели: переходит из другой или вступает в клуб. */
function IncomingRow({ person, isMe, isNew }: { person: { displayName: string; avatarUrl: string | null }; isMe: boolean; isNew: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      <Avatar name={person.displayName} url={person.avatarUrl} />
      <div className="min-w-0 flex-1">
        <Name name={person.displayName} isMe={isMe} />
        {isNew && <p className="text-xs text-emerald-700">вступает в клуб</p>}
      </div>
    </li>
  )
}

export default function ClubWeek({ clubId, meId }: { clubId: number; meId?: number }) {
  const { data, isLoading } = useQuery<ClubWeekResponse>(
    ['club-week', clubId],
    async () => (await api.get(`/clubs/${clubId}/week`)).data,
  )

  if (isLoading) return <p className="text-xs text-neutral-500">Загрузка недели клуба…</p>
  if (!data) return null

  const start = data.nextWeek.start
  const exById = new Map(data.exercises.map((e) => [e.id, e]))
  const partName = (id: number) => data.parts.find((p) => p.id === id)?.name ?? 'часть'
  const divided = data.parts.length > 0

  const resultsOf = (m: ClubWeekMember) => m.results.map((r) => {
    const ex = exById.get(r.exerciseId)
    const unit = ex?.measurement === 'MINUTES' ? ` ${unitLabel('MINUTES')}` : ''
    return { name: ex?.name ?? 'Упражнение', value: `${r.best}${unit}` }
  })

  const changeOf = (m: ClubWeekMember): string | null => {
    if (m.leaving) return `с ${start} уходит из клуба`
    if (m.nextPartId === m.partId) return null
    return m.nextPartId === null ? `→ с ${start} вне частей` : `→ с ${start} в части «${partName(m.nextPartId)}»`
  }

  const row = (m: ClubWeekMember) => (
    <MemberRow key={m.userId} m={m} isMe={m.userId === meId} results={resultsOf(m)} change={changeOf(m)} />
  )

  const { activity } = data

  return (
    <div>
      {data.lastWeek && <LastWeekScore last={data.lastWeek} exercises={data.exercises} />}

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h3 className="text-base font-semibold text-neutral-900">Неделя {data.week.label}</h3>
        <span className="text-xs text-neutral-500">{weekTimeLeft(data.week.endsAt)}</span>
      </div>
      {activity.members > 0 && (
        <p className="mt-0.5 text-sm text-neutral-600">
          {activity.trained > 0
            ? `Занимались ${activity.trained} из ${activity.members} · ${activity.sets} ${plural(activity.sets, 'подход', 'подхода', 'подходов')}`
            : 'На этой неделе пока никто не занимался.'}
        </p>
      )}

      {data.score && <LiveScore data={data} />}

      {divided ? (
        <>
          <div className={`mt-4 grid gap-2 sm:gap-3 ${data.parts.length > 1 ? 'grid-cols-2' : ''}`}>
            {data.parts.map((p, i) => {
              const t = partTone(i)
              const inPart = data.members.filter((m) => m.partId === p.id)
              const trained = inPart.filter((m) => m.sets > 0).length
              const incoming = [
                ...data.members
                  .filter((m) => !m.leaving && m.nextPartId === p.id && m.partId !== p.id)
                  .map((m) => ({ person: m, isNew: false })),
                ...data.joining.filter((j) => j.partId === p.id).map((j) => ({ person: j, isNew: true })),
              ]
              return (
                <section key={p.id} className={`min-w-0 rounded-lg border ${t.border} bg-white overflow-hidden`}>
                  <div className={`${t.bg} border-b ${t.border} px-3 py-2 flex flex-wrap items-baseline justify-between gap-x-2`}>
                    <h4 className={`text-sm font-semibold ${t.text}`}>{p.name}</h4>
                    <span className={`text-xs ${t.soft}`}>
                      {inPart.length === 0 ? 'никого' : `занимались ${trained} из ${inPart.length}`}
                    </span>
                  </div>
                  <div className="px-3 py-3">
                    {inPart.length === 0
                      ? <p className="text-xs text-neutral-500">На этой неделе в части никого.</p>
                      : <ul className="space-y-3">{inPart.map(row)}</ul>}
                    {incoming.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-dashed border-neutral-300">
                        <p className="mb-2 text-xs text-neutral-500">С {start}</p>
                        <ul className="space-y-2">
                          {incoming.map(({ person, isNew }) => (
                            <IncomingRow key={person.userId} person={person} isMe={person.userId === meId} isNew={isNew} />
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              )
            })}
          </div>

          <Outside
            members={data.members.filter((m) => m.partId === null)}
            joining={data.joining.filter((j) => j.partId === null)}
            row={row}
            meId={meId}
            start={start}
          />
        </>
      ) : (
        <>
          {data.members.length > 0 && <ul className="mt-4 grid gap-3 sm:grid-cols-2">{data.members.map(row)}</ul>}
          {data.joining.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs text-neutral-500">С {start} вступают</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {data.joining.map((j) => <IncomingRow key={j.userId} person={j} isMe={j.userId === meId} isNew={false} />)}
              </ul>
            </div>
          )}
        </>
      )}

      {data.members.length === 0 && data.joining.length === 0 && (
        <p className="mt-3 text-sm text-neutral-500">В клубе пока никого.</p>
      )}
    </div>
  )
}

/** Те, кто в клубе, но ни в одной из частей, — и новички, ещё не выбравшие часть. */
function Outside({ members, joining, row, meId, start }: {
  members: ClubWeekMember[]
  joining: ClubWeekJoining[]
  row: (m: ClubWeekMember) => JSX.Element
  meId?: number
  start: string
}) {
  if (members.length === 0 && joining.length === 0) return null
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h4 className="text-sm font-semibold text-neutral-900">Вне частей</h4>
        <span className="text-xs text-neutral-500">их подходы идут в клуб, но не в счёт частей</span>
      </div>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {members.map(row)}
        {joining.map((j) => (
          <li key={j.userId} className="flex items-start gap-2.5">
            <Avatar name={j.displayName} url={j.avatarUrl} />
            <div className="min-w-0 flex-1">
              <Name name={j.displayName} isMe={j.userId === meId} />
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-neutral-500">
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">вступает с {start}</span>
                часть пока не выбрана
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Кто впереди — словами: таблица говорит то же числами, но фразу читают первой. */
function leaderLine(names: [string, string], abs: number[], prog: number[], final: boolean): string {
  const lead = (w: number[]) => (w[0] === w[1] ? null : w[0] > w[1] ? names[0] : names[1])
  const a = lead(abs)
  const p = lead(prog)
  if (final) {
    if (a && a === p) return `Оба зачёта — у части «${a}».`
    if (!a && !p) return 'Ничья в обоих зачётах.'
    return `«Абсолют» — ${a ? `у части «${a}»` : 'ничья'}, «Прогресс» — ${p ? `у части «${p}»` : 'ничья'}.`
  }
  if (a && a === p) return `Сейчас впереди часть «${a}» — в обоих зачётах.`
  if (!a && !p) return 'Пока ничья в обоих зачётах.'
  return `Сейчас в «Абсолюте» ${a ? `впереди часть «${a}»` : 'ничья'}, в «Прогрессе» — ${p ? `часть «${p}»` : 'ничья'}.`
}

/** Момент в местном времени участника: неделя считается по Гринвичу, а живут все по своим часам. */
const localMoment = (iso: string) => new Date(iso).toLocaleString('ru-RU', {
  weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
})

/**
 * Счёт частей: итог в обоих зачётах и встреча в каждом упражнении.
 *
 * Одной таблицей, чтобы числа частей стояли в своих колонках под их названиями от итога до
 * последнего упражнения. Карточка одна на три места — идущую неделю, итог прошлой и разбор
 * недели, — поэтому счёт везде выглядит и читается одинаково.
 */
export function PartScoreCard({ title, parts, absolute, progress, byExercise, exercises, final, notes }: {
  title: string
  parts: Subclub[]
  absolute: { partId: number; wins: number }[]
  progress: { partId: number; wins: number }[]
  byExercise: ClubExerciseScore[]
  /** Упражнения недели — для названий и единиц; те, где встречи не было, перечислены ниже. */
  exercises: { id: number; name: string; measurement: Measurement }[]
  /** Итог закрытой недели: фраза в прошедшем времени, разбор по упражнениям свёрнут. */
  final: boolean
  notes?: string[]
}) {
  // Итог закрытой недели читают ради счёта, а упражнения — по желанию. В идущей неделе
  // наоборот: смотрят, в каком упражнении ещё можно отыграться.
  const [details, setDetails] = useState(!final)
  const [left, right] = parts
  if (!left || !right) return null

  const winsOf = (list: { partId: number; wins: number }[]) =>
    [left, right].map((p) => list.find((w) => w.partId === p.id)?.wins ?? 0)
  const abs = winsOf(absolute)
  const prog = winsOf(progress)
  const exById = new Map(exercises.map((e) => [e.id, e]))
  const idle = exercises.filter((e) => !byExercise.some((x) => x.exerciseId === e.id))
  const totals = [
    { label: 'Абсолют', hint: 'кто сильнее', wins: abs },
    { label: 'Прогресс', hint: 'кто больше прибавил', wins: prog },
  ]
  const valueClass = (winner: number | null, partId: number, index: number) =>
    winner === partId ? `font-semibold ${partTone(index).text}` : 'text-neutral-600'

  return (
    // Ширина ограничена: на широком экране таблица во всю карточку уводила числа к правому
    // краю, далеко от подписей, к которым они относятся.
    <div className="max-w-xl rounded-lg border border-neutral-200 bg-white">
      <div className="px-3 pt-3">
        <p className="text-xs font-medium text-neutral-500">{title}</p>
        {byExercise.length > 0 && (
          <p className="mt-0.5 text-sm font-medium text-neutral-900">
            {leaderLine([left.name, right.name], abs, prog, final)}
          </p>
        )}
      </div>
      <table className="mt-1 w-full text-sm">
        <thead>
          <tr>
            <th className="w-full px-3 pb-1"><span className="sr-only">Зачёт</span></th>
            <th className={`px-2 pb-1 text-right text-sm font-semibold whitespace-nowrap ${partTone(0).text}`}>{left.name}</th>
            <th aria-hidden="true" />
            <th className={`pl-2 pr-3 pb-1 text-left text-sm font-semibold whitespace-nowrap ${partTone(1).text}`}>{right.name}</th>
          </tr>
        </thead>
        <tbody>
          {totals.map((t) => {
            const lead = t.wins[0] === t.wins[1] ? -1 : t.wins[0] > t.wins[1] ? 0 : 1
            return (
              <tr key={t.label} className="border-t border-neutral-100">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <span className="block text-sm font-medium text-neutral-900">{t.label}</span>
                  <span className="block text-xs text-neutral-500">{t.hint}</span>
                </th>
                {t.wins.map((w, i) => (
                  <Fragment key={i}>
                    {i === 1 && <td className="text-center text-neutral-400">:</td>}
                    <td className={`${i === 0 ? 'px-2 text-right' : 'pl-2 pr-3 text-left'} py-2 text-xl tabular-nums ${
                      lead === i ? `font-semibold ${partTone(i).text}` : 'font-medium text-neutral-900'}`}>
                      {w}
                    </td>
                  </Fragment>
                ))}
              </tr>
            )
          })}

          {details && byExercise.length > 0 && (
            <tr className="border-t border-neutral-100">
              <th colSpan={4} className="px-3 pt-3 pb-0.5 text-left text-xs font-medium text-neutral-500">По упражнениям</th>
            </tr>
          )}
          {details && byExercise.map((x) => {
            const ex = exById.get(x.exerciseId)
            const unit = ex?.measurement === 'MINUTES' ? ` ${unitLabel('MINUTES')}` : ''
            const sides = [left, right].map((p) => x.parts.find((s) => s.partId === p.id))
            const sum = (s?: ClubPartSide) => (s && s.trained > 0 ? `${s.sum}${unit}` : '—')
            const gain = (s?: ClubPartSide) => (s && s.avgGain !== null ? fmtGain(s.avgGain) : '—')
            return (
              <Fragment key={x.exerciseId}>
                <tr>
                  <th colSpan={4} className="px-3 pt-2 text-left text-sm font-medium text-neutral-900">{ex?.name ?? 'Упражнение'}</th>
                </tr>
                {([
                  ['Абсолют', x.absoluteWinner, sum],
                  ['Прогресс', x.progressWinner, gain],
                ] as const).map(([label, winner, fmt]) => (
                  <tr key={label}>
                    <th scope="row" className="pl-5 pr-3 text-left text-xs font-normal text-neutral-500">{label}</th>
                    <td className={`px-2 text-right tabular-nums whitespace-nowrap ${valueClass(winner, left.id, 0)}`}>{fmt(sides[0])}</td>
                    <td className="text-center text-neutral-400">:</td>
                    <td className={`pl-2 pr-3 text-left tabular-nums whitespace-nowrap ${valueClass(winner, right.id, 1)}`}>{fmt(sides[1])}</td>
                  </tr>
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>

      <div className="px-3 pt-2 pb-3 space-y-1 text-xs text-neutral-500">
        {byExercise.length === 0 && (
          <p className="text-sm text-neutral-600">Части на этой неделе ещё не встречались: пока никто из них не занимался.</p>
        )}
        {final && byExercise.length > 0 && (
          <button
            type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details}
            className="-ml-1 inline-flex h-9 items-center gap-1 px-1 text-sm font-medium text-primary-600 hover:text-primary-700 transition"
          >
            {details ? 'Скрыть упражнения' : 'По упражнениям'}
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${details ? 'rotate-180' : ''}`} />
          </button>
        )}
        {details && byExercise.length > 0 && idle.length > 0 && (
          <p>{idle.map((e, i) => (i === 0 ? e.name : e.name.charAt(0).toLowerCase() + e.name.slice(1))).join(', ')} — в частях на этой неделе никто.</p>
        )}
        {notes?.map((n) => <p key={n}>{n}</p>)}
        {details && (
          <p>
            Каждое упражнение — отдельная встреча. «Абсолют» — сумма лучших подходов части,
            «Прогресс» — средний прирост участников к своему уровню. Счёт — сколько упражнений выиграно.
          </p>
        )}
      </div>
    </div>
  )
}

/** Счёт идущей недели — или почему его нет. */
function LiveScore({ data }: { data: ClubWeekResponse }) {
  const score = data.score!
  if (!score.comparable) {
    const empty = data.parts.filter((p) => !data.members.some((m) => m.partId === p.id))
    return (
      <p className="mt-4 max-w-xl rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-sm text-neutral-700">
        {empty.length === data.parts.length
          ? 'В частях на этой неделе никого'
          : `В части «${empty.map((p) => p.name).join('» и «')}» на этой неделе никого`} — счёта нет.
        {score.nextComparable
          ? ` Встреча частей — с понедельника, ${data.nextWeek.start}.`
          : ' Со следующей недели тоже: счёт начнётся, когда кто-нибудь перейдёт.'}
      </p>
    )
  }
  return (
    <div className="mt-4">
      <PartScoreCard
        title="Предварительный счёт"
        parts={data.parts} absolute={score.absolute} progress={score.progress}
        byExercise={score.byExercise} exercises={data.exercises} final={false}
        notes={[
          `Счёт меняется с каждым подходом. Окончательным станет ${localMoment(data.week.frozenAt)} по вашему времени: ` +
          'неделя закрывается в воскресенье, и ещё сутки в неё можно дописать подход.',
        ]}
      />
    </div>
  )
}

/** Итог прошлой недели. В понедельник это главный счёт на странице: новая неделя ещё пуста. */
function LastWeekScore({ last, exercises }: {
  last: NonNullable<ClubWeekResponse['lastWeek']>
  exercises: ClubWeekResponse['exercises']
}) {
  return (
    <div className="mb-6">
      <PartScoreCard
        title={`Итог прошлой недели · ${last.week.label}`}
        parts={last.parts} absolute={last.score.absolute} progress={last.score.progress}
        byExercise={last.score.byExercise} exercises={exercises} final
        notes={last.week.settling
          ? [`Итог может уточниться до ${localMoment(last.week.frozenAt)} по вашему времени: подходы за прошлую неделю ещё принимаются.`]
          : undefined}
      />
    </div>
  )
}
