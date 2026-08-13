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
export async function levelBeforeWeek(tx: Tx, userId: number, exerciseId: number, week: string): Promise<number | null> {
  const { from } = weekRange(new Date())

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

/**
 * Возвращает команду участника на неделю, назначая её при первом обращении.
 *
 * Вызывать внутри транзакции: без сериализации две одновременные первые отправки увидят
 * одинаковые суммы и уедут в одну команду.
 */
export async function ensureWeeklyTeam(
  tx: Tx,
  userId: number,
  exerciseId: number,
  week: string,
): Promise<{ team: number; level: number | null; assigned: boolean }> {
  const existing = await tx.weeklyTeam.findUnique({
    where: { userId_exerciseId_weekKey: { userId, exerciseId, weekKey: week } },
  })
  if (existing) {
    return { team: existing.team, level: existing.level === null ? null : Number(existing.level), assigned: false }
  }

  const level = await levelBeforeWeek(tx, userId, exerciseId, week)

  const rows = await tx.weeklyTeam.findMany({
    where:  { exerciseId, weekKey: week },
    select: { team: true, level: true },
  })

  /**
   * За кого считать человека, о котором мы ещё ничего не знаем.
   *
   * Раньше он шёл нулём, и это ломало балансировку в очевидную сторону: команда с новичком
   * выглядела слабой, и следующий сильный участник уходил туда же. Ровно так и вышло в
   * неделю 2026-W33 — синие собрали 31, 25 и 15 против 17 и 16 у красных, потому что Сергей
   * числился нулём и «облегчал» свою команду на всю свою силу.
   *
   * Берём медиану уровней тех, кто уже назначен на эту неделю: «неизвестный — вероятно,
   * обычный». Медиана, а не среднее, — выборка крошечная, и один силач её перекашивает.
   * Если известных нет вообще, ноль безвреден: сравнивать всё равно не с чем.
   */
  const known = rows.map((r) => r.level).filter((l): l is NonNullable<typeof l> => l !== null).map(Number)
  const typical = known.length > 0 ? median(known) : 0
  const levelOf = (l: number | null) => l ?? typical

  const side = [0, 1].map((t) => {
    const mine = rows.filter((r) => r.team === t)
    return { sum: mine.reduce((a, r) => a + levelOf(r.level === null ? null : Number(r.level)), 0), count: mine.length }
  })

  // Куда бы ни попал человек, он делает свою команду тяжелее ровно на свой уровень. Значит
  // выбор минимизирующий перекос — это выбор команды с меньшей суммой; считаем явно, чтобы
  // правило читалось как правило, а не как следствие.
  const mySide = levelOf(level)
  const gapIfBlue = Math.abs((side[0].sum + mySide) - side[1].sum)
  const gapIfRed  = Math.abs(side[0].sum - (side[1].sum + mySide))

  let team: number
  if (gapIfBlue !== gapIfRed) {
    team = gapIfBlue < gapIfRed ? 0 : 1
  } else if (side[0].count !== side[1].count) {
    // Силы равны — выравниваем по числу людей, иначе новички соберутся в одной команде.
    team = side[0].count < side[1].count ? 0 : 1
  } else {
    team = hashPick(exerciseId, userId)
  }

  await tx.weeklyTeam.create({ data: { userId, exerciseId, weekKey: week, team, level } })
  return { team, level, assigned: true }
}

/** Команды всех участников недели — для таблиц зачёта. */
export async function teamsForWeek(prisma: PrismaClient, exerciseId: number, week: string) {
  const rows = await prisma.weeklyTeam.findMany({ where: { exerciseId, weekKey: week } })
  return new Map(rows.map((r) => [r.userId, { team: r.team, level: r.level === null ? null : Number(r.level) }]))
}
