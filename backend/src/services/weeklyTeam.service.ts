import type { PrismaClient, Prisma } from '@prisma/client'
import { BASELINE_WINDOW, hashPick, mean, median, round2 } from './scoring.service.js'
import { weekKey, weekRange } from './week.service.js'

/**
 * Недельные команды: все участники автоматически делятся на две равные по силе команды.
 *
 * Команда назначается в момент ПЕРВОГО подхода недели и больше не меняется. Это то же правило,
 * что было в турнирах, и по той же причине: человек не знает заранее, куда попадёт, поэтому
 * не может уйти к тем, кто выигрывает. Живая таблица при этом остаётся открытой — влиять
 * на своё распределение всё равно невозможно.
 *
 * Балансировка жадная: в команду с меньшей суммой уровней. При равенстве — детерминированный
 * выбор по хешу, чтобы результат был воспроизводим и проверяем.
 */

export const TEAM_NAMES = ['Синие', 'Красные'] as const

type Tx = PrismaClient | Prisma.TransactionClient

/**
 * Уровень участника на начало недели — среднее его лучших результатов за прошлые недели.
 *
 * Считается строго по неделям ДО текущей: возьми текущую, и человек балансировался бы
 * по результату, которого ещё не показал.
 */
export async function levelBeforeWeek(tx: Tx, userId: number, exerciseId: number, when: Date): Promise<number | null> {
  const week = weekKey(when)
  const { from } = weekRange(when)

  // Турнирные результаты идут в уровень наравне с подходами.
  //
  // Раньше здесь читались только подходы, и человек с годом турниров за спиной выходил на
  // балансировку как новичок: у Фёдора двенадцать турнирных недель по подтягиваниям, а
  // уровень считался по единственной неделе дневника. Хуже того, показанный ему на экране
  // уровень считается в другом месте (`weeklyBests`) и турниры учитывает — то есть два
  // числа на одной странице расходились.
  //
  // Неделя у результата — по дате отправки: турниры шли неделю, и это их неделя.
  const [sets, results] = await Promise.all([
    tx.workoutSet.findMany({
      where:  { userId, exerciseId, deletedAt: null, performedOn: { lt: from } },
      select: { repetitions: true, performedOn: true },
    }),
    tx.result.findMany({
      where:  {
        userId,
        tournament:  { exerciseId, status: 'finished', deletedAt: null },
        submittedAt: { lt: from },
      },
      select: { finalRepetitions: true, submittedAt: true },
    }),
  ])
  if (sets.length === 0 && results.length === 0) return null

  const bests = new Map<string, number>()
  const bump = (date: Date, reps: number) => {
    const k = weekKey(date)
    if (k >= week) return
    bests.set(k, Math.max(bests.get(k) ?? 0, reps))
  }
  for (const s of sets) bump(s.performedOn, s.repetitions)
  for (const r of results) bump(r.submittedAt, r.finalRepetitions)

  const ordered = [...bests.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v)
  if (ordered.length === 0) return null
  return round2(mean(ordered.slice(-BASELINE_WINDOW)))
}

export type TeamScope = 'ABSOLUTE' | 'PROGRESS'

/**
 * Куда определить человека в конкретном зачёте.
 *
 * Правила разные, потому что зачёты разные.
 *
 * ABSOLUTE — счёт складывается из повторений, значит команду делает суммарная сила.
 * Делим жадно: туда, где перекос сумм окажется меньше. Про неизвестный уровень — ниже.
 *
 * PROGRESS — счёт это СРЕДНИЙ прирост, а ожидаемый прирост у всех одинаковый и нулевой:
 * уровень и есть среднее прошлых недель, отклониться от него вверх и вниз равновероятно.
 * Складывать там нечего, и «сильная» команда никакого преимущества не даёт. Что действительно
 * решает — сколько людей в команде: среднее по двоим скачет вдвое сильнее, чем по четверым,
 * и команда поменьше выигрывает и проигрывает случайностью. Поэтому равняем численность,
 * а сумма уровней идёт лишь вторым признаком — чтобы силачи не собрались в кучу и таблица
 * не выглядела странно.
 */
export type PickReason =
  /** Ушёл туда, где перекос сил окажется меньше. */
  | 'gap'
  /** Силы равны — выровняли по числу людей. */
  | 'count'
  /** Всё равно куда — решил жребий (детерминированный, по хешу). */
  | 'hash'

function pickTeam(
  scope: TeamScope,
  side: { sum: number; count: number }[],
  myLevel: number,
  exerciseId: number,
  userId: number,
): { team: number; reason: PickReason } {
  // Ничьи в двух зачётах ломаем по-разному.
  //
  // Иначе составы часто совпадают: правила расходятся не всегда, а при равенстве оба
  // спрашивают один и тот же хеш и получают один ответ. Ничья — это место, где выбор и так
  // произволен, поэтому развести её ничего не стоит, а смысл разных составов от этого
  // появляется чаще: болеть приходится за разных людей.
  const tie = scope === 'PROGRESS' ? hashPick(exerciseId + 7919, userId) : hashPick(exerciseId, userId)

  if (scope === 'PROGRESS') {
    if (side[0].count !== side[1].count) return { team: side[0].count < side[1].count ? 0 : 1, reason: 'count' }
    if (side[0].sum !== side[1].sum) return { team: side[0].sum < side[1].sum ? 0 : 1, reason: 'gap' }
    return { team: tie, reason: 'hash' }
  }

  // Куда бы ни попал человек, он делает свою команду тяжелее ровно на свой уровень. Значит
  // выбор минимизирующий перекос — это выбор команды с меньшей суммой; считаем явно, чтобы
  // правило читалось как правило, а не как следствие.
  const gapIfBlue = Math.abs((side[0].sum + myLevel) - side[1].sum)
  const gapIfRed  = Math.abs(side[0].sum - (side[1].sum + myLevel))
  if (gapIfBlue !== gapIfRed) return { team: gapIfBlue < gapIfRed ? 0 : 1, reason: 'gap' }
  // Силы равны — выравниваем по числу людей, иначе новички соберутся в одной команде.
  if (side[0].count !== side[1].count) return { team: side[0].count < side[1].count ? 0 : 1, reason: 'count' }
  return { team: tie, reason: 'hash' }
}

async function assignScope(
  tx: Tx,
  userId: number,
  exerciseId: number,
  when: Date,
  scope: TeamScope,
  level: number | null,
): Promise<number> {
  const week = weekKey(when)
  const { from, to } = weekRange(when)

  const [rows, thisWeek] = await Promise.all([
    tx.weeklyTeam.findMany({
      where:  { exerciseId, weekKey: week, scope },
      select: { userId: true, team: true, level: true },
    }),
    tx.workoutSet.groupBy({
      by:    ['userId'],
      where: { exerciseId, deletedAt: null, performedOn: { gte: from, lte: to } },
      _max:  { repetitions: true },
    }),
  ])
  const bestThisWeek = new Map(thisWeek.map((r) => [r.userId, r._max.repetitions ?? 0]))

  /**
   * За кого считать человека, у которого уровня ещё нет.
   *
   * Сначала — по его результату этой недели. Он к этому моменту уже есть: в команду человека
   * определяют при первом подходе, то есть подход уже записан. И это ровно то число, которым
   * его посчитает фора, — а раз оценка одна и та же, балансировка и зачёт не спорят.
   *
   * Так было не всегда, и спор выходил дорогой. 13 августа на брусьях у обоих уже назначенных
   * уровня не было, медиана пустого множества дала ноль, обе команды «весили» ноль, вышла
   * ничья — и третьего участника бросило в синие монеткой. Фора после этого посчиталась по
   * настоящим результатам и составила 34 повторения.
   *
   * Медиана уже назначенных остаётся запасным ответом — на случай, когда результата почему-то
   * нет вовсе. Ноль последним: сравнивать тогда всё равно не с чем.
   */
  const known = rows.map((r) => r.level).filter((l) => l !== null).map(Number)
  const typical = known.length > 0 ? median(known) : 0
  const levelOf = (id: number, l: number | null) => l ?? bestThisWeek.get(id) ?? typical

  const side = [0, 1].map((t) => {
    const mine = rows.filter((r) => r.team === t)
    return {
      sum:   mine.reduce((a, r) => a + levelOf(r.userId, r.level === null ? null : Number(r.level)), 0),
      count: mine.length,
    }
  })

  const { team } = pickTeam(scope, side, levelOf(userId, level), exerciseId, userId)
  await tx.weeklyTeam.create({ data: { userId, exerciseId, weekKey: week, scope, team, level } })
  return team
}

/**
 * Назначает участнику команды на неделю — по одной в каждом зачёте.
 *
 * Вызывать внутри транзакции: без сериализации две одновременные первые отправки увидят
 * одинаковые суммы и уедут в одну команду.
 *
 * В «Прогресс» человек попадает не сразу: пока прошлых недель нет, прироста у него быть не
 * может, и место в той таблице ему нечем занять. Появится на следующей неделе — вместе с
 * первым настоящим приростом.
 */
export async function ensureWeeklyTeams(
  tx: Tx,
  userId: number,
  exerciseId: number,
  when: Date,
): Promise<{ absolute: number; progress: number | null; level: number | null }> {
  const week = weekKey(when)
  const existing = await tx.weeklyTeam.findMany({ where: { userId, exerciseId, weekKey: week } })
  const found = (scope: TeamScope) => existing.find((r) => r.scope === scope)

  const level = existing.length > 0
    ? (existing[0].level === null ? null : Number(existing[0].level))
    : await levelBeforeWeek(tx, userId, exerciseId, when)

  const absolute = found('ABSOLUTE')?.team
    ?? await assignScope(tx, userId, exerciseId, when, 'ABSOLUTE', level)

  const progress = found('PROGRESS')?.team
    ?? (level === null ? null : await assignScope(tx, userId, exerciseId, when, 'PROGRESS', level))

  return { absolute, progress: progress ?? null, level }
}

/** Команды всех участников недели в одном зачёте — для таблиц. */
export async function teamsForWeek(
  prisma: PrismaClient,
  exerciseId: number,
  week: string,
  scope: TeamScope = 'ABSOLUTE',
) {
  const rows = await prisma.weeklyTeam.findMany({ where: { exerciseId, weekKey: week, scope } })
  return new Map(rows.map((r) => [r.userId, { team: r.team, level: r.level === null ? null : Number(r.level) }]))
}

// ─── Как собрались составы ───────────────────────────────────────────────────

export type AssignmentStep = {
  userId: number
  displayName: string
  /** Уровень по прошлым неделям. null — выступает впервые. */
  level: number | null
  /** Каким числом его посчитали при делении. */
  estimate: number
  /** Откуда это число: из истории, из результата этой недели или из медианы уже назначенных. */
  estimateFrom: 'history' | 'result' | 'median'
  /** Суммы и численность команд ДО его прихода. */
  sumBefore: [number, number]
  countBefore: [number, number]
  team: number
  reason: PickReason
  /** Совпал ли пересчёт с тем, что записано. Расхождение — повод не верить объяснению. */
  matchesStored: boolean
}

/**
 * Восстанавливает, как собирался состав: кто пришёл, с каким числом и почему попал именно сюда.
 *
 * Не хранится, а проигрывается заново по `weekly_teams`: там есть порядок прихода, уровень на
 * тот момент и итоговая команда. Решение принимает та же `pickTeam`, что и при настоящем
 * назначении, поэтому объяснение не может разойтись с правилом — разойтись может только вход,
 * и на этот случай каждый шаг сверяется с записанной командой.
 *
 * Единственная вольность: человеку без уровня подставляется его ПЕРВЫЙ подход недели, а не
 * лучший. В момент назначения других подходов у него ещё не было, так что это ровно то число,
 * которым его тогда и посчитали.
 */
export async function explainAssignment(
  prisma: PrismaClient,
  exerciseId: number,
  when: Date,
  scope: TeamScope = 'ABSOLUTE',
): Promise<AssignmentStep[]> {
  const week = weekKey(when)
  const { from, to } = weekRange(when)

  const [rows, sets] = await Promise.all([
    prisma.weeklyTeam.findMany({
      where:   { exerciseId, weekKey: week, scope },
      orderBy: { createdAt: 'asc' },
      select:  { userId: true, team: true, level: true, user: { select: { fullName: true } } },
    }),
    prisma.workoutSet.findMany({
      where:   { exerciseId, deletedAt: null, performedOn: { gte: from, lte: to } },
      orderBy: { createdAt: 'asc' },
      select:  { userId: true, repetitions: true },
    }),
  ])

  const firstOfWeek = new Map<number, number>()
  for (const s of sets) if (!firstOfWeek.has(s.userId)) firstOfWeek.set(s.userId, s.repetitions)

  const steps: AssignmentStep[] = []
  const placed: { userId: number; team: number; level: number | null; estimate: number }[] = []

  for (const row of rows) {
    const known = placed.map((p) => p.level).filter((l): l is number => l !== null)
    const typical = known.length > 0 ? median(known) : 0

    const level = row.level === null ? null : Number(row.level)
    const fromResult = firstOfWeek.get(row.userId)
    const estimate = level ?? fromResult ?? typical
    const estimateFrom: AssignmentStep['estimateFrom'] =
      level !== null ? 'history' : fromResult !== undefined ? 'result' : 'median'

    const side = [0, 1].map((t) => {
      const mine = placed.filter((p) => p.team === t)
      return { sum: mine.reduce((a, p) => a + p.estimate, 0), count: mine.length }
    })

    const { team, reason } = pickTeam(scope, side, estimate, exerciseId, row.userId)

    steps.push({
      userId:      row.userId,
      displayName: row.user.fullName,
      level,
      estimate:    round2(estimate),
      estimateFrom,
      sumBefore:   [round2(side[0].sum), round2(side[1].sum)],
      countBefore: [side[0].count, side[1].count],
      // Показываем ЗАПИСАННУЮ команду, а не пересчитанную: человек видит на экране её.
      team:          row.team,
      reason,
      matchesStored: team === row.team,
    })

    placed.push({ userId: row.userId, team: row.team, level, estimate })
  }

  return steps
}
