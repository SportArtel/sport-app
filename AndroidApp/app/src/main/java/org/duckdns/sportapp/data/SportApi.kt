package org.duckdns.sportapp.data

import retrofit2.HttpException
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query
import java.io.IOException

/** Ручки сайта, которыми пользуется приложение. Все — с `Authorization: Bearer`. */
interface SportApi {
    @GET("me")
    suspend fun me(): UserProfile

    @PATCH("me")
    suspend fun patchMe(@Body body: PatchMeRequest): UserProfile

    @GET("exercises")
    suspend fun exercises(@Query("limit") limit: Int = 100): ExercisePage

    @GET("me/workouts")
    suspend fun workouts(@Query("exerciseId") exerciseId: Int, @Query("days") days: Int = 180): WorkoutLog

    @DELETE("me/workouts/{id}")
    suspend fun deleteSet(@Path("id") id: Int): Response<Unit>

    /** Курсор — id последнего подхода страницы: подходы за один день по времени неразличимы. */
    @GET("feed")
    suspend fun feed(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int = 20): FeedPage

    @PUT("sets/{id}/reaction")
    suspend fun react(@Path("id") setId: Int, @Body body: ReactionRequest): ReactionSummary

    @GET("sets/{id}/comments")
    suspend fun comments(@Path("id") setId: Int): CommentPage

    @POST("sets/{id}/comments")
    suspend fun addComment(@Path("id") setId: Int, @Body body: CommentRequest): SetComment

    @DELETE("comments/{id}")
    suspend fun deleteComment(@Path("id") id: Int): Response<Unit>

    @POST("sets/{id}/report")
    suspend fun report(@Path("id") setId: Int, @Body body: ReportRequest): Response<Unit>

    /** offset — недели от текущей: -1 — прошлая. Дальше текущей сервер не пускает. */
    @GET("stats/weekly")
    suspend fun weekly(@Query("exerciseId") exerciseId: Int, @Query("offset") offset: Int = 0): WeeklyStandings

    @POST("auth/logout")
    suspend fun logout(@Body body: RefreshRequest): Response<Unit>
}

/** Ручки без авторизации: вход, версия приложения. */
interface PublicApi {
    @POST("auth/handoff")
    suspend fun handoff(@Body body: HandoffRequest): HandoffResponse

    @GET("app/android")
    suspend fun androidRelease(): AndroidRelease
}

/**
 * Что сказать человеку о неудачном запросе.
 *
 * Сервер объясняет отказ по-русски в `detail` — его и показываем. Ответа нет вовсе — значит,
 * дело в связи, и это надо назвать прямо: голое «ошибка» читается как поломка приложения.
 */
fun Throwable.humanMessage(fallback: String = "Не получилось. Попробуйте ещё раз."): String = when (this) {
    is HttpException -> apiError()?.detail?.takeIf { it.isNotBlank() } ?: when (code()) {
        401 -> "Сессия истекла — войдите заново."
        in 500..599 -> "Сервер сейчас не отвечает. Попробуйте через минуту."
        else -> fallback
    }
    is IOException -> "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз."
    else -> fallback
}

fun HttpException.apiError(): ApiError? =
    runCatching { response()?.errorBody()?.string()?.let { AppJson.decodeFromString<ApiError>(it) } }.getOrNull()
