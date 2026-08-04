import type { PrismaClient, Prisma, ScoringMethod } from '@prisma/client'

/**
 * Оценка уровня участника и подсчёт командного счёта с гандикапом.
 * Формулы и обоснование — docs/logics.md, разделы 2.3-2.5.
 */

/**
 * Сколько турниров занимает калибровка. Пока замеров меньше, уровень участника
 * не определён: он выступает и борется в личном зачёте, но на командный счёт не влияет.
 * Это же защищает от накрутки — новый аккаунт исхода не решает.
 */
export const CALIBRATION_TOURNAMENTS = 3
/** Сколько последних результатов берём в личное среднее. */
export const BASELINE_WINDOW = 5
/** Предел прироста одного участника, доля от его уровня — чтобы выброс не решал матч. */
export const MAX_DEVIATION_RATIO = 0.5
/** Нижняя граница уровня, чтобы не делить на ноль. */
export const MIN_BASELINE = 1
/** Сила усадки к медиане сообщества — только для прикидки силы при распределении. */
const SHRINKAGE_K = 2
/** Ограничение выборки для медианы по упражнению. */
const COHORT_SAMPLE = 500

type Tx = PrismaClient | Prisma.TransactionClient

export type BaselineSnapshot = {
  /**
   * Уровень участника — среднее последних результатов. Используется для подсчёта прироста.
   * null, пока результатов нет вообще.
   */
  baseline: number | null
  /**
   * Прикидка силы для распределения по командам: то же среднее, но притянутое к медиане
   * сообщества, пока замеров мало. Нужна отдельно, потому что распределение отвечает
   * на вопрос «насколько человек силён» (про незнакомца лучшая догадка — «как все»),
   * а подсчёт — на вопрос «превзошёл ли человек себя», и там точка отсчёта только своя.
   */
  assignmentBaseline: number
  /** Сколько прошлых замеров учтено. */
  baselineN: number
  /** 1 — участник в зачёте, 0 — ещё калибруется. */
  weight: number
}

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

/** Округление до сотых: доля повторения решает исход, отбрасывать её нельзя. */
export const round2 = (n: number): number => Math.round(n * 100) / 100

export function weightFor(n: number): number {
  return n >= CALIBRATION_TOURNAMENTS ? 1 : 0
}

function toNumber(value: Prisma.Decimal | number | null): number {
  return value === null ? 0 : Number(value)
}

/**
 * Опорный уровень сообщества — используется как prior, пока у участника мало своей истории.
 * Здесь именно медиана, а не среднее: это статистика по популяции, где есть и 3 повторения,
 * и 34, и среднее по ней перекашивается. Величина внутренняя, участникам не показывается.
 */
async function cohortPrior(tx: Tx, exerciseId: number, before?: Date): Promise<number> {
  const finished = { status: 'finished' as const, ...(before ? { finishedAt: { lt: before } } : {}) }

  const byExercise = await tx.result.findMany({
    where:   { tournament: { exerciseId, ...finished } },
    select:  { finalRepetitions: true },
    orderBy: { submittedAt: 'desc' },
    take:    COHORT_SAMPLE,
  })
  if (byExercise.length > 0) return median(byExercise.map((r) => r.finalRepetitions))

  const overall = await tx.result.findMany({
    where:   { tournament: finished },
    select:  { finalRepetitions: true },
    orderBy: { submittedAt: 'desc' },
    take:    COHORT_SAMPLE,
  })
  return overall.length > 0 ? median(overall.map((r) => r.finalRepetitions)) : MIN_BASELINE
}

/**
 * Оценка уровня участника перед вступлением в турнир.
 *
 * Учитываются только результаты в ЗАВЕРШЁННЫХ турнирах — текущий результат в расчёт не идёт
 * никогда. Иначе отправку можно было бы использовать как разведку: послать заниженное число,
 * посмотреть назначение, исправить вверх.
 *
 * `before` нужен только для проигрывания истории задним числом (scripts/replay-scoring.ts):
 * без него replay видел бы результаты турниров, которые на тот момент ещё не прошли.
 */
export async function computeBaseline(
  tx: Tx,
  userId: number,
  exerciseId: number,
  before?: Date,
): Promise<BaselineSnapshot> {
  const where = {
    userId,
    tournament: { exerciseId, status: 'finished' as const, ...(before ? { finishedAt: { lt: before } } : {}) },
  }

  const [baselineN, recent, prior] = await Promise.all([
    tx.result.count({ where }),
    tx.result.findMany({
      where,
      select:  { finalRepetitions: true },
      orderBy: { submittedAt: 'desc' },
      take:    BASELINE_WINDOW,
    }),
    cohortPrior(tx, exerciseId, before),
  ])

  const own    = mean(recent.map((r) => r.finalRepetitions))
  const shrunk = (own * baselineN + prior * SHRINKAGE_K) / (baselineN + SHRINKAGE_K)

  return {
    baseline:           baselineN > 0 ? round2(Math.max(MIN_BASELINE, own)) : null,
    assignmentBaseline: round2(Math.max(MIN_BASELINE, shrunk)),
    baselineN,
    weight:             weightFor(baselineN),
  }
}

/** Детерминированный выбор команды при равных суммах — воспроизводим и проверяем. */
export function hashPick(tournamentId: number, userId: number): number {
  let h = 2166136261
  for (const value of [tournamentId, userId]) {
    h = Math.imul(h ^ value, 16777619)
  }
  return (h >>> 0) % 2
}

/**
 * Назначает команду новому участнику: ту, где меньше суммарная ожидаемая сила.
 *
 * Вызывать только внутри транзакции, где строка турнира уже заблокирована
 * (см. lockTournament) — иначе одновременные отправки могут попасть в одну команду.
 */
export async function pickTeamForJoin(tx: Tx, tournamentId: number, userId: number): Promise<number | null> {
  const teams = await tx.team.findMany({ where: { tournamentId }, orderBy: { ordinal: 'asc' } })
  if (teams.length !== 2) return null

  // Балансируем по прикидке силы, а не по уровню для подсчёта: у калибрующихся участников
  // уровня ещё нет, но в команду их распределить всё равно надо.
  const sums = await tx.participation.groupBy({
    by:    ['teamId'],
    where: { tournamentId, leftAt: null },
    _sum:  { assignmentBaseline: true },
  })
  const expected = teams.map((team) => {
    const row = sums.find((s) => s.teamId === team.id)
    return toNumber(row?._sum.assignmentBaseline ?? null)
  })

  if (expected[0] === expected[1]) return teams[hashPick(tournamentId, userId)].id
  return expected[0] < expected[1] ? teams[0].id : teams[1].id
}

/** Блокирует строку турнира до конца транзакции, чтобы сериализовать назначение команд. */
export async function lockTournament(tx: Prisma.TransactionClient, tournamentId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM tournaments WHERE id = ${tournamentId} FOR UPDATE`
}

// ─── Подсчёт командного счёта ────────────────────────────────────────────────

export type ScoringRow = {
  teamId: number
  finalRepetitions: number
  baseline: number | null
  weight: number
}

export type TeamScore = {
  teamId: number
  /** Σ вес × baseline — ожидание по составу. */
  expected: number
  /** Σ вес × финальные повторения. */
  actual: number
  /** Итог по выбранному режиму подсчёта. */
  score: number
  /** Сырая сумма повторений, для отображения. */
  rawSum: number
  membersCount: number
}

export type TournamentScore = {
  teams: TeamScore[]
  winnerTeamId: number | null
  /** Фора, начисленная более слабой по составу команде. */
  handicap: number
  handicapTeamId: number | null
  /** Метод, по которому фактически посчитали (может отличаться из-за отката на SUM). */
  appliedMethod: ScoringMethod
  /** true — истории не хватило, турнир посчитан как калибровочный по сырой сумме. */
  isCalibration: boolean
}

function isDeviationMethod(method: ScoringMethod): boolean {
  return method === 'DEVIATION_SUM' || method === 'DEVIATION_AVG'
}

/** Взвешенное отклонение от baseline с обрезкой, чтобы один выброс не решал матч. */
export function deviationOf(row: ScoringRow): number {
  if (row.baseline === null || row.weight === 0) return 0
  const cap = Math.max(MIN_BASELINE, row.baseline * MAX_DEVIATION_RATIO)
  const raw = Math.min(cap, Math.max(-cap, row.finalRepetitions - row.baseline))
  return row.weight * raw
}

/**
 * Считает счёт обеих команд.
 *
 * Откат на SUM происходит, если у выбранного режима нет данных: суммарный вес обеих команд
 * равен нулю (все участники без истории — например, первый турнир по новому упражнению).
 * Без отката такой турнир вырождался бы в 0:0.
 */
export function scoreTournament(
  method: ScoringMethod,
  teamIds: number[],
  rows: ScoringRow[],
): TournamentScore {
  const totalWeight = rows.reduce((acc, r) => acc + r.weight, 0)
  // rows.length > 0 обязательно: у пустого турнира суммарный вес тоже ноль, но это значит
  // «ещё никто не сдал», а не «ни у кого нет истории». Без этой проверки любой турнир
  // до первого результата объявлялся калибровочным.
  const isCalibration = isDeviationMethod(method) && rows.length > 0 && totalWeight === 0
  const appliedMethod: ScoringMethod = isCalibration ? 'SUM' : method

  const teams: TeamScore[] = teamIds.map((teamId) => {
    const teamRows = rows.filter((r) => r.teamId === teamId)
    const expected = teamRows.reduce((acc, r) => acc + r.weight * (r.baseline ?? 0), 0)
    const actual   = teamRows.reduce((acc, r) => acc + r.weight * r.finalRepetitions, 0)
    const rawSum   = teamRows.reduce((acc, r) => acc + r.finalRepetitions, 0)
    const weightSum = teamRows.reduce((acc, r) => acc + r.weight, 0)
    const deviation = teamRows.reduce((acc, r) => acc + deviationOf(r), 0)

    let score: number
    switch (appliedMethod) {
      case 'DEVIATION_SUM': score = deviation; break
      case 'DEVIATION_AVG': score = weightSum > 0 ? deviation / weightSum : 0; break
      case 'AVERAGE':       score = teamRows.length > 0 ? rawSum / teamRows.length : 0; break
      default:              score = rawSum
    }

    return {
      teamId,
      expected:     round2(expected),
      actual:       round2(actual),
      score:        round2(score),
      rawSum,
      membersCount: teamRows.length,
    }
  })

  const [a, b] = teams
  let winnerTeamId: number | null = null
  if (teams.length === 2 && a.score !== b.score) {
    winnerTeamId = a.score > b.score ? a.teamId : b.teamId
  }

  // Фора начисляется команде с меньшим ожиданием — это отображаемая форма того же
  // сравнения отклонений, по которому определён победитель.
  let handicap = 0
  let handicapTeamId: number | null = null
  if (teams.length === 2 && !isCalibration && isDeviationMethod(appliedMethod)) {
    handicap = round2(Math.abs(a.expected - b.expected))
    if (handicap > 0) handicapTeamId = a.expected < b.expected ? a.teamId : b.teamId
  }

  return { teams, winnerTeamId, handicap, handicapTeamId, appliedMethod, isCalibration }
}

/** Превращает результаты турнира в строки для подсчёта. */
export function toScoringRows(
  results: { teamId: number; finalRepetitions: number; participation: { baseline: Prisma.Decimal | null; weight: Prisma.Decimal } | null }[],
): ScoringRow[] {
  return results.map((r) => ({
    teamId:           r.teamId,
    finalRepetitions: r.finalRepetitions,
    baseline:         r.participation?.baseline == null ? null : Number(r.participation.baseline),
    weight:           r.participation ? Number(r.participation.weight) : 0,
  }))
}
