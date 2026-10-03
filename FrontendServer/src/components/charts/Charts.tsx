import { useState, type ReactNode } from 'react'

/**
 * Минимальные графики на инлайновом SVG — без библиотеки, чтобы не тащить зависимость
 * ради трёх форм.
 *
 * Палитра проверена валидатором против белой поверхности: акцент #0284c7 и приглушённый
 * #78716c дают ΔE 14.0 при протанопии и 15.4 при обычном зрении, оба с контрастом ≥3:1.
 * Единственная серия обходится без легенды — её называет заголовок.
 */
export const ACCENT = '#0284c7'
export const MUTED_MARK = '#78716c'
const GRID = '#e1e0d9'
const AXIS = '#c3c2b7'
const INK_MUTED = '#898781'

/** Подписи и значения носят текстовые токены, а не цвет серии. */
const LABEL_CLASS = 'fill-neutral-500 text-[11px]'

function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10
  // Верх округляем ВВЕРХ до шага: иначе последняя отметка оказывалась ниже максимума
  // и данные над ней обрезались краем области.
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= top + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100)
  return ticks
}

function Tooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-lg bg-neutral-900 px-2.5 py-1.5 text-xs text-white shadow-lg whitespace-nowrap"
      style={{ left: `${x}%`, top: `${y}%`, transform: 'translate(-50%, -115%)' }}
    >
      {children}
    </div>
  )
}

function ChartFrame({ title, hint, children, table }: {
  title: string; hint?: string; children: ReactNode; table: ReactNode
}) {
  const [showTable, setShowTable] = useState(false)
  return (
    <section className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="text-xs text-neutral-500 hover:text-neutral-900 transition flex-shrink-0"
        >
          {showTable ? 'График' : 'Таблицей'}
        </button>
      </div>
      {hint && <p className="text-xs text-neutral-500 mb-3">{hint}</p>}
      {showTable ? <div className="overflow-x-auto">{table}</div> : children}
    </section>
  )
}

// ─── Личный прогресс: одна серия во времени + линия уровня ───────────────────

export type ProgressPoint = { label: string; value: number; title: string }

export function ProgressChart({ points, level, title, hint }: {
  points: ProgressPoint[]; level: number | null; title: string; hint?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720, H = 260, PAD_L = 34, PAD_R = 12, PAD_T = 12, PAD_B = 26
  const plotW = W - PAD_L - PAD_R, plotH = H - PAD_T - PAD_B

  const maxV = Math.max(...points.map((p) => p.value), level ?? 0)
  const ticks = niceTicks(maxV)
  const top = ticks[ticks.length - 1]
  const x = (i: number) => PAD_L + (points.length === 1 ? plotW / 2 : (i * plotW) / (points.length - 1))
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.value)}`).join(' ')
  const labelEvery = Math.ceil(points.length / 8)

  return (
    <ChartFrame
      title={title}
      hint={hint}
      table={
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-neutral-500 text-left"><th className="pb-1.5">Турнир</th><th className="pb-1.5 text-right">Результат</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {points.map((p, i) => (
              <tr key={i}><td className="py-1.5 pr-3">{p.title}</td><td className="py-1.5 text-right tabular-nums">{p.value}</td></tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className={LABEL_CLASS}>{t}</text>
            </g>
          ))}

          {level !== null && (
            <line x1={PAD_L} x2={W - PAD_R} y1={y(level)} y2={y(level)}
                  stroke={INK_MUTED} strokeWidth={2} strokeDasharray="5 4" />
          )}

          <path d={path} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {points.map((p, i) => (
            <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 6 : 4}
                    fill={ACCENT} stroke="#ffffff" strokeWidth={2} />
          ))}

          {points.map((p, i) => (
            i % labelEvery === 0 || i === points.length - 1 ? (
              <text key={i} x={x(i)} y={H - 8} className={LABEL_CLASS}
                    textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>
                {p.label}
              </text>
            ) : null
          ))}

          {/* Зоны наведения шире самих точек */}
          {points.map((_, i) => (
            <rect key={i} x={x(i) - plotW / Math.max(points.length, 2) / 2} y={PAD_T}
                  width={plotW / Math.max(points.length, 2)} height={plotH}
                  fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          ))}
        </svg>

        {hover !== null && (
          <Tooltip x={(x(hover) / W) * 100} y={(y(points[hover].value) / H) * 100}>
            <div className="font-semibold">{points[hover].value} повт.</div>
            <div className="opacity-75">{points[hover].title}</div>
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  )
}

// ─── Дневник: столбцы по календарным дням ────────────────────────────────────

export type DiaryDaySets = {
  date: string
  best: number
  volume: number
  sets: {
    id: number; repetitions: number; note: string | null
    videoUrl: string | null; videoExpired: boolean
    /** Снят администратором: в зачёт не идёт, но автору виден — вместе с причиной. */
    removed?: boolean; removedReason?: string | null
    /** Неделя подхода ещё открыта: его можно удалить или перенести. */
    editable?: boolean
  }[]
}

/**
 * Столбец — лучший подход дня: именно он идёт в зачёт недели. Объём и остальные подходы
 * показываются в подсказке, чтобы не смешивать две величины на одной оси.
 *
 * Ось календарная, а не порядковая: между тренировками бывают пропуски, и равномерная
 * расстановка врала бы о том, что занимались каждый день.
 */
export function DiaryChart({ days, title, hint, onDeleteSet, onMoveSet }: {
  days: DiaryDaySets[]; title: string; hint?: string
  onDeleteSet?: (setId: number) => void
  /** Подход записан не в то упражнение — перенос стоит рядом с удалением, а не вместо него. */
  onMoveSet?: (setId: number) => void
}) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720, H = 220, PAD_L = 30, PAD_R = 8, PAD_T = 10, PAD_B = 26
  const plotW = W - PAD_L - PAD_R, plotH = H - PAD_T - PAD_B

  const ticks = niceTicks(Math.max(...days.map((d) => d.best), 1))
  const top = ticks[ticks.length - 1]
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH

  const times = days.map((d) => new Date(d.date).getTime())
  const minT = Math.min(...times), maxT = Math.max(...times)
  const span = Math.max(maxT - minT, 1)
  const x = (t: number) => (days.length === 1 ? PAD_L + plotW / 2 : PAD_L + ((t - minT) / span) * plotW)

  const barW = Math.min(18, Math.max(3, plotW / Math.max(days.length, 1) - 2))
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })

  return (
    <ChartFrame
      title={title}
      hint={hint}
      table={
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-neutral-500 text-left">
            <th className="pb-1.5">Дата</th><th className="pb-1.5 text-right">Лучший</th>
            <th className="pb-1.5 text-right">Объём</th><th className="pb-1.5 pl-3">Подходы</th>
          </tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {[...days].reverse().map((d) => (
              <tr key={d.date}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDay(d.date)}</td>
                <td className="py-1.5 text-right tabular-nums font-medium">{d.best}</td>
                <td className="py-1.5 text-right tabular-nums text-neutral-500">{d.volume}</td>
                <td className="py-1.5 pl-3">
                  <div className="flex flex-wrap gap-1.5">
                    {d.sets.map((s) => (
                      <span key={s.id}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${
                              s.removed ? 'bg-amber-50 text-neutral-400 line-through' : 'bg-neutral-100'}`}>
                        {s.repetitions}
                        {s.videoUrl && !s.removed && <a href={s.videoUrl} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">видео</a>}
                        {s.videoExpired && !s.removed && <span className="text-neutral-400" title="Видео обычного подхода хранится 30 дней">архив</span>}
                        {/* Снятый подход остаётся в дневнике: видео, пропавшее без объяснения,
                            человек воспринимает как поломку сайта, а не как решение админа. */}
                        {s.removed && (
                          <span className="text-amber-700 no-underline" title={s.removedReason ?? undefined}>
                            снят администратором{s.removedReason ? `: ${s.removedReason}` : ''}
                          </span>
                        )}
                        {/* Словом, а не крестиком: «×» рядом с числом читается как «закрыть
                            подсказку», и удаление в дневнике так и оставалось ненайденным. */}
                        {/* Перенос стоит перед удалением: подход, записанный не в то
                            упражнение, чинится им целиком, а удаление стоит видео. */}
                        {/* Подходы закрытой недели заморожены: её итог, медали и счёт частей
                            от правок участника больше не меняются. Кнопок, которые всё равно
                            получат отказ, не показываем. */}
                        {onMoveSet && !s.removed && s.editable && (
                          <button type="button" onClick={() => onMoveSet(s.id)}
                                  className="text-primary-600 hover:underline">перенести</button>
                        )}
                        {onDeleteSet && !s.removed && s.editable && (
                          <button type="button" onClick={() => onDeleteSet(s.id)}
                                  className="text-red-600 hover:underline">удалить</button>
                        )}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className={LABEL_CLASS}>{t}</text>
            </g>
          ))}
          <line x1={PAD_L} x2={W - PAD_R} y1={y(0)} y2={y(0)} stroke={AXIS} strokeWidth={1} />

          {days.map((d, i) => {
            const bx = x(times[i]) - barW / 2
            const bh = Math.max(y(0) - y(d.best), 2)
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={bx} y={y(d.best)} width={barW} height={bh} rx={4}
                      fill={ACCENT} opacity={hover === null || hover === i ? 1 : 0.55} />
                <rect x={bx - 4} y={PAD_T} width={barW + 8} height={plotH} fill="transparent" />
              </g>
            )
          })}

          {days.map((d, i) => (
            i === 0 || i === days.length - 1 ? (
              <text key={d.date} x={x(times[i])} y={H - 8} className={LABEL_CLASS}
                    textAnchor={i === 0 ? 'start' : 'end'}>
                {fmtDay(d.date)}
              </text>
            ) : null
          ))}
        </svg>

        {hover !== null && (
          <Tooltip x={(x(times[hover]) / W) * 100} y={(y(days[hover].best) / H) * 100}>
            <div className="font-semibold">Лучший: {days[hover].best}</div>
            <div className="opacity-75">{fmtDay(days[hover].date)}</div>
            <div className="opacity-75">
              подходы: {days[hover].sets.filter((s) => !s.removed).map((s) => s.repetitions).join(', ') || '—'}
            </div>
            <div className="opacity-75">объём: {days[hover].volume}</div>
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  )
}

// ─── Все участники на одной шкале ────────────────────────────────────────────

export type Series = { userId: number; displayName: string; points: { index: number; reps: number }[] }

/**
 * Четырнадцать линий нельзя раскрасить четырнадцатью цветами — под дальтонизмом они
 * неразличимы, да и без него это каша. Поэтому применён приём выделения: все линии
 * приглушены, выбранная идёт акцентом. Выбор — наведением на линию или кликом по имени.
 */
export function AllProgressChart({ series, labels, meId, selected, onSelect, title, hint }: {
  series: Series[]; labels: string[]; meId?: number
  selected: number | null; onSelect: (userId: number) => void
  title: string; hint?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const active = hover ?? selected

  const W = 720, H = 300, PAD_L = 34, PAD_R = 12, PAD_T = 12, PAD_B = 26
  const plotW = W - PAD_L - PAD_R, plotH = H - PAD_T - PAD_B
  const n = Math.max(labels.length, 1)

  const maxV = Math.max(...series.flatMap((s) => s.points.map((p) => p.reps)), 1)
  const ticks = niceTicks(maxV)
  const top = ticks[ticks.length - 1]
  const x = (i: number) => PAD_L + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1))
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH

  // Разрывы честнее прямой линии через турниры, где человек не выступал.
  const pathOf = (s: Series) => {
    let d = '', prev = -99
    for (const p of s.points) {
      d += `${p.index === prev + 1 ? 'L' : 'M'}${x(p.index)},${y(p.reps)} `
      prev = p.index
    }
    return d.trim()
  }

  const labelEvery = Math.max(1, Math.ceil(n / 8))
  const activeSeries = series.find((s) => s.userId === active)

  return (
    <ChartFrame
      title={title}
      hint={hint}
      table={
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-neutral-500 text-left">
            <th className="pb-1.5">Участник</th><th className="pb-1.5 text-right">Результаты по турнирам</th>
          </tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {series.map((s) => (
              <tr key={s.userId}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{s.displayName}</td>
                <td className="py-1.5 text-right tabular-nums">{s.points.map((p) => p.reps).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className={LABEL_CLASS}>{t}</text>
            </g>
          ))}

          {/* Сначала фон, потом выделенная линия — иначе её перекроют соседние */}
          {series.filter((s) => s.userId !== active).map((s) => (
            <g key={s.userId}>
              <path d={pathOf(s)} fill="none" stroke={MUTED_MARK} strokeWidth={1.5}
                    opacity={0.35} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />
              {/* Линия в 1.5px — слишком тонкая цель, ловим наведение широкой прозрачной копией */}
              <path d={pathOf(s)} fill="none" stroke="transparent" strokeWidth={14}
                    strokeLinejoin="round" strokeLinecap="round"
                    onMouseEnter={() => setHover(s.userId)} onMouseLeave={() => setHover(null)}
                    onClick={() => onSelect(s.userId)}
                    style={{ cursor: 'pointer' }} />
            </g>
          ))}

          {activeSeries && (
            <>
              <path d={pathOf(activeSeries)} fill="none" stroke={ACCENT} strokeWidth={2.5}
                    strokeLinejoin="round" strokeLinecap="round" />
              {activeSeries.points.map((p) => (
                <circle key={p.index} cx={x(p.index)} cy={y(p.reps)} r={4}
                        fill={ACCENT} stroke="#ffffff" strokeWidth={2} />
              ))}
            </>
          )}

          {labels.map((l, i) => (
            i % labelEvery === 0 || i === labels.length - 1 ? (
              <text key={i} x={x(i)} y={H - 8} className={LABEL_CLASS}
                    textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>
                {l}
              </text>
            ) : null
          ))}
        </svg>

        {/* Имена — они же переключатель: идентичность не держится на одном цвете */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {series.map((s) => {
            const isActive = s.userId === active
            return (
              <button
                key={s.userId}
                type="button"
                onMouseEnter={() => setHover(s.userId)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect(s.userId)}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-xs rounded-lg border transition ${
                  isActive
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                {s.displayName}
                {s.userId === meId && <span className={isActive ? 'text-white/70' : 'text-neutral-400'}>вы</span>}
              </button>
            )
          })}
        </div>
      </div>
    </ChartFrame>
  )
}

// ─── Уровни участников: акцент на себе, остальные приглушены ─────────────────

export type LevelRow = { userId: number; displayName: string; level: number; resultsCount: number; inScoring: boolean }

export function LevelsChart({ rows, meId, title, hint }: {
  rows: LevelRow[]; meId?: number; title: string; hint?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...rows.map((r) => r.level), 1)
  const barH = 26, gap = 6

  return (
    <ChartFrame
      title={title}
      hint={hint}
      table={
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-neutral-500 text-left">
            <th className="pb-1.5">Участник</th><th className="pb-1.5 text-right">Уровень</th><th className="pb-1.5 text-right">Замеров</th>
          </tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <tr key={r.userId}>
                <td className="py-1.5 pr-3">{r.displayName}</td>
                <td className="py-1.5 text-right tabular-nums">{r.level.toFixed(2)}</td>
                <td className="py-1.5 text-right tabular-nums">{r.resultsCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative space-y-1.5">
        {rows.map((r, i) => {
          const isMe = r.userId === meId
          return (
            <div
              key={r.userId}
              className="flex items-center gap-3"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              style={{ minHeight: barH }}
            >
              <div className="w-28 sm:w-36 flex-shrink-0 text-sm text-neutral-700 truncate text-right">
                {r.displayName}
                {isMe && <span className="text-neutral-400"> — вы</span>}
              </div>
              <div className="flex-1 min-w-0" style={{ paddingBottom: gap / 2 }}>
                <svg viewBox={`0 0 300 ${barH}`} className="w-full" style={{ height: barH }} preserveAspectRatio="none" role="presentation">
                  <rect x={0} y={4} width={Math.max((r.level / max) * 300, 2)} height={barH - 8}
                        rx={4} fill={isMe ? ACCENT : MUTED_MARK} opacity={hover === null || hover === i ? 1 : 0.6} />
                </svg>
              </div>
              <div className="w-24 flex-shrink-0 text-sm tabular-nums text-neutral-900">
                {r.level.toFixed(2)}
                {!r.inScoring && <span className="ml-1 text-[10px] text-amber-600">калибр.</span>}
              </div>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

// ─── Участники по турнирам: столбцы одного тона ──────────────────────────────

export type Bar = { id: number; label: string; title: string; value: number; extra: string }

export function BarsChart({ bars, title, hint, unit }: {
  bars: Bar[]; title: string; hint?: string; unit: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720, H = 220, PAD_L = 30, PAD_R = 8, PAD_T = 10, PAD_B = 26
  const plotW = W - PAD_L - PAD_R, plotH = H - PAD_T - PAD_B

  const ticks = niceTicks(Math.max(...bars.map((b) => b.value), 1))
  const top = ticks[ticks.length - 1]
  // 2px зазор между соседними столбцами — иначе заливки сливаются в одну полосу.
  const slot = plotW / Math.max(bars.length, 1)
  const barW = Math.max(slot - 2, 3)
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH

  return (
    <ChartFrame
      title={title}
      hint={hint}
      table={
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-neutral-500 text-left"><th className="pb-1.5">Турнир</th><th className="pb-1.5 text-right">{unit}</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {bars.map((b) => (
              <tr key={b.id}><td className="py-1.5 pr-3">{b.title}</td><td className="py-1.5 text-right tabular-nums">{b.value}</td></tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className={LABEL_CLASS}>{t}</text>
            </g>
          ))}
          <line x1={PAD_L} x2={W - PAD_R} y1={y(0)} y2={y(0)} stroke={AXIS} strokeWidth={1} />

          {bars.map((b, i) => {
            const bx = PAD_L + i * slot + (slot - barW) / 2
            const bh = Math.max(y(0) - y(b.value), 2)
            return (
              <g key={b.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={bx} y={y(b.value)} width={barW} height={bh} rx={4}
                      fill={ACCENT} opacity={hover === null || hover === i ? 1 : 0.55} />
                <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill="transparent" />
              </g>
            )
          })}

          {bars.map((b, i) => (
            i % Math.max(1, Math.ceil(bars.length / 7)) === 0 || i === bars.length - 1 ? (
              <text key={b.id} x={PAD_L + i * slot + slot / 2} y={H - 8} textAnchor="middle" className={LABEL_CLASS}>
                {b.label}
              </text>
            ) : null
          ))}
        </svg>

        {hover !== null && (
          <Tooltip x={((PAD_L + hover * slot + slot / 2) / W) * 100} y={(y(bars[hover].value) / H) * 100}>
            <div className="font-semibold">{bars[hover].value} {unit}</div>
            <div className="opacity-75">{bars[hover].title}</div>
            <div className="opacity-75">{bars[hover].extra}</div>
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  )
}

// ─── Плитка показателя ───────────────────────────────────────────────────────

export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm px-4 py-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold text-neutral-900 tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-neutral-500 truncate">{sub}</div>}
    </div>
  )
}
