import type { PrismaClient } from '@prisma/client'
import { BASELINE_WINDOW, mean, round2 } from './scoring.service.js'
import { weekEndsAt, weekKey, weekLabel, weekRange } from './week.service.js'
import { clubsForWeek } from './club.service.js'
import { weeklyBests as history } from './weeklyHistory.service.js'
import { TEAM_NAMES, teamsForWeek, explainAssignment } from './weeklyTeam.service.js'
import type { AssignmentStep } from './weeklyTeam.service.js'

/**
 * Недельный зачёт по упражнению.
 *
 * Соревнование не создаётся администратором и не хранится как сущность: неделя есть всегда,
 * а результат недели — лучший подход участника за эту неделю.
 *
 * Таблиц две, потому что одна не может быть честной сразу для всех:
 *
 * - «Абсолют» — по сырым повторениям. Здесь выигрывает самый сильный, и это правильно:
 *   иначе рекорд обесценивается.
 * - «Прогресс» — по превышению своего обычного уровня. Здесь у новичка с 8 повторениями
 *   те же шансы, что у ветерана с 30. Без этой таблицы слабые участники не имеют цели вовсе.
 */

/** Сколько недель истории смотрим для уровня. */
const LEVEL_WEEKS = 26

export type WeeklyEntry = {
  userId: number
  displayName: string
  avatarUrl: string | null
  /** Лучший подход недели — он и есть результат. */
  best: number
  /** Сколько подходов сделано за неделю. */
  sets: number
  /** Суммарный объём за неделю — справочно, в зачёт не идёт. */
  volume: number
  /** Уровень: среднее лучших результатов прошлых недель, а в первую неделю — свой же результат. */
  level: number
  /**
   * Уровень с учётом этой недели — тот, с которым человек войдёт в следующую.
   *
   * Считается здесь, а не отдельным сервисом, только потому, что история прошлых недель уже
   * поднята в этой же функции: разбору недели нужен ответ на вопрос «что этот результат
   * изменил», и второй проход по 26 неделям ради него был бы чистой платой за разделение.
   */
  levelAfter: number
  /** Прирост к своему уровню. В первую неделю всегда 0: сравнивать не с чем. */
  gain: number
  /** Сколько прошлых недель попало в уровень. 0 — человек выступает впервые. */
  weeksCounted: number
  /** Команда недели: 0 — синие, 1 — красные. null, если назначения нет. */
  team: number | null
  /** Видео зачётного подхода: результат в таблице должен быть проверяемым на месте. */
  videoUrl: string | null
}

export type TeamStanding = {
  team: number
  name: string
  members: number
  /** Сумма лучших результатов — привычная цифра. */
  total: number
  /** Ожидание по составу: сумма уровней. По разнице начисляется фора. */
  expected: number
  /** Фора, начисленная более слабой по составу команде. */
  handicap: number
  /** Средний прирост зачётных участников — счёт в таблице «Прогресс». */
  avgGain: number
  counted: number
}

export type ClubStanding = {
  clubId: number
  name: string
  members: number
  /** Средний прирост участников клуба — по нему и определяется место. */
  avgGain: number
  /** Лучший результат клуба за неделю — справочно. */
  best: number
  /** Сколько участников клуба идёт в счёт прогресса: у остальных первая неделя. */
  counted: number
}

export type WeeklyStandings = {
  exercise: { id: number; name: string; measurement: 'REPS' | 'MINUTES' }
  week: { key: string; label: string; from: string; to: string; endsAt: string; isCurrent: boolean }
  absolute: WeeklyEntry[]
  /** Только те, кому есть с чем сравнивать: в первую неделю прироста не существует. */
  progress: WeeklyEntry[]
  /** Команды «Абсолюта». */
  teams: TeamStanding[]
  /** Команды «Прогресса» — состав другой, и это намеренно. */
  progressTeams: TeamStanding[]
  /**
   * Как собирались составы: кто пришёл, с каким числом и почему попал именно сюда.
   *
   * Автоматическое деление — единственное на странице, чего человек не выбирал сам. Показать
   * его расчёт дешевле, чем каждый раз объяснять, почему восемнадцать повторений оказались
   * рядом с двадцатью пятью, а не с тринадцатью.
   */
  assignment: { absolute: AssignmentStep[]; progress: AssignmentStep[] }
  clubs: ClubStanding[]
}

/**
 * Лучший результат каждого участника за каждую неделю — основа и результата, и уровня.
 *
 * Живёт в отдельном сервисе, потому что тем же самым пользуется страница графиков: если бы
 * каждая считала историю по-своему, показанный уровень разошёлся бы с тем, по которому
 * реально начисляются награды.
 */
async function weeklyBests(prisma: PrismaClient, exerciseId: number, until: Date) {
  return history(prisma, exerciseId, until, LEVEL_WEEKS)
}

export async function getWeeklyStandings(
  prisma: PrismaClient,
  exerciseId: number,
  when = new Date(),
): Promise<WeeklyStandings | null> {
  const exercise = await prisma.exercise.findFirst({ where: { id: exerciseId, deletedAt: null } })
  if (!exercise) return null

  const key = weekKey(when)
  const { from, to } = weekRange(when)
  const byUser = await weeklyBests(prisma, exerciseId, to)

  const entries: WeeklyEntry[] = []
  for (const [userId, row] of byUser) {
    if (row.deleted) continue
    const thisWeek = row.weeks.get(key)
    if (!thisWeek) continue

    /**
     * Уровень считается по ПРОШЛЫМ неделям: результат текущей недели в него не входит,
     * иначе прирост всегда стремился бы к нулю — человек сравнивался бы сам с собой.
     *
     * У кого прошлых недель ещё нет, уровень равен показанному сейчас результату. Раньше
     * такой человек три недели ждал «калибровки»: в «Прогрессе» его не было вовсе, а в
     * командный зачёт он входил нулевым ожиданием и приносил своей команде незаслуженную
     * фору. Три недели ожидания — это месяц в компании из четырёх человек, и всё это время
     * новичок видит, что он как будто не участвует.
     *
     * Цена решения названа прямо: в свою первую неделю человек показывает прирост 0 —
     * сравнивать не с чем. Это честнее, чем прочерк, и не мешает ему участвовать везде.
     */
    const past = [...row.weeks.entries()]
      .filter(([k]) => k < key)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, w]) => w.best)
    const window = past.slice(-BASELINE_WINDOW)
    const level = round2(window.length > 0 ? mean(window) : thisWeek.best)

    entries.push({
      userId,
      displayName: row.name,
      avatarUrl:   row.avatar,
      best:        thisWeek.best,
      sets:        thisWeek.sets,
      volume:      thisWeek.volume,
      level,
      // Окно то же самое, просто сдвинутое на неделю вперёд: результат этой недели уже внутри.
      levelAfter:  round2(mean([...past, thisWeek.best].slice(-BASELINE_WINDOW))),
      gain:        round2(thisWeek.best - level),
      weeksCounted: past.length,
      team: null as number | null,
      videoUrl: thisWeek.bestVideoUrl,
    })
  }

  // ─── Командный зачёт ───────────────────────────────────────────────────────
  // Составы собраны автоматически при первых подходах недели, поэтому здесь остаётся
  // только посчитать.
  //
  // «Абсолют» — сумма результатов плюс фора по разнице ожидаемых сил: балансировка на входе
  // не бывает идеальной, и остаток компенсируется арифметикой.
  // «Прогресс» — СРЕДНИЙ прирост, а не сумма: иначе команда с большим числом зачётных
  // участников выигрывала бы численностью.
  const [absTeamByUser, progTeamByUser, absSteps, progSteps] = await Promise.all([
    teamsForWeek(prisma, exerciseId, key, 'ABSOLUTE'),
    teamsForWeek(prisma, exerciseId, key, 'PROGRESS'),
    explainAssignment(prisma, exerciseId, when, 'ABSOLUTE'),
    explainAssignment(prisma, exerciseId, when, 'PROGRESS'),
  ])
  for (const e of entries) e.team = absTeamByUser.get(e.userId)?.team ?? null

  /**
   * Чего ждём от человека в этой неделе.
   *
   * Обычно это его уровень. У новичка уровня ещё нет, и раньше он входил в ожидание нулём —
   * а результат его при этом считался полностью. Команда с новичком выглядела слабой ровно
   * настолько, насколько он силён, и получала фору за силу: в неделю 2026-W33 синие получили
   * +8 за то, что Сергей, подтянувшийся 25 раз, был засчитан как ноль.
   *
   * Поэтому пока уровень неизвестен, ожидание равно показанному результату. Тогда новичок
   * не даёт команде ни форы, ни штрафа, и это не приблизительно, а точно: перевес в зачёте
   * равен (свой результат − своё ожидание) одной команды минус то же самое у другой, так что
   * человек, у которого эти два числа совпали, добавляет к перевесу ровно ноль.
   *
   * Балансировка составов решает ту же задачу своим способом: там человек ещё ничего не
   * показал, поэтому неизвестному приписывается медиана уже назначенных — см. `ensureWeeklyTeam`.
   *
   * Уровень берём тот же, что показан человеку в таблице, а не снимок из `weekly_teams`.
   * Снимок хранит, по чему делили составы в понедельник, — это запись о прошлом, и она
   * может расходиться с сегодняшним знанием. Фора, посчитанная по одному числу рядом с
   * показанным другим, необъяснима: именно на этом расхождении и вскрылось, что турнирная
   * история в снимок не попадала вовсе.
   */
  const expectedOf = (e: WeeklyEntry) => e.level

  /**
   * В счёт прогресса идут только те, кому есть с чем сравнивать.
   *
   * У человека в его первую неделю прирост равен нулю по построению — не потому, что он
   * стоял на месте, а потому, что сравнивать не с чем. Средний прирост команды такой ноль
   * тянет вниз, то есть получить новичка в состав означало бы штраф в «Прогрессе». Это
   * ровно наоборот тому, ради чего таблица заведена.
   *
   * В таблице он при этом виден, с пометкой «первая неделя», и в «Абсолюте» участвует
   * полностью: там его результат — такой же результат, как у всех.
   */
  const comparable = (e: WeeklyEntry) => e.weeksCounted > 0

  const aggregate = (members: WeeklyEntry[], t: number): TeamStanding => {
    const gains = members.map((e) => e.gain)
    return {
      team:     t,
      name:     TEAM_NAMES[t],
      members:  members.length,
      total:    members.reduce((a, e) => a + e.best, 0),
      expected: round2(members.reduce((a, e) => a + expectedOf(e), 0)),
      handicap: 0,
      avgGain:  gains.length ? round2(mean(gains)) : 0,
      counted:  gains.length,
    }
  }

  // «Абсолют»: сумма результатов плюс фора по разнице ожиданий.
  const teams = [0, 1].map((t) => aggregate(entries.filter((e) => e.team === t), t))
  const gap = round2(Math.abs(teams[0].expected - teams[1].expected))
  teams[teams[0].expected <= teams[1].expected ? 0 : 1].handicap = gap

  /**
   * «Прогресс»: свой состав и свои участники.
   *
   * Форы здесь нет и быть не может — счёт это средний прирост, а ожидаемый прирост у всех
   * нулевой, компенсировать нечего. Участвуют только те, у кого есть прошлые недели: в свою
   * первую неделю человек не показывает ни роста, ни спада, и место в этой таблице ему
   * нечем занять.
   */
  const progressEntries = entries
    .filter(comparable)
    .map((e) => ({ ...e, team: progTeamByUser.get(e.userId)?.team ?? null }))
  const progressTeams = [0, 1].map((t) => aggregate(progressEntries.filter((e) => e.team === t), t))

  // ─── Межклубный зачёт ──────────────────────────────────────────────────────
  // Счёт клуба — СРЕДНИЙ прирост его участников, а не сумма: иначе большой клуб выигрывал бы
  // численностью, а не тем, как занимались люди.
  //
  // В счёт идут только те, у кого уровень уже определён: у остальных прироста просто нет.
  const clubByUser = await clubsForWeek(prisma, entries.map((e) => e.userId), key)
  const clubAgg = new Map<number, { name: string; gains: number[]; members: number; best: number }>()
  for (const e of entries) {
    const club = clubByUser.get(e.userId)
    if (!club) continue
    const row = clubAgg.get(club.id) ?? { name: club.name, gains: [], members: 0, best: 0 }
    row.members += 1
    row.best = Math.max(row.best, e.best)
    if (comparable(e)) row.gains.push(e.gain)
    clubAgg.set(club.id, row)
  }
  const clubs: ClubStanding[] = [...clubAgg.entries()]
    .map(([clubId, v]) => ({
      clubId,
      name:    v.name,
      members: v.members,
      counted: v.gains.length,
      best:    v.best,
      avgGain: v.gains.length ? round2(mean(v.gains)) : 0,
    }))
    // Клубы, где ещё не с кем сравнивать, показываем внизу.
    .sort((a, b) => (b.counted > 0 ? 1 : 0) - (a.counted > 0 ? 1 : 0) || b.avgGain - a.avgGain)

  return {
    exercise: { id: exercise.id, name: exercise.name, measurement: exercise.measurement },
    week: {
      key,
      label:     weekLabel(when),
      from:      from.toISOString().slice(0, 10),
      to:        to.toISOString().slice(0, 10),
      endsAt:    weekEndsAt(when).toISOString(),
      isCurrent: weekKey(new Date()) === key,
    },
    absolute: [...entries].sort((a, b) => b.best - a.best || a.displayName.localeCompare(b.displayName)),
    // В «Прогрессе» участвуют только те, у кого есть прошлые недели, и команда у них своя.
    progress: [...progressEntries]
      .sort((a, b) => b.gain - a.gain || a.displayName.localeCompare(b.displayName)),
    teams,
    progressTeams,
    assignment: { absolute: absSteps, progress: progSteps },
    clubs,
  }
}
