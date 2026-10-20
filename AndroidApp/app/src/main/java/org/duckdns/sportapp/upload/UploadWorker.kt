package org.duckdns.sportapp.upload

import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.Response
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.SportApp
import org.duckdns.sportapp.data.ApiError
import org.duckdns.sportapp.data.AppJson
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.Tokens
import java.io.File
import java.io.IOException
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Отправка подхода, переживающая свёрнутое приложение и погасший экран.
 *
 * Ради неё приложение и затевалось. В браузере отправку убивало вместе со вкладкой: человек
 * сворачивал телефон, Android экономил память, и подход пропадал на 99 %. Здесь работа живёт
 * в системном сервисе с уведомлением и гасится последней.
 *
 * Шаги:
 *   1. Сжать ролик кодировщиком телефона — или взять оригинал, если сжать не вышло (до 150 МБ).
 *   2. Взять свежий токен: подпись сервер проверит, только когда nginx примет тело целиком.
 *   3. Запомнить последний подход в дневнике — см. [createdSince].
 *   4. Отправить: поля, потом файл.
 *
 * Отправки идут по одной: кодировщик на телефоне один, а два ролика разом — это вдвое дольше
 * каждый по той же мобильной сети.
 */
class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    private val container: AppContainer get() = (applicationContext as SportApp).container
    private val notifications by lazy { UploadNotifications(applicationContext) }

    override suspend fun doWork(): Result {
        val id = inputData.getString(KEY_ID) ?: return Result.failure()
        val queued = container.uploadQueue.get(id) ?: return Result.success() // убрали из очереди
        // Уведомление — сразу, пока приложение на экране: из фона Android 12+ запустить
        // работу «на переднем плане» уже не даст.
        goForeground(queued, UploadPhase.Waiting, null)
        return turnstile.withLock { run(id) }
    }

    private suspend fun run(id: String): Result {
        var set = container.uploadQueue.get(id) ?: return Result.success()
        val parts = try {
            if (set.isPhoto) {
                photoParts(set)
            } else {
                val video = prepareVideo(set)
                set = container.uploadQueue.get(id) ?: return Result.success()
                listOf(videoPart(set, video))
            }
        } catch (e: Stop) {
            return fail(set, e.message!!, attempt = null, extra = e.extra)
        }

        val token = try {
            withContext(Dispatchers.IO) { container.tokens.freshBlocking(TOKEN_MARGIN_MS) }
        } catch (e: IOException) {
            return retryOrFail(set, attempt = null, Outcome.Transient(0, "NO_RESPONSE", ambiguous = false))
        }
        if (token is Tokens.Refreshed.Rejected) return fail(set, SESSION_LOST, attempt = null)
        val owner = container.tokenStore.cachedProfile()?.id
        if (set.userId != null && owner != null && set.userId != owner) {
            return fail(set, "Подход записан под другим аккаунтом и от этого не отправится. Уберите его.", attempt = null)
        }

        val sinceId = latestSetId(set)
        val attempt = Attempt(parts.sumOf { it.size })
        progress(set, UploadPhase.Uploading, 0, attempt)

        return when (val outcome = send(set, parts, attempt)) {
            is Outcome.Created -> succeed(set, attempt)
            is Outcome.Rejected -> fail(set, outcome.message, attempt, outcome)
            is Outcome.Transient ->
                // Связь оборвалась, когда тело уже ушло, — сервер мог успеть записать подход.
                // Повторить вслепую значит завести второй такой же подход с тем же видео.
                if (outcome.ambiguous && sinceId != null && createdSince(set, sinceId)) {
                    container.clientLog.report("workout_upload_verified", mapOf("status" to outcome.status, "attempt" to runAttemptCount + 1))
                    succeed(set, attempt)
                } else {
                    retryOrFail(set, attempt, outcome)
                }
        }
    }

    // -----------------------------------------------------------------------
    // Что отправлять
    // -----------------------------------------------------------------------

    private class Part(val field: String, val uri: Uri, val mime: String, val fileName: String, val size: Long)

    /** Отказ, который повтором не лечится: человеку надо что-то сделать самому. */
    private class Stop(message: String, val extra: Map<String, Any?> = emptyMap()) : Exception(message)

    /** Фото «Разного» уходят как есть: сервер сам уменьшит их и уберёт координаты съёмки. */
    private fun photoParts(set: PendingSet): List<Part> = set.media.mapIndexed { index, media ->
        val uri = Uri.parse(media.uri)
        val size = runCatching { MediaProbe.sizeOf(applicationContext, uri) }.getOrDefault(0L).takeIf { it > 0 } ?: media.sizeBytes
        if (size > UploadLimits.MAX_PHOTO_BYTES) {
            throw Stop("Фото «${media.name}» весит ${formatSize(size)}, а сервер принимает до ${formatSize(UploadLimits.MAX_PHOTO_BYTES)}.")
        }
        if (!readable(uri)) throw Stop("Нет доступа к фото — уберите подход и выберите фото заново.")
        Part("photo", uri, media.mime, media.name.ifBlank { "photo-${index + 1}.jpg" }, size)
    }

    private fun videoPart(set: PendingSet, video: PreparedVideo): Part {
        val original = set.media.first()
        if (video.sizeBytes > UploadLimits.MAX_UPLOAD_BYTES) {
            throw Stop(
                "Видео весит ${formatSize(video.sizeBytes)}, а сервер принимает до ${formatSize(UploadLimits.MAX_UPLOAD_BYTES)}. " +
                    "Снимите ролик покороче — на один подход обычно хватает минуты.",
            )
        }
        // Сжатие не сработало, а файл большой: с телефона он не уедет — nginx ждёт ответа пять
        // минут, и такой объём по мобильной сети в это окно не проходит.
        if (!video.compressed && video.sizeBytes > UploadLimits.MAX_UNCOMPRESSED_BYTES) {
            container.clientLog.report(
                "workout_upload_blocked_uncompressed",
                mapOf("sentBytes" to video.sizeBytes, "originalBytes" to original.sizeBytes, "reason" to (video.reason ?: ""), "type" to original.mime),
            )
            throw Stop(
                "Видео весит ${formatSize(video.sizeBytes)}, и сжать его не удалось${video.reason?.let { " ($it)" } ?: ""}. " +
                    "Такой файл с телефона почти наверняка оборвётся. Снимите ролик покороче или нажмите «Повторить» — сжатие попробует ещё раз.",
            )
        }
        val uri = Uri.parse(video.uri)
        if (!readable(uri)) throw Stop("Нет доступа к видео — уберите подход и выберите ролик заново.")
        return if (video.compressed) Part("video", uri, "video/mp4", "set-${set.id.take(8)}.mp4", video.sizeBytes)
        else Part("video", uri, original.mime.ifBlank { "video/mp4" }, original.name.ifBlank { "set.mp4" }, video.sizeBytes)
    }

    private fun readable(uri: Uri): Boolean = try {
        applicationContext.contentResolver.openInputStream(uri)?.use { true } ?: false
    } catch (_: Exception) {
        false
    }

    /**
     * Сжатие — тем же шагом лесенки, что на сайте. Удачная копия запоминается в очереди: если
     * дальше оборвётся связь, повтор возьмёт её, а не будет жать ролик заново.
     */
    private suspend fun prepareVideo(set: PendingSet): PreparedVideo {
        set.prepared?.let { ready ->
            if (!ready.compressed || Uri.parse(ready.uri).path?.let { File(it).exists() } == true) return ready
        }
        val media = set.media.first()
        val source = Uri.parse(media.uri)
        val probe = try {
            withContext(Dispatchers.IO) { MediaProbe.of(applicationContext, source) }
        } catch (_: Exception) {
            // Доступ к ролику из галереи выдаётся приложению на время; после перезагрузки телефона
            // его может не остаться.
            throw Stop("Нет доступа к видео — уберите подход и выберите ролик заново.")
        }
        val size = probe.sizeBytes.takeIf { it > 0 } ?: media.sizeBytes
        val quality = set.quality

        if (VideoLadder.alreadyLight(probe.displayHeight, size, probe.durationMs, quality)) {
            return remember(set, PreparedVideo(media.uri, size, compressed = false, reason = "ролик и так лёгкий"))
        }

        // Вверх не растягиваем: ролик, снятый в 360p, от «приведения к 480p» станет только тяжелее.
        val height = if (probe.displayHeight > 0) minOf(quality.height, probe.displayHeight) else quality.height
        val bitrate = VideoLadder.bitrateFor(quality, probe.durationSec)
        val output = File(Uploads.outgoingDir(applicationContext), "${set.id}.mp4")
        container.clientLog.report(
            "video_compress_started",
            mapOf(
                "size" to size, "type" to media.mime, "quality" to quality.label, "durationSec" to probe.durationSec,
                "width" to probe.displayWidth, "height" to probe.displayHeight, "rotation" to probe.rotationDegrees,
                "codec" to "avc", "bitrate" to bitrate, "targetHeight" to height, "path" to "native",
            ),
        )
        progress(set, UploadPhase.Compressing, 0, null)
        var lastPercent = -1
        return try {
            val done = VideoTranscoder(applicationContext).transcode(source, height, bitrate, output) { percent ->
                if (percent != lastPercent) {
                    lastPercent = percent
                    progress(set, UploadPhase.Compressing, percent, null)
                }
            }
            val result = withContext(Dispatchers.IO) { MediaProbe.of(applicationContext, Uri.fromFile(output)) }
            when {
                // Ролик без картинки сервер всё равно отвергнет — отправим оригинал.
                !result.hasVideo || result.durationMs <= 0 || output.length() == 0L ->
                    fallback(set, media, size, output, "в сжатом ролике нет картинки", "BAD_OUTPUT")
                output.length() >= size -> fallback(set, media, size, output, "сжатие не уменьшило файл", "NOT_SMALLER")
                else -> {
                    container.clientLog.report(
                        "video_compress_done",
                        mapOf(
                            "path" to "native", "durationSec" to probe.durationSec, "fromBytes" to size, "toBytes" to output.length(),
                            "shrankTimes" to Math.round(size * 10.0 / output.length()) / 10.0, "elapsedMs" to done.elapsedMs,
                            "encoder" to (done.encoder ?: ""), "width" to done.width, "height" to done.height, "quality" to quality.label,
                        ),
                    )
                    remember(set, PreparedVideo(Uri.fromFile(output).toString(), output.length(), compressed = true))
                }
            }
        } catch (e: CancellationException) {
            output.delete()
            throw e
        } catch (e: Exception) {
            fallback(set, media, size, output, "сжать не удалось", (e as? VideoTranscoder.Failed)?.code ?: e.javaClass.simpleName, e.message)
        }
    }

    /** Сжать не вышло — уйдёт оригинал. Человек не должен остаться без подхода из-за кодировщика. */
    private suspend fun fallback(
        set: PendingSet, media: PendingMedia, size: Long, output: File, reason: String, code: String, detail: String? = null,
    ): PreparedVideo {
        output.delete()
        container.clientLog.report(
            "video_compress_fallback",
            mapOf("reason" to reason, "code" to code, "detail" to (detail ?: ""), "size" to size, "type" to media.mime, "path" to "native"),
        )
        return remember(set, PreparedVideo(media.uri, size, compressed = false, reason = reason))
    }

    private suspend fun remember(set: PendingSet, video: PreparedVideo): PreparedVideo {
        container.uploadQueue.update(set.id) { it.copy(prepared = video) }
        return video
    }

    // -----------------------------------------------------------------------
    // Отправка
    // -----------------------------------------------------------------------

    private sealed interface Outcome {
        data object Created : Outcome
        /** Сервер ответил отказом по существу: повтор того же запроса даст то же самое. */
        data class Rejected(val status: Int, val code: String, val message: String, val answeredBy: String, val bodyHint: String) : Outcome
        /** Связь или прокси. `ambiguous` — подход мог успеть записаться, хотя ответа мы не получили. */
        data class Transient(val status: Int, val code: String, val ambiguous: Boolean, val answeredBy: String = "none", val bodyHint: String = "") : Outcome
    }

    /** Ход одной попытки — для полоски, уведомления и журнала. */
    private class Attempt(val totalBytes: Long) {
        val startedAt = System.currentTimeMillis()
        @Volatile var sent = 0L
        @Volatile var sentAt = 0L
        @Volatile var restarts = 0
        val quarterMs = mutableListOf<Long>()

        val sentAll get() = totalBytes > 0 && sent >= totalBytes
        val percent get() = if (totalBytes > 0) (sent * 100 / totalBytes).toInt().coerceIn(0, 100) else 0
        fun uploadMs() = (if (sentAt > 0) sentAt else System.currentTimeMillis()) - startedAt
        fun serverMs() = if (sentAt > 0) System.currentTimeMillis() - sentAt else 0
    }

    private suspend fun send(set: PendingSet, parts: List<Part>, attempt: Attempt): Outcome {
        var lastPercent = -1
        val onBytes: (Long) -> Unit = { read ->
            attempt.sent += read
            val percent = attempt.percent
            while (attempt.quarterMs.size < 3 && percent >= 25 * (attempt.quarterMs.size + 1)) {
                attempt.quarterMs += System.currentTimeMillis() - attempt.startedAt
            }
            if (attempt.sentAll && attempt.sentAt == 0L) {
                attempt.sentAt = System.currentTimeMillis()
                // Байты кончились — дальше сервер молча обрабатывает файл. Это отдельный шаг, и он
                // должен быть назван: замершая на 100 % полоска читается как поломка.
                progress(set, UploadPhase.Processing, null, attempt)
            } else if (percent != lastPercent) {
                lastPercent = percent
                progress(set, UploadPhase.Uploading, percent, attempt)
            }
        }

        val body = MultipartBody.Builder().setType(MultipartBody.FORM).apply {
            // Поля — до файла: сервер читает их из file.fields, а туда попадает только то,
            // что пришло раньше видео. Порядок не менять.
            addFormDataPart("exerciseId", set.exerciseId.toString())
            if (set.measurement == Measurement.FREE) {
                addFormDataPart("freeName", set.freeName.orEmpty())
                set.freeResult?.takeIf { it.isNotBlank() }?.let { addFormDataPart("freeResult", it) }
            } else {
                addFormDataPart("repetitions", (set.repetitions ?: 0).toString())
            }
            addFormDataPart("performedOn", set.performedOn)
            set.note?.takeIf { it.isNotBlank() }?.let { addFormDataPart("note", it) }
            set.postToTelegram?.let { addFormDataPart("postToTelegram", if (it) "1" else "0") }
            parts.forEachIndexed { index, part ->
                // Счётчик пошёл заново — OkHttp начал тело ещё раз после обрыва соединения.
                val onStart: () -> Unit = if (index == 0) ({ if (attempt.sent > 0) { attempt.restarts += 1; attempt.sent = 0 } }) else ({})
                addFormDataPart(part.field, part.fileName, UriRequestBody(applicationContext, part.uri, part.mime, part.size, onStart, onBytes))
            }
        }.build()

        val request = Request.Builder().url("${container.siteUrl}/api/v1/me/workouts").post(OneShotBody(body)).build()
        return try {
            container.http.upload.newCall(request).await().use { response -> outcomeOf(response) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: IOException) {
            Outcome.Transient(0, "NO_RESPONSE", ambiguous = attempt.sentAll)
        }
    }

    private fun outcomeOf(response: Response): Outcome {
        if (response.isSuccessful) return Outcome.Created
        val text = runCatching { response.body?.string().orEmpty() }.getOrDefault("")
        val error = runCatching { AppJson.decodeFromString(ApiError.serializer(), text) }.getOrNull()?.takeIf { it.code.isNotBlank() }
        // Ответ без нашего JSON — значит, отвечали не мы, а nginx или прокси по дороге.
        val answeredBy = if (error != null) "app" else "proxy"
        val hint = if (error == null) text.take(120) else ""
        val status = response.code
        return when {
            // Подпись сервер проверяет до того, как браться за подход, — значит, его точно нет.
            // Токен перехватчик уже обновил; со следующей попытки уйдёт новый, а если сессии
            // больше нет, следующая попытка это и скажет.
            status == 401 -> Outcome.Transient(status, error?.code ?: "UNAUTHORIZED", ambiguous = false, answeredBy, hint)
            status == 408 || status == 429 -> Outcome.Transient(status, error?.code ?: "HTTP_$status", ambiguous = false, answeredBy, hint)
            // Прокси не дождался сервера: тот мог и дописать подход — проверим дневник.
            status == 502 || status == 504 -> Outcome.Transient(status, error?.code ?: "HTTP_$status", ambiguous = true, answeredBy, hint)
            status >= 500 && error == null -> Outcome.Transient(status, "HTTP_$status", ambiguous = false, answeredBy, hint)
            status == 413 -> Outcome.Rejected(status, error?.code ?: "FILE_TOO_LARGE", error?.detail?.ifBlank { null } ?: "Файл больше, чем принимает сервер.", answeredBy, hint)
            else -> Outcome.Rejected(status, error?.code ?: "HTTP_$status", error?.detail?.ifBlank { null } ?: "Сервер не принял подход (код $status).", answeredBy, hint)
        }
    }

    // -----------------------------------------------------------------------
    // Исход
    // -----------------------------------------------------------------------

    private suspend fun succeed(set: PendingSet, attempt: Attempt): Result {
        container.uploads.deleteFiles(set)
        container.uploadQueue.remove(set.id)
        container.uploads.markCompleted(set.exerciseId)
        NotificationManagerCompat.from(applicationContext).cancel(UploadNotifications.progressId(set))
        notifications.done(set, set.postToTelegram == true)
        val uploadMs = attempt.uploadMs()
        container.clientLog.report(
            "workout_upload_done",
            mapOf(
                "sentBytes" to attempt.sent, "uploadMs" to uploadMs, "serverMs" to attempt.serverMs(),
                "elapsedMs" to uploadMs + attempt.serverMs(),
                "kbPerSec" to attempt.sent / 1024 / maxOf(1L, uploadMs / 1000),
                "ms25" to (attempt.quarterMs.getOrNull(0) ?: 0), "ms50" to (attempt.quarterMs.getOrNull(1) ?: 0),
                "ms75" to (attempt.quarterMs.getOrNull(2) ?: 0), "restarts" to attempt.restarts,
                "attempt" to runAttemptCount + 1, "compressed" to (set.prepared?.compressed ?: false), "photos" to if (set.isPhoto) set.media.size else 0,
            ),
        )
        return Result.success()
    }

    private suspend fun retryOrFail(set: PendingSet, attempt: Attempt?, outcome: Outcome.Transient): Result {
        val last = runAttemptCount + 1 >= MAX_ATTEMPTS
        report(set, attempt, outcome.status, outcome.code, outcome.answeredBy, outcome.bodyHint, retrying = !last)
        if (!last) return Result.retry()
        val message = if (outcome.ambiguous) {
            "Связь прервалась, когда видео уже дошло. Если подхода нет в дневнике — нажмите «Повторить»."
        } else {
            "Связь прервалась. Видео сохранено в приложении — нажмите «Повторить», когда связь наладится."
        }
        return markFailed(set, message)
    }

    private suspend fun fail(set: PendingSet, message: String, attempt: Attempt?, outcome: Outcome.Rejected? = null, extra: Map<String, Any?> = emptyMap()): Result {
        report(set, attempt, outcome?.status ?: 0, outcome?.code ?: "CLIENT", outcome?.answeredBy ?: "none", outcome?.bodyHint ?: "", retrying = false, extra + ("reason" to message))
        return markFailed(set, message)
    }

    private suspend fun markFailed(set: PendingSet, message: String): Result {
        container.uploadQueue.update(set.id) { it.copy(failure = message) }
        NotificationManagerCompat.from(applicationContext).cancel(UploadNotifications.progressId(set))
        notifications.failed(set, message)
        return Result.failure()
    }

    private fun report(
        set: PendingSet, attempt: Attempt?, status: Int, code: String, answeredBy: String, bodyHint: String,
        retrying: Boolean, extra: Map<String, Any?> = emptyMap(),
    ) {
        val prepared = container.uploadQueue.get(set.id)?.prepared ?: set.prepared
        container.clientLog.report(
            "workout_upload_failed",
            mapOf(
                "phase" to if (attempt?.sentAll == true) "processing" else "uploading",
                "percent" to (attempt?.percent ?: -1),
                "sentBytes" to (prepared?.sizeBytes ?: set.media.sumOf { it.sizeBytes }),
                "originalBytes" to set.media.sumOf { it.sizeBytes },
                "compressed" to (prepared?.compressed ?: false),
                "compressPath" to if (prepared?.compressed == true) "native" else "none",
                "compressSkipReason" to (prepared?.reason ?: ""),
                "type" to if (set.isPhoto) "${set.media.size} photos" else set.media.first().mime,
                "uploadedBytes" to (attempt?.sent ?: 0), "uploadMs" to (attempt?.uploadMs() ?: 0), "serverMs" to (attempt?.serverMs() ?: 0),
                "restarts" to (attempt?.restarts ?: 0), "status" to status, "code" to code,
                "answeredBy" to answeredBy, "bodyHint" to bodyHint, "attempt" to runAttemptCount + 1, "retrying" to retrying,
            ) + extra,
        )
    }

    // -----------------------------------------------------------------------
    // Дневник: дошёл ли подход, ответа о котором мы не получили
    // -----------------------------------------------------------------------

    /** Последний подход в дневнике до отправки. null — дневник не загрузился, сверяться не с чем. */
    private suspend fun latestSetId(set: PendingSet): Int? = runCatching {
        container.api.workouts(set.exerciseId, daysCovering(set.performedOn)).days.flatMap { it.sets }.maxOfOrNull { it.id } ?: 0
    }.getOrNull()

    /**
     * Появился ли в дневнике наш подход. Номера подходов растут, поэтому новее снимка — значит,
     * записан после начала отправки; день и результат совпадают — значит, это он.
     */
    private suspend fun createdSince(set: PendingSet, sinceId: Int): Boolean = runCatching {
        container.api.workouts(set.exerciseId, daysCovering(set.performedOn)).days.flatMap { it.sets }.any { s ->
            s.id > sinceId && s.performedOn == set.performedOn &&
                if (set.measurement == Measurement.FREE) s.freeName == set.freeName else s.repetitions == set.repetitions
        }
    }.getOrDefault(false)

    private fun daysCovering(performedOn: String): Int =
        (ChronoUnit.DAYS.between(LocalDate.parse(performedOn), LocalDate.now(ZoneOffset.UTC)) + 2).toInt().coerceIn(2, 3650)

    // -----------------------------------------------------------------------
    // Ход в шторке и в дневнике
    // -----------------------------------------------------------------------

    private var lastNotifiedAt = 0L

    private fun progress(set: PendingSet, phase: UploadPhase, percent: Int?, attempt: Attempt?) {
        setProgressAsync(
            workDataOf(
                KEY_PHASE to phase.name, KEY_PERCENT to (percent ?: -1),
                KEY_SENT to (attempt?.sent ?: 0L), KEY_TOTAL to (attempt?.totalBytes ?: 0L),
            ),
        )
        // Чаще раза в секунду система уведомления всё равно не перерисует, а лишние отбросит.
        val now = System.currentTimeMillis()
        if (phase == UploadPhase.Uploading && percent != 100 && now - lastNotifiedAt < 1000) return
        lastNotifiedAt = now
        val detail = attempt?.let { "${formatSize(it.sent)} из ${formatSize(it.totalBytes)}" }
        runCatching {
            @Suppress("MissingPermission")
            NotificationManagerCompat.from(applicationContext)
                .notify(UploadNotifications.progressId(set), notifications.progress(set, phase, percent, detail))
        }
    }

    private suspend fun goForeground(set: PendingSet, phase: UploadPhase, percent: Int?) {
        val notification = notifications.progress(set, phase, percent)
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(UploadNotifications.progressId(set), notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(UploadNotifications.progressId(set), notification)
        }
        // Не дали (Android 12+ из фона) — работаем без защиты: отправка всё равно пойдёт,
        // просто система сможет её прервать, и тогда WorkManager повторит её сам.
        runCatching { setForeground(info) }
    }

    companion object {
        const val KEY_ID = "id"
        const val KEY_PHASE = "phase"
        const val KEY_PERCENT = "percent"
        const val KEY_SENT = "sent"
        const val KEY_TOTAL = "total"

        /** Сколько раз пробуем сами, прежде чем показать «Повторить»: обрывы в зале — обычное дело. */
        private const val MAX_ATTEMPTS = 4
        /** С каким запасом нужен токен: ролик по мобильной сети едет минутами. */
        private const val TOKEN_MARGIN_MS = 10 * 60_000L

        private const val SESSION_LOST = "Сессия истекла. Войдите заново — подход дождётся и отправится по кнопке «Повторить»."

        private val turnstile = Mutex()
    }
}

/** Запрос, который отменяется вместе с корутиной: убрали подход — оборвалась и отправка. */
private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
    continuation.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) {
            if (continuation.isActive) continuation.resume(response) else response.close()
        }
        override fun onFailure(call: Call, e: IOException) {
            if (continuation.isActive) continuation.resumeWithException(e)
        }
    })
}
