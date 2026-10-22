// ─── Auth ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: number
  role: string
  status: string
  displayName: string | null
  avatarUrl: string | null
}

export interface AuthTokenResponse {
  accessToken: string
  expiresInSec: number
  user: AuthUser
}

// ─── Users ───────────────────────────────────────────────────────────────────

export interface UserProfile {
  id: number
  role: string
  status: string
  displayName: string | null
  avatarUrl: string | null
  city: string | null
  age: number | null
  /** Ник в Telegram без «@» — им подписываются видео человека в телеграм-канале. */
  telegramUsername: string | null
  /**
   * Пишет ли бот группы человеку о реакциях и комментариях под постами его подходов, и ссылка,
   * чтобы его подключить. null — публикация в Telegram выключена.
   */
  telegramNotify: { connected: boolean; connectUrl: string | null } | null
  rating: number
  createdAt: string
}

export type AchievementCategory = 'ABSOLUTE' | 'PROGRESS' | 'TEAM' | 'TEAM_PROGRESS' | 'CLUB'

export interface PublicUserProfile {
  id: number
  displayName: string | null
  avatarUrl: string | null
  rating: number | null
  /** Медали за силу — топ-3 по результату. */
  absolute?: { gold: number; silver: number; bronze: number }
  /** Медали за усилие — топ-3 по приросту к своему уровню. */
  progress?: { gold: number; silver: number; bronze: number }
  teamCup?: number
  clubCup?: number
  achievementsSummary?: {
    gold: number
    silver: number
    bronze: number
    teamCup: number
  }
}

/** Награды человека по лигам — для его страницы и своего профиля. */
export interface AwardCounts {
  absolute: { gold: number; silver: number; bronze: number }
  progress: { gold: number; silver: number; bronze: number }
  /** Кубки команды недели за «Абсолют» и за «Прогресс» — разные соревнования. */
  teamCup: number
  teamCupProgress: number
  clubCup: number
}

/** Страница участника. У удалённого аккаунта наград и ника нет. */
export interface UserPageProfile {
  id: number
  displayName: string
  avatarUrl: string | null
  rating: number | null
  telegramUsername: string | null
  awards: AwardCounts | null
}

// ─── Exercises ───────────────────────────────────────────────────────────────

/**
 * Чем меряется упражнение. FREE — «Разное»: что за упражнение и результат пишутся словами,
 * и в зачёт недели такие подходы не идут.
 */
export type Measurement = 'REPS' | 'MINUTES' | 'FREE'

export interface Exercise {
  id: number
  name: string
  description: string | null
  rules: string | null
  isActive: boolean
  /** Чем меряется результат: повторениями или минутами. */
  measurement?: Measurement
}

/** Подпись единицы измерения — упражнения меряются по-разному. У «Разного» единицы нет. */
export function unitLabel(m: Measurement | undefined, form: 'short' | 'long' = 'short'): string {
  if (m === 'FREE') return ''
  if (m === 'MINUTES') return form === 'long' ? 'минут' : 'мин.'
  return form === 'long' ? 'повторений' : 'повт.'
}

/** Результат подхода из «Разного» словами: «планка — 3 подхода по 20». */
export function freeResultLabel(s: { freeName: string | null; freeResult: string | null }): string {
  return [s.freeName, s.freeResult].filter(Boolean).join(' — ')
}

// ─── Tournaments ─────────────────────────────────────────────────────────────

export type TournamentStatus =
  | 'draft'
  | 'upcoming'
  | 'active'
  | 'finished'

export interface TournamentTeam {
  id: number
  name: string
  ordinal: number
  membersCount?: number
}

export interface TournamentListItem {
  id: number
  title: string
  description: string | null
  status: TournamentStatus
  exerciseId: number
  scoringMethod: string
  startAt: string
  endAt: string
  submissionOpenAt: string | null
  submissionCloseAt: string | null
}

export type ScoringMethod = 'DEVIATION_SUM' | 'DEVIATION_AVG' | 'SUM' | 'AVERAGE'

export interface TeamScore {
  sum: number
  avg: number
  /** Ожидание по составу: Σ вес × baseline. Есть только у режимов с гандикапом. */
  expected: number
  /** Итог по режиму подсчёта — по нему определяется победитель. */
  score: number
}

export interface TournamentDetail extends TournamentListItem {
  exercise: { id: number; name: string }
  teams: TournamentTeam[]
  score?: {
    teamA: TeamScore
    teamB: TeamScore
    /** Фора, начисленная более слабой по составу команде. */
    handicap: number
    handicapTeamId: number | null
    appliedMethod: ScoringMethod
    /** true — истории не хватило, считаем по сырой сумме. */
    isCalibration: boolean
    /** Кто ведёт прямо сейчас (или победитель, если турнир завершён). */
    leaderTeamId: number | null
  }
  winnerTeamId?: number | null
  finishedAt?: string | null
}

/** Конвейер регулярных турниров: сам создаёт следующий, пока его не остановят. */
export interface TournamentSchedule {
  id: number
  title: string
  description: string | null
  exerciseId: number
  exerciseName: string | null
  scoringMethod: ScoringMethod
  teamAName: string
  teamBName: string
  intervalDays: number
  durationMinutes: number
  createAheadDays: number
  nextStartAt: string
  nextEndAt: string
  /** Как будет называться следующий турнир после подстановок в шаблон. */
  nextTitle: string
  /** Когда конвейер создаст следующий турнир. */
  nextCreateAt: string
  isActive: boolean
  lastTournamentId: number | null
  lastRunAt: string | null
  createdAt: string
}

export interface PaginatedResponse<T> {
  items: T[]
  page: { limit: number; nextCursor: string | null }
}

// ─── Participations ──────────────────────────────────────────────────────────

export interface Participation {
  id: number
  tournamentId: number
  userId: number
  teamId: number
  joinedAt: string
  leftAt: string | null
  team?: { id: number; name: string; ordinal: number } | null
  /** Ожидаемый результат участника на момент вступления. null у старых участий. */
  baseline?: number | null
  /** Сколько прошлых замеров легло в оценку. 0 — участник ещё калибруется. */
  baselineN?: number
  /** Вклад в командный счёт: n / (n + 2). */
  weight?: number
}

// ─── Results ─────────────────────────────────────────────────────────────────

export interface Result {
  id: number
  tournamentId: number
  userId: number
  teamId: number
  repetitions: number
  finalRepetitions: number
  isVideoEdited: boolean
  videoUrl: string | null
  videoProvider: string | null
  videoExternalId: string | null
  submittedAt: string
}

// ─── Leaderboard ─────────────────────────────────────────────────────────────

export interface LeaderboardEntry {
  user: { id: number; displayName: string | null; avatarUrl: string | null }
  teamId: number
  repetitions: number
  finalRepetitions: number
  resultId: number
  /** Уровень участника — медиана его последних результатов. null, если истории нет. */
  baseline?: number | null
  /** Сколько прошлых замеров учтено. Меньше 3 — участник ещё калибруется. */
  baselineN?: number
  /** Учитывается ли участник в командном счёте. */
  inScoring?: boolean
  /** Вклад в счёт команды: результат минус его уровень. */
  contribution?: number
}

// ─── Votes ───────────────────────────────────────────────────────────────────

export interface VoteResponse {
  resultId: number
  myVote: { type: 'LIKE' | 'DISLIKE'; reasonCode?: string } | null
  counts: { likes: number; dislikes: number }
}

// ─── Achievements ────────────────────────────────────────────────────────────

export interface Achievement {
  id: number
  type: 'GOLD' | 'SILVER' | 'BRONZE' | 'TEAM_CUP' | 'CLUB_CUP'
  /** За что дана награда: сила, прогресс, команда или клуб. */
  category: AchievementCategory
  tournamentId: number | null
  weekKey: string | null
  exerciseId: number | null
  awardedAt: string
}

// ─── Admin ──────────────────────────────────────────────────────────────────

export interface AdminDashboardStats {
  totalUsers: number
  newUsersLast7Days: number
  pendingReportsCount: number
}

export interface AdminActivityItem {
  date: string
  count: number
}

export interface AdminTournamentItem {
  id: number
  title: string
  status: TournamentStatus
  exerciseName: string
  exerciseId: number
  startAt: string
  endAt: string
  teamsCount: number
  participantsCount: number
  deletedAt: string | null
}

export interface AdminUserItem {
  id: number
  displayName: string
  avatarUrl: string | null
  rating: number | null
  status: string
  role: string
  banReason: string | null
}

export interface AdminUserDetail {
  id: number
  email: string
  displayName: string
  avatarUrl: string | null
  rating: number | null
  status: string
  role: string
  banReason: string | null
  bannedAt: string | null
  deletedAt: string | null
  createdAt: string
  /** Ник в Telegram без «@» — им подписываются видео участника в телеграм-канале. */
  telegramUsername: string | null
  /** Чем участник входит: 'google', 'telegram'. */
  providers: string[]
}

export interface AdminUserParticipation {
  id: number
  tournament: { id: number; title: string; status: string }
  team: { id: number; name: string; ordinal: number }
  joinedAt: string
  leftAt: string | null
}

export interface AdminUserResult {
  id: number
  tournament: { id: number; title: string; status: string }
  team: { id: number; name: string }
  repetitions: number
  finalRepetitions: number
  submittedAt: string
  adjustedAt: string | null
  adjustReason: string | null
}

export interface AdminUserAchievement {
  id: number
  type: 'GOLD' | 'SILVER' | 'BRONZE' | 'TEAM_CUP'
  tournament: { id: number; title: string }
  awardedAt: string
}

export interface AdminReportItem {
  id: number
  status: string
  reasonCode: string
  comment: string | null
  reporter: { id: number; displayName: string } | null
  result: { id: number; userId: number; tournamentId: number }
  createdAt: string
}

export interface AdminReportDetail extends AdminReportItem {
  resolution: string | null
}

// ─── Статистика ──────────────────────────────────────────────────────────────

export interface StatsExercise {
  id: number
  name: string
  /** Сколько всего замеров есть по упражнению — подходы плюс старые результаты турниров. */
  records: number
}

/** Неделя на общей оси графиков. */
export interface StatsWeek {
  key: string
  label: string
  from: string
  participants: number
  /** Суммарный объём за неделю — все подходы, а не только зачётный. */
  totalReps: number
  sets: number
  best: number
}

export interface ExerciseStats {
  exercise: { id: number; name: string; measurement: Measurement }
  totals: {
    weeks: number
    participants: number
    totalReps: number
    totalSets: number
    record: { reps: number; displayName: string } | null
  }
  my: {
    weeks: { key: string; label: string; from: string; best: number; volume: number; sets: number }[]
    /** Среднее лучших результатов последних пяти недель. null, если истории ещё нет. */
    level: number | null
    best: number | null
    inScoring: boolean
    totals: { weeks: number; sets: number; volume: number }
  }
  levels: {
    userId: number
    displayName: string
    level: number
    resultsCount: number
    best: number
    inScoring: boolean
  }[]
  /** Прогресс каждого по общей шкале недель: index — позиция недели. */
  series: {
    userId: number
    displayName: string
    points: { index: number; reps: number; volume: number; sets: number }[]
  }[]
  weeks: StatsWeek[]
}

// ─── Подходы (дневник тренировок) ────────────────────────────────────────────

export interface WorkoutSet {
  id: number
  exerciseId: number
  performedOn: string
  repetitions: number
  note: string | null
  /** «Разное»: что за упражнение и результат словами. У зачётных упражнений — null. */
  freeName: string | null
  freeResult: string | null
  /** К подходу из «Разного» можно приложить до 10 фото вместо видео — videoUrl тогда ведёт на первое. */
  mediaKind: 'video' | 'photo'
  /** Все фото подхода по порядку. У видео — пусто. */
  photoUrls: string[]
  /** null, если видео обычного подхода уже удалено по сроку хранения. */
  videoUrl: string | null
  videoExpired: boolean
  /** Подход снят администратором: в зачёт не идёт, но в своём дневнике виден — с причиной. */
  removed: boolean
  removedReason: string | null
  /** Неделя подхода ещё открыта: его можно удалить или перенести. Потом неделя заморожена. */
  editable: boolean
}

export interface WorkoutDay {
  date: string
  /** Лучший подход дня — главная цифра. */
  best: number
  /** Суммарный объём за день. */
  volume: number
  sets: WorkoutSet[]
}

export interface WorkoutLog {
  days: WorkoutDay[]
  totals: {
    sets: number
    trainings: number
    best: number | null
    volume: number
  }
  /** Что уйдёт в зачёт этой недели, если ничего лучше не сделать. */
  currentWeek: {
    key: string
    from: string
    to: string
    /** Момент закрытия недели по Гринвичу — показывается в местном времени участника. */
    endsAt: string
    /** Самый ранний день, на который сейчас можно записать подход: прошлые недели заморожены. */
    openFrom: string
    best: number | null
    sets: number
  }
  /**
   * Телеграм-канал, куда уходят подходы. null — публикация выключена.
   * postToTelegram — как человек оставил галочку «выложить» в прошлый раз: так форма её и ставит.
   */
  telegramChannel: { url: string | null; postToTelegram: boolean } | null
}

// ─── Лента событий ───────────────────────────────────────────────────────────

export interface FeedItem {
  id: number
  /** Когда подход попал на сайт. */
  createdAt: string
  /** Дата тренировки — может отличаться от даты записи. */
  performedOn: string
  user: { id: number; displayName: string; avatarUrl: string | null }
  exercise: { id: number; name: string; measurement: Measurement }
  repetitions: number
  note: string | null
  /** «Разное»: что за упражнение и результат словами. У зачётных упражнений — null. */
  freeName: string | null
  freeResult: string | null
  /** К подходу из «Разного» можно приложить до 10 фото вместо видео — videoUrl тогда ведёт на первое. */
  mediaKind: 'video' | 'photo'
  /** Все фото подхода по порядку. У видео — пусто. */
  photoUrls: string[]
  /** null, если видео уже удалено по сроку хранения. */
  videoUrl: string | null
  videoExpired: boolean
  videoDurationSec: number | null
  week: { key: string; label: string }
  /** Именно этот подход идёт в зачёт недели; при равенстве — первый из равных. */
  weekBest: boolean
  /** Сравнение с лучшим результатом до этого подхода: 'new' — побил, 'repeat' — повторил. */
  record: 'new' | 'repeat' | null
  /** Прирост к своему уровню — только у зачётного подхода. */
  gain: number | null
  level: number | null
  setsThatDay: number
  likes: number
  weak: number
  myReaction: ReactionType | null
  comments: number
  /** Свой подход: пожаловаться на него нельзя. */
  isMine: boolean
  /** Свой подход открытой недели: его ещё можно удалить или перенести. */
  editable: boolean
}

/** LIKE — одобрение, WEAK — «слабовато». Жалоба администратору — отдельно. */
export type ReactionType = 'LIKE' | 'WEAK'

export interface SetComment {
  id: number
  text: string
  createdAt: string
  user: { id: number; displayName: string; avatarUrl: string | null }
}

export interface ClubRequest {
  id: number
  name: string
  description: string | null
  city: string | null
  links: { label: string; url: string }[]
  status: 'pending' | 'approved' | 'rejected'
  reviewNote: string | null
  clubId: number | null
  createdAt: string
  reviewedAt: string | null
  user?: { id: number; displayName: string; avatarUrl: string | null }
}

export interface FeedResponse {
  items: FeedItem[]
  page: { limit: number; nextCursor: string | null }
}

// ─── Соревнование недели ─────────────────────────────────────────────────────

export interface WeeklyEntry {
  userId: number
  displayName: string
  avatarUrl: string | null
  /** Лучший подход недели — он и есть результат. */
  best: number
  sets: number
  volume: number
  /** Среднее лучших результатов прошлых недель, а в первую неделю — свой же результат. */
  level: number
  /** Уровень с учётом этой недели — тот, с которым человек войдёт в следующую. */
  levelAfter: number
  /** Прирост к своему уровню. В первую неделю всегда 0: сравнивать не с чем. */
  gain: number
  /** Сколько прошлых недель попало в уровень. 0 — человек выступает впервые. */
  weeksCounted: number
  /** Команда недели: 0 — синие, 1 — красные. Только в «Прогрессе»; null — команд нет. */
  team: number | null
  /** Видео зачётного подхода. null, если его уже нет. */
  videoUrl: string | null
}

export interface TeamStanding {
  team: number
  name: string
  /** Все участники команды идут в счёт: без прошлых недель в «Прогресс» не попадают. */
  members: number
  /** Сумма лучших результатов — справочно, счёт считается не по ней. */
  total: number
  /** Средний прирост участников — счёт команды. */
  avgGain: number
}

export interface ClubStanding {
  clubId: number
  name: string
  members: number
  /** Средний прирост участников — по нему определяется место клуба. */
  avgGain: number
  best: number
  counted: number
}

/** Часть клуба — половина состава, соревнующаяся со второй половиной. */
export interface Subclub {
  id: number
  name: string
}

export interface Club {
  id: number
  name: string
  description: string | null
  city: string | null
  logoUrl: string | null
  isOpen: boolean
  links: { label: string; url: string }[]
  members: number
  subclubs: Subclub[]
}

/** Часть клуба в списке клубов: сколько в ней сейчас и сколько будет со следующей недели. */
export interface ClubPart extends Subclub {
  members: number
  nextMembers: number
}

/** Клуб в списке на странице клубов. Численности — по действующим решениям каждой недели. */
export interface ClubListItem extends Omit<Club, 'subclubs'> {
  /** Сколько будет со следующей недели — с учётом уже принятых решений. */
  nextMembers: number
  subclubs: ClubPart[]
}

export interface ClubsResponse {
  items: ClubListItem[]
  my: {
    /** Клуб и часть, за которые вы выступаете на этой неделе. */
    currentClubId: number | null
    currentSubclubId: number | null
    /** Клуб и часть со следующей недели — с учётом решения, если оно принято. */
    nextClubId: number | null
    nextSubclubId: number | null
    /** Со следующей недели что-то меняется — значит, решение ещё можно отменить. */
    changing: boolean
    nextWeek: string
    /** Понедельник следующей недели: «5 октября». */
    nextWeekStart: string
  }
}

/** Результат участника за неделю в одном упражнении. */
export interface ClubWeekResult {
  exerciseId: number
  best: number
  sets: number
  /** Прирост к своему уровню; null — первая неделя, сравнивать не с чем. */
  gain: number | null
}

export interface ClubWeekMember {
  userId: number
  displayName: string
  avatarUrl: string | null
  /** Часть на этой неделе; null — вне частей. */
  partId: number | null
  /** Со следующей недели не в клубе: вышел или перешёл в другой. */
  leaving: boolean
  /** Часть со следующей недели, если человек остаётся. */
  nextPartId: number | null
  results: ClubWeekResult[]
  /** Сколько подходов за неделю по всем упражнениям. */
  sets: number
  /** «17 августа» — когда занимался в последний раз; null — ни разу. */
  lastSetLabel: string | null
}

/** Новичок: со следующей недели в клубе, на этой — ещё нет. */
export interface ClubWeekJoining {
  userId: number
  displayName: string
  avatarUrl: string | null
  partId: number | null
}

/** Одна часть во встрече по упражнению. */
export interface ClubPartSide {
  partId: number
  /** Сколько человек из части делали упражнение на этой неделе. */
  trained: number
  /** Сумма их лучших подходов — счёт «Абсолюта». */
  sum: number
  /** Сколько из них идёт в «Прогресс»: у остальных первая неделя. */
  counted: number
  /** Средний прирост к своему уровню — счёт «Прогресса». */
  avgGain: number | null
}

export interface ClubExerciseScore {
  exerciseId: number
  parts: ClubPartSide[]
  /** null — ничья или в одной из частей сравнивать некого. */
  absoluteWinner: number | null
  progressWinner: number | null
}

export interface ClubWeekResponse {
  club: { id: number; name: string }
  week: {
    key: string
    label: string
    endsAt: string
    /** С этого момента неделя заморожена: подходы за неё больше не принимаются. */
    frozenAt: string
    isCurrent: boolean
    /** Неделя закрыта, но подходы за неё ещё принимаются: итог может уточниться. */
    settling: boolean
  }
  prevWeek: { key: string; label: string }
  nextWeek: { key: string; start: string }
  /** Части по порядку: первая — слева, вторая — справа. */
  parts: Subclub[]
  exercises: { id: number; name: string; measurement: Measurement }[]
  members: ClubWeekMember[]
  joining: ClubWeekJoining[]
  activity: { members: number; trained: number; sets: number }
  /** null — клуб не поделён на части. */
  score: null | {
    /** В каждой части на этой неделе кто-то есть — иначе счёта нет. */
    comparable: boolean
    /** То же на следующую неделю. */
    nextComparable: boolean
    byExercise: ClubExerciseScore[]
    /** Сколько упражнений выиграла каждая часть — в каждом из зачётов. */
    absolute: { partId: number; wins: number }[]
    progress: { partId: number; wins: number }[]
  }
  /** Итог прошлой недели — только к текущей и только если встреча состоялась. */
  lastWeek?: {
    week: ClubWeekResponse['week']
    parts: Subclub[]
    score: NonNullable<ClubWeekResponse['score']>
  } | null
}

export interface WeeklyStandings {
  exercise: { id: number; name: string; measurement: Measurement }
  week: {
    key: string
    label: string
    from: string
    to: string
    endsAt: string
    isCurrent: boolean
  }
  absolute: WeeklyEntry[]
  /** Только те, у кого есть прошлые недели: в первую неделю прироста не существует. */
  progress: WeeklyEntry[]
  /** Команды «Прогресса». Пусто, если участников слишком мало для командного счёта. */
  teams: TeamStanding[]
  /** Сколько зачётных участников нужно, чтобы команды собрались. */
  minTeamParticipants: number
  /** Как собрался состав: кого куда отправило и почему. */
  assignment: AssignmentStep[]
  clubs: ClubStanding[]
}

// ─── Разбор недели ───────────────────────────────────────────────────────────

/** Медалист недели. Значение медали разное в разных зачётах: сила или прирост. */
export interface RecapMedalist {
  userId: number
  displayName: string
  avatarUrl: string | null
  type: 'GOLD' | 'SILVER' | 'BRONZE'
  best: number
  gain: number
  level: number
  firstWeek: boolean
}

/** Кубок — один на состав, поэтому у него список тех, кто его взял. */
export interface RecapCup {
  category: AchievementCategory
  /** За что болеют: «Синие», «Красные» или название клуба. */
  name: string
  /** Счёт победителя, уже посчитанный на сервере. */
  score: string
  members: { userId: number; displayName: string }[]
}

/** Как неделя изменила уровень человека — с чем он войдёт в следующую. */
export interface RecapLevelChange {
  userId: number
  displayName: string
  before: number
  after: number
  delta: number
  firstWeek: boolean
}

export interface RecapExercise {
  exercise: { id: number; name: string; measurement: Measurement }
  participants: number
  sets: number
  volume: number
  medals: { absolute: RecapMedalist[]; progress: RecapMedalist[] }
  cups: RecapCup[]
  levels: RecapLevelChange[]
}

export interface RecapAward {
  type: 'GOLD' | 'SILVER' | 'BRONZE' | 'TEAM_CUP' | 'CLUB_CUP'
  category: AchievementCategory
  exerciseId: number
  exerciseName: string
  /** У кубка — за кого он взят; у медали пусто. */
  teamName: string | null
}

/** Встреча частей клуба за неделю — в разборе и итогах в ленте. */
export interface PartMatch {
  clubId: number
  clubName: string
  /** Части по порядку: первая — слева, вторая — справа. */
  parts: Subclub[]
  byExercise: ClubExerciseScore[]
  absolute: { partId: number; wins: number }[]
  progress: { partId: number; wins: number }[]
}

export interface WeekRecap {
  week: { key: string; label: string; from: string; to: string; isCurrent: boolean }
  /** Соседние недели, в которые кто-то занимался. */
  prevWeek: string | null
  nextWeek: string | null
  exercises: RecapExercise[]
  /** Встречи частей клубов — только те, что состоялись. */
  partMatches: PartMatch[]
  totals: { participants: number; sets: number; volume: number }
  mine: {
    /** Записывал ли подходы: пустую неделю нельзя показывать таблицей нулей. */
    participated: boolean
    awards: RecapAward[]
    results: {
      exerciseId: number
      exerciseName: string
      measurement: Measurement
      best: number
      sets: number
      level: number
      levelAfter: number
      gain: number
      firstWeek: boolean
      rankAbsolute: number
      ofAbsolute: number
      /** null — первая неделя: в «Прогрессе» его нет. */
      rankProgress: number | null
      ofProgress: number
    }[]
  }
}

/** Что вручить входящему: последняя закрытая неделя и его награды в ней. */
export interface LatestRecap {
  week: { key: string; label: string } | null
  awards: RecapAward[]
}

/** Один шаг автоматического деления на команды. */
export interface AssignmentStep {
  userId: number
  displayName: string
  /** Уровень по прошлым неделям — по нему и делят. */
  level: number
  /** Суммы и численность команд ДО его прихода. */
  sumBefore: [number, number]
  countBefore: [number, number]
  team: number
  /** count — выровняли численность, gap — где сумма уровней меньше, hash — жребий. */
  reason: 'count' | 'gap' | 'hash'
}
