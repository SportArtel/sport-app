package org.duckdns.sportapp.ui

import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.Exercise
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.data.WorkoutLog
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.upload.MediaProbe
import org.duckdns.sportapp.upload.PendingMedia
import org.duckdns.sportapp.upload.PendingSet
import org.duckdns.sportapp.upload.Probe
import org.duckdns.sportapp.upload.UploadLimits
import org.duckdns.sportapp.upload.Uploads
import org.duckdns.sportapp.upload.VideoLadder
import org.duckdns.sportapp.upload.VideoQuality
import org.duckdns.sportapp.upload.formatSize
import java.io.File
import java.time.LocalDate
import java.util.UUID

/** Выбранный файл с тем, что о нём удалось узнать до отправки. */
data class Picked(val uri: Uri, val mime: String, val name: String, val size: Long, val probe: Probe?, val thumbnail: Bitmap?) {
    val isVideo get() = mime.startsWith("video/")
    val isImage get() = mime.startsWith("image/")
}

/**
 * Как человек оставил галочку «выложить в канал» в последнем подходе, который ещё едет.
 *
 * Сервер помнит её по дошедшим подходам, а эти новее: сжатие и отправка идут в фоне, и следующий
 * подход в зале записывают раньше, чем доедет предыдущий. null — таких нет, и верно то, что
 * помнит сервер.
 */
internal fun lastPostChoice(queue: List<PendingSet>, userId: Int?): Boolean? =
    queue.filter { it.userId == userId && it.postToTelegram != null }.maxByOrNull { it.createdAt }?.postToTelegram

class RecordViewModel(private val container: AppContainer, private val exerciseId: Int) : ViewModel() {

    data class UiState(
        val loading: Boolean = true,
        val loadError: String? = null,
        val exercise: Exercise? = null,
        val log: WorkoutLog? = null,
        val reps: String = "",
        val freeName: String = "",
        val freeResult: String = "",
        val note: String = "",
        val date: LocalDate = Format.todayUtc(),
        val media: List<Picked> = emptyList(),
        val probing: Boolean = false,
        val quality: VideoQuality = VideoQuality.Q480,
        val postToTelegram: Boolean = true,
        val error: String? = null,
        /** Неделю загрузить не вышло — подход всё равно встанет в очередь. */
        val offline: Boolean = false,
    ) {
        val free get() = exercise?.measurement == Measurement.FREE
        val video get() = media.firstOrNull()?.takeIf { it.isVideo }
        val photos get() = media.filter { it.isImage }

        /**
         * С какого дня можно записать подход: идущая неделя и сутки после закрытия прошлой.
         * Это подсказка — решает сервер, и на закрытую неделю он ответит отказом с объяснением.
         */
        val firstDay: LocalDate get() = log?.currentWeek?.openFrom?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: Format.todayUtc()
    }

    private val app = container.app
    private val userId get() = (container.auth.state.value as? AuthRepository.State.LoggedIn)?.user?.id
    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()

    /** Снятые сейчас ролики: если подход так и не отправят, их надо стереть. */
    private val captures = mutableSetOf<File>()
    private var sent = false

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, loadError = null) }
            val exercise = try {
                container.exercises.get(exerciseId)
            } catch (e: Exception) {
                null
            }
            if (exercise == null) {
                _state.update { it.copy(loading = false, loadError = "Упражнение не загрузилось. Проверьте связь и попробуйте ещё раз.") }
                return@launch
            }
            // Неделя нужна только для подсказок — с какого дня можно записать и есть ли канал.
            // Без связи форма работает и так: день — сегодня, а отправка дождётся сети сама.
            val log = runCatching { container.api.workouts(exerciseId, days = 7) }.getOrNull()
            // Галочка канала — как её оставили в прошлый раз, здесь или на сайте.
            val post = lastPostChoice(container.uploadQueue.items.value, userId) ?: log?.telegramChannel?.postToTelegram ?: true
            _state.update { it.copy(loading = false, exercise = exercise, log = log, offline = log == null, postToTelegram = post) }
        }
    }

    fun setReps(value: String) = _state.update { it.copy(reps = value.filter(Char::isDigit).take(5), error = null) }
    fun setFreeName(value: String) = _state.update { it.copy(freeName = value.take(UploadLimits.MAX_FREE_TEXT), error = null) }
    fun setFreeResult(value: String) = _state.update { it.copy(freeResult = value.take(UploadLimits.MAX_FREE_TEXT)) }
    fun setNote(value: String) = _state.update { it.copy(note = value.take(UploadLimits.MAX_NOTE)) }
    fun setDate(value: LocalDate) = _state.update { it.copy(date = value) }
    fun setQuality(value: VideoQuality) = _state.update { it.copy(quality = value) }
    fun setPostToTelegram(value: Boolean) = _state.update { it.copy(postToTelegram = value) }

    /**
     * Куда камере писать ролик. Файл в памяти приложения, а не в галерее: доступ к нему не
     * кончится, даже если процесс умрёт, пока отправка ждёт связи. Так же снимает и сайт —
     * его съёмка в галерею тоже не попадает.
     */
    fun newCapture(): Uri {
        val file = File(Uploads.capturesDir(app), "${UUID.randomUUID()}.mp4")
        captures += file
        return FileProvider.getUriForFile(app, "${app.packageName}.files", file)
    }

    /** Камера вернулась. Пустой файл — съёмку отменили или камера писала не туда, куда просили. */
    fun onCaptured(target: Uri, ok: Boolean, returned: Uri?) {
        val file = captures.firstOrNull { FileProvider.getUriForFile(app, "${app.packageName}.files", it) == target }
        if (file != null && file.length() > 0) {
            onPicked(listOf(Uri.fromFile(file)), source = "camera")
        } else {
            file?.let { it.delete(); captures -= it }
            when {
                ok && returned != null -> onPicked(listOf(returned), source = "camera")
                ok -> _state.update { it.copy(error = "Камера не вернула видео. Снимите ролик камерой телефона и выберите его из галереи.") }
            }
        }
    }

    /** На телефоне нет приложения камеры, которое умеет снимать по просьбе других. */
    fun cameraMissing(target: Uri) {
        onCaptured(target, ok = false, returned = null)
        _state.update { it.copy(error = "Не нашлось приложения камеры. Снимите ролик камерой телефона и выберите его из галереи.") }
    }

    fun onPicked(uris: List<Uri>, source: String) {
        if (uris.isEmpty()) return
        viewModelScope.launch {
            _state.update { it.copy(probing = true, error = null) }
            val picked = withContext(Dispatchers.IO) { uris.map(::describe) }
            val free = _state.value.free
            val images = picked.filter { it.isImage }
            val videos = picked.filter { it.isVideo }
            val problem = when {
                picked.any { !it.isImage && !it.isVideo } -> "Это не видео и не фото. Выберите ролик${if (free) " или фото" else ""}."
                images.isEmpty() && videos.size > 1 -> "Видео — одно на подход. Несколько видео — это несколько подходов."
                images.isNotEmpty() && !free -> "Фото подходит только для «Разного». В зачётных упражнениях нужно видео: по нему считают повторения."
                images.isNotEmpty() && videos.isNotEmpty() -> "К подходу — одно видео или до ${UploadLimits.MAX_PHOTOS} фото, вместе их не приложить."
                images.size > UploadLimits.MAX_PHOTOS -> "Не больше ${UploadLimits.MAX_PHOTOS} фото на подход, а выбрано ${images.size}."
                videos.firstOrNull()?.probe?.hasVideo == false -> "В этом файле нет изображения. Выберите другой ролик."
                else -> null
            }
            if (problem != null) {
                _state.update { it.copy(probing = false, error = problem) }
                return@launch
            }
            // Доступ к выбранному в галерее — надолго: отправка может начаться, когда приложение
            // уже закрыто, и тогда временного разрешения ей не хватит.
            for (p in picked) if (p.uri.scheme == "content") {
                runCatching { app.contentResolver.takePersistableUriPermission(p.uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            }
            releaseUnusedCaptures(keep = picked.map { it.uri })
            val video = videos.firstOrNull()
            _state.update {
                it.copy(
                    probing = false, media = picked,
                    quality = video?.probe?.let { p -> VideoLadder.recommended(p.durationSec) } ?: VideoQuality.Q480,
                )
            }
            video?.let { reportPicked(it, source) }
        }
    }

    fun clearMedia() {
        releaseUnusedCaptures(keep = emptyList())
        _state.update { it.copy(media = emptyList()) }
    }

    /**
     * Ставит подход в очередь. Дальше всё идёт в фоне — сжатие, отправка, обработка, — и экран
     * записи больше ничего не ждёт: человек может свернуть приложение сразу.
     *
     * @return true — подход поставлен, экран можно закрывать.
     */
    fun send(): Boolean {
        val s = _state.value
        val exercise = s.exercise ?: return false
        val problem = validate(s)
        if (problem != null) {
            _state.update { it.copy(error = problem) }
            return false
        }
        val set = PendingSet(
            id = UUID.randomUUID().toString(),
            userId = userId,
            exerciseId = exercise.id,
            exerciseName = exercise.name,
            measurement = exercise.measurement,
            performedOn = s.date.toString(),
            repetitions = if (s.free) null else s.reps.toInt(),
            freeName = if (s.free) s.freeName.trim() else null,
            freeResult = if (s.free) s.freeResult.trim().ifBlank { null } else null,
            note = if (s.free) null else s.note.trim().ifBlank { null },
            // Галочки на экране не было — поле не уходит, и сервер решит, как в прошлый раз.
            postToTelegram = s.log?.telegramChannel?.let { s.postToTelegram },
            media = s.media.map { PendingMedia(it.uri.toString(), it.mime, it.name, it.size, it.probe?.durationMs ?: 0) },
            quality = s.quality,
            createdAt = System.currentTimeMillis(),
        )
        sent = true
        // Не в viewModelScope: экран закроется сразу, а постановка в очередь должна доехать.
        container.scope.launch { container.uploads.enqueue(set) }
        if (set.postToTelegram == true) container.botHint.arm()
        return true
    }

    /** Проверка до отправки: показывает, что не так, и не даёт спросить разрешение зря. */
    fun isValid(): Boolean {
        val problem = validate(_state.value) ?: return true
        _state.update { it.copy(error = problem) }
        return false
    }

    private fun validate(s: UiState): String? {
        if (container.releases.state.value is ReleaseChecker.State.Required) {
            return "Эта версия приложения устарела — обновите её, прежде чем отправлять подходы."
        }
        if (s.free) {
            if (s.freeName.isBlank()) return "Напишите, что за упражнение"
        } else {
            val reps = s.reps.toIntOrNull()
            val minutes = s.exercise?.measurement == Measurement.MINUTES
            if (reps == null) return if (minutes) "Введите количество минут" else "Введите количество повторений"
            if (reps > UploadLimits.MAX_REPS) return "Не больше ${UploadLimits.MAX_REPS}"
        }
        if (s.media.isEmpty()) return if (s.free) "К подходу нужно приложить видео или фото" else "К подходу нужно приложить видео"
        s.photos.firstOrNull { it.size > UploadLimits.MAX_PHOTO_BYTES }?.let {
            return "Фото «${it.name}» весит ${formatSize(it.size)}, а сервер принимает до ${formatSize(UploadLimits.MAX_PHOTO_BYTES)}."
        }
        if (s.date.isAfter(Format.todayUtc())) return "Нельзя записать подход будущей датой"
        return null
    }

    private fun describe(uri: Uri): Picked {
        val mime = (if (uri.scheme == "file") null else app.contentResolver.getType(uri))
            ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(uri.toString()))
            ?: "application/octet-stream"
        val name = MediaProbe.displayName(app, uri) ?: uri.lastPathSegment ?: "file"
        val size = runCatching { MediaProbe.sizeOf(app, uri) }.getOrDefault(0L)
        val video = mime.startsWith("video/")
        val probe = if (video) runCatching { MediaProbe.of(app, uri) }.getOrNull() else null
        val thumbnail = if (video) MediaProbe.frame(app, uri) else null
        return Picked(uri, mime, name, size, probe, thumbnail)
    }

    private fun reportPicked(video: Picked, source: String) {
        val probe = video.probe
        container.clientLog.report(
            "video_picked",
            mapOf(
                "source" to source, "size" to video.size, "type" to video.mime,
                "durationSec" to probe?.durationSec, "width" to probe?.displayWidth, "height" to probe?.displayHeight,
                "rotation" to probe?.rotationDegrees, "hasAudio" to probe?.hasAudio,
                "sdk" to Build.VERSION.SDK_INT, "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
            ),
        )
    }

    private fun releaseUnusedCaptures(keep: List<Uri>) {
        val kept = keep.mapNotNull { if (it.scheme == "file") it.path else null }.toSet()
        captures.filter { it.path !in kept }.forEach { it.delete(); captures -= it }
    }

    override fun onCleared() {
        // Подход не отправили — снятые для него ролики никому не нужны. Отправленные живут,
        // пока не доедут: их сотрёт отправка.
        if (!sent) captures.forEach(File::delete)
    }
}
