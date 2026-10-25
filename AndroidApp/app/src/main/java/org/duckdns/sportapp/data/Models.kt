package org.duckdns.sportapp.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Ответы сервера — ровно те поля, которые читает приложение.
 *
 * Установленные копии живут у людей неделями, поэтому эти поля на сервере не переименовываются
 * и не удаляются (docs/android.md, «Совместимость»). Новое поле сервер добавить может:
 * неизвестное здесь пропускается, а у всего, без чего можно обойтись, есть значение по умолчанию.
 */
val AppJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
    encodeDefaults = true
}

@Serializable
data class UserProfile(
    val id: Int,
    val role: String = "user",
    /** Пусто у нового участника: без имени сайт дальше анкеты не пускает, приложение — тоже. */
    val displayName: String = "",
    val avatarUrl: String? = null,
    val city: String? = null,
    val age: Int? = null,
    val telegramUsername: String? = null,
    /** Пишет ли бот группы человеку об откликах на его посты. null — публикация в Telegram выключена. */
    val telegramNotify: TelegramNotify? = null,
)

/**
 * Бот пересказывает автору в личку реакции и комментарии под постами его подходов. Первым
 * написать бот не может: человек открывает его по [connectUrl] и нажимает «Запустить».
 * Ссылки нет, пока сайт после запуска не дозвонился до Telegram.
 */
@Serializable
data class TelegramNotify(val connected: Boolean = false, val connectUrl: String? = null)

@Serializable
data class PatchMeRequest(val displayName: String, val city: String? = null, val age: Int? = null)

/** Чем меряется упражнение. FREE — «Разное»: что делали и результат пишутся словами. */
@Serializable
enum class Measurement { REPS, MINUTES, FREE }

@Serializable
data class Exercise(
    val id: Int,
    val name: String,
    val description: String? = null,
    val isActive: Boolean = true,
    val measurement: Measurement = Measurement.REPS,
)

@Serializable
data class ExercisePage(val items: List<Exercise> = emptyList())

@Serializable
data class WorkoutLog(
    val days: List<WorkoutDay> = emptyList(),
    val totals: WorkoutTotals = WorkoutTotals(),
    val currentWeek: CurrentWeek,
    /** Куда уходят подходы. null — публикация выключена, и форма о ней не спрашивает. */
    val telegramChannel: TelegramChannel? = null,
)

@Serializable
data class WorkoutDay(
    val date: String,
    val best: Int = 0,
    val volume: Int = 0,
    val sets: List<WorkoutSet> = emptyList(),
)

@Serializable
data class WorkoutSet(
    val id: Int,
    val exerciseId: Int = 0,
    val performedOn: String,
    val repetitions: Int = 0,
    val note: String? = null,
    val freeName: String? = null,
    val freeResult: String? = null,
    /** `photo` — к подходу из «Разного» приложены фото, а не видео. */
    val mediaKind: String = "video",
    val photoUrls: List<String> = emptyList(),
    val videoUrl: String? = null,
    val videoExpired: Boolean = false,
    /** Снят администратором: в зачёт не идёт, но автор видит его — с причиной. */
    val removed: Boolean = false,
    val removedReason: String? = null,
    /** Неделя подхода ещё открыта: удалить его можно. */
    val editable: Boolean = false,
)

@Serializable
data class WorkoutTotals(val sets: Int = 0, val trainings: Int = 0, val best: Int? = null, val volume: Int = 0)

@Serializable
data class CurrentWeek(
    val key: String = "",
    val from: String,
    val to: String,
    /** Момент закрытия недели по Гринвичу — показывается в местном времени. */
    val endsAt: String,
    /** Самый ранний день, на который сейчас можно записать подход. */
    val openFrom: String,
    val best: Int? = null,
    val sets: Int = 0,
)

@Serializable
data class TelegramChannel(
    val url: String? = null,
    /** Как человек оставил галочку «выложить» в прошлый раз — здесь или на сайте. */
    val postToTelegram: Boolean = true,
)

/** Кто и что — в ленте, комментариях и таблице недели одной формы. */
@Serializable
data class UserRef(val id: Int, val displayName: String = "", val avatarUrl: String? = null)

@Serializable
data class ExerciseRef(val id: Int, val name: String = "", val measurement: Measurement = Measurement.REPS)

/** LIKE — «хорошо», WEAK — «слабовато». Жалоба администратору — отдельно, это не реакция. */
@Serializable
enum class Reaction { LIKE, WEAK }

@Serializable
data class FeedPage(val items: List<FeedItem> = emptyList(), val page: FeedCursor = FeedCursor())

@Serializable
data class FeedCursor(val nextCursor: String? = null)

/** Подход в ленте — то же, что карточка на сайте (FeedList.tsx). */
@Serializable
data class FeedItem(
    val id: Int,
    /** Когда подход попал на сайт. */
    val createdAt: String = "",
    /** День тренировки — может отличаться от дня записи. */
    val performedOn: String = "",
    val user: UserRef,
    val exercise: ExerciseRef,
    val repetitions: Int = 0,
    val note: String? = null,
    val freeName: String? = null,
    val freeResult: String? = null,
    val mediaKind: String = "video",
    val photoUrls: List<String> = emptyList(),
    val videoUrl: String? = null,
    val videoExpired: Boolean = false,
    val videoDurationSec: Double? = null,
    val week: FeedWeek = FeedWeek(),
    /** Именно этот подход идёт в зачёт недели; при равенстве — первый из равных. */
    val weekBest: Boolean = false,
    /** `new` — побил свой прежний лучший результат, `repeat` — повторил его. */
    val record: String? = null,
    /** Прирост к своему уровню — только у зачётного подхода. */
    val gain: Double? = null,
    val level: Double? = null,
    val setsThatDay: Int = 1,
    val likes: Int = 0,
    val weak: Int = 0,
    val myReaction: Reaction? = null,
    val comments: Int = 0,
    /** Свой подход: пожаловаться на него нельзя. */
    val isMine: Boolean = false,
    /** Свой подход открытой недели: его ещё можно удалить. */
    val editable: Boolean = false,
) {
    /**
     * Та же карточка после нажатия на реакцию — до ответа сервера. В зале связь бывает плохой,
     * и палец не должен ждать её, чтобы увидеть, что нажатие засчитано.
     */
    fun withReaction(next: Reaction?): FeedItem {
        var likes = likes
        var weak = weak
        when (myReaction) {
            Reaction.LIKE -> likes--
            Reaction.WEAK -> weak--
            null -> Unit
        }
        when (next) {
            Reaction.LIKE -> likes++
            Reaction.WEAK -> weak++
            null -> Unit
        }
        return copy(likes = likes.coerceAtLeast(0), weak = weak.coerceAtLeast(0), myReaction = next)
    }
}

@Serializable
data class FeedWeek(val key: String = "", val label: String = "")

/** null снимает реакцию: повторное нажатие той же кнопки. */
@Serializable
data class ReactionRequest(val type: Reaction?)

@Serializable
data class ReactionSummary(val likes: Int = 0, val weak: Int = 0, val myReaction: Reaction? = null)

@Serializable
data class SetComment(val id: Int, val text: String = "", val createdAt: String = "", val user: UserRef)

@Serializable
data class CommentPage(val items: List<SetComment> = emptyList())

@Serializable
data class CommentRequest(val text: String)

@Serializable
data class ReportRequest(val reasonCode: String, val comment: String? = null)

/** Таблица недели — то, что из `GET /stats/weekly` показывает приложение. */
@Serializable
data class WeeklyStandings(
    val exercise: ExerciseRef,
    val week: StandingsWeek,
    val absolute: List<WeeklyEntry> = emptyList(),
    /** Только те, у кого есть прошлые недели: в первую неделю прироста не бывает. */
    val progress: List<WeeklyEntry> = emptyList(),
    /** Команды «Прогресса». Пусто — участников слишком мало для командного счёта. */
    val teams: List<TeamStanding> = emptyList(),
    val minTeamParticipants: Int = 0,
)

@Serializable
data class StandingsWeek(
    val key: String = "",
    val label: String = "",
    /** Момент закрытия недели по Гринвичу. */
    val endsAt: String = "",
    val isCurrent: Boolean = false,
)

@Serializable
data class WeeklyEntry(
    val userId: Int,
    val displayName: String = "",
    val avatarUrl: String? = null,
    /** Лучший подход недели — он и есть результат. */
    val best: Int = 0,
    val sets: Int = 0,
    /** Среднее лучших результатов прошлых недель. */
    val level: Double = 0.0,
    val gain: Double = 0.0,
    /** Сколько прошлых недель попало в уровень. 0 — человек выступает впервые. */
    val weeksCounted: Int = 0,
    /** 0 — синие, 1 — красные. null — команд нет. */
    val team: Int? = null,
    /** Видео зачётного подхода; null, если его уже нет. */
    val videoUrl: String? = null,
)

@Serializable
data class TeamStanding(
    val team: Int,
    val name: String = "",
    val members: Int = 0,
    /** Средний прирост участников — счёт команды. */
    val avgGain: Double = 0.0,
)

@Serializable
data class ApiError(val status: Int = 0, val code: String = "", val detail: String = "")

@Serializable
data class HandoffRequest(val code: String, val verifier: String)

@Serializable
data class HandoffResponse(val accessToken: String, val refreshToken: String, val expiresInSec: Int, val hint: String = "")

@Serializable
data class RefreshRequest(val refreshToken: String)

@Serializable
data class RefreshResponse(val accessToken: String, val expiresInSec: Int)

@Serializable
data class AndroidRelease(
    val versionCode: Int,
    val versionName: String = "",
    val minVersionCode: Int = 0,
    val apkUrl: String,
    val sizeBytes: Long = 0,
)
