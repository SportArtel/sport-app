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
)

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
data class TelegramChannel(val url: String? = null)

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
