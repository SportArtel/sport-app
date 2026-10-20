import type { PrismaClient } from '@prisma/client'
import { BASELINE_WINDOW, mean, round2 } from './scoring.service.js'
import { weekEndsAt, weekKey, weekLabel, weekRange } from './week.service.js'
import { clubsForWeek } from './club.service.js'
import { weeklyBests as history } from './weeklyHistory.service.js'
import { MIN_TEAM_PARTICIPANTS, TEAM_NAMES, splitTeams, teamByUser } from './weeklyTeam.service.js'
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
 *   иначе рекорд обесценивается. Личная таблица и ничего кроме: команд в «Абсолюте» нет,
 *   потому что честного командного счёта по силе не бывает — см. `weeklyTeam.service`.
 * - «Прогресс» — по превышению своего обычного уровня. Здесь у новичка с 8 повторениями
 *   те же шансы, что у ветерана с 30. Без этой таблицы слабые участники не имеют цели вовсе.
 *   Командная игра живёт здесь, и только здесь.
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
  /**
   * Команда недели: 0 — синие, 1 — красные. null — команд нет.
   *
   * Заполняется только в «Прогрессе»: в «Абсолюте» команд не существует, а в бедную неделю
   * их нет и в «Прогрессе» — см. `MIN_TEAM_PARTICIPANTS`.
   */
  team: number | null
  /** Видео зачётного подхода: результат в таблице должен быть проверяемым на месте. */
  videoUrl: string | null
}

export type TeamStanding = {
  team: number
  name: string
  /** Все участники команды идут в счёт: без прошлых недель в «Прогресс» не попадают вовсе. */
  members: number
  /** Сумма лучших результатов — справочно, счёт по ней не считается. */
  total: number
  /** Средний прирост участников — счёт команды. */
  avgGain: number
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
  /** Команды «Прогресса». Пусто, если участников слишком мало для командного счёта. */
  teams: TeamStanding[]
  /**
   * Сколько зачётных участников нужно, чтобы команды вообще собрались.
   *
   * Отдаём числом, а не зашиваем в текст на странице: объяснение «почему команд нет» должно
   * называть тот же порог, по которому их не собрали, иначе однажды разойдётся с правилом.
   */
  minTeamParticipants: number
  /**
   * Как собрался состав: кого куда отправило и почему.
   *
   * Автоматическое деление — единственное на странице, чего человек не выбирал сам. Показать
   * его расчёт дешевле, чем каждый раз объяснять, почему восемнадцать повторений оказались
   * рядом с двадцатью пятью, а не с тринадцатью.
   */
  assignment: AssignmentStep[]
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
  // «Разное» вне зачёта: результат там записан словами, сравнивать нечего. «Таблицы нет» —
  // ровно то, на что уже опираются медали, клубный счёт и разбор недели, поэтому одной этой
  // проверки им хватает, чтобы «Разное» обойти.
  if (!exercise || exercise.measurement === 'FREE') return null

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
  const contenders = entries.filter(comparable)

  /**
   * Составы считаются здесь и нигде не хранятся.
   *
   * Уровень каждого уже посчитан выше по прошлым неделям, то есть по данным, закрытым до
   * начала этой недели. Значит деление — чистая функция от того, кто в неделе участвует, и
   * повторный расчёт всегда даёт тот же ответ. Порядок прихода в него не входит вовсе, и
   * влиять на свой состав человеку нечем.
   *
   * Раньше состав лежал в `weekly_teams` и собирался по мере появления людей. Снимок жил
   * своей жизнью: он хранил уровень, посчитанный в понедельник другим кодом, и расходился
   * с уровнем, показанным в этой же таблице.
   */
  const enoughForTeams = contenders.length >= MIN_TEAM_PARTICIPANTS
  const assignment = enoughForTeams
    ? splitTeams(contenders.map((e) => ({ userId: e.userId, displayName: e.displayName, level: e.level })), exerciseId)
    : []
  const teamOf = teamByUser(assignment)

  /**
   * «Прогресс»: счёт команды — СРЕДНИЙ прирост, а не сумма.
   *
   * Сумма выигрывалась бы численностью: четверо, прибавившие по одному повторению, обошли бы
   * одного, прибавившего три. Форы здесь нет и быть не может — ожидаемый прирост у всех
   * одинаково нулевой, компенсировать нечего.
   */
  const progressEntries = contenders.map((e) => ({ ...e, team: teamOf.get(e.userId) ?? null }))

  const teams: TeamStanding[] = enoughForTeams
    ? [0, 1].map((t) => {
      const members = progressEntries.filter((e) => e.team === t)
      return {
        team:    t,
        name:    TEAM_NAMES[t],
        members: members.length,
        total:   members.reduce((a, e) => a + e.best, 0),
        avgGain: members.length ? round2(mean(members.map((e) => e.gain))) : 0,
      }
    })
    : []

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
    // В «Прогрессе» участвуют только те, у кого есть прошлые недели.
    progress: [...progressEntries]
      .sort((a, b) => b.gain - a.gain || a.displayName.localeCompare(b.displayName)),
    teams,
    minTeamParticipants: MIN_TEAM_PARTICIPANTS,
    assignment,
    clubs,
  }
}
