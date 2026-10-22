package org.duckdns.sportapp.upload

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import org.duckdns.sportapp.data.AppJson
import org.duckdns.sportapp.data.Measurement
import java.io.File

/** Выбранный файл: одно видео или до десяти фото «Разного». */
@Serializable
data class PendingMedia(
    val uri: String,
    val mime: String,
    val name: String,
    val sizeBytes: Long,
    val durationMs: Long = 0,
)

/**
 * Что уйдёт на сервер вместо выбранного ролика: сжатая копия или, если сжать не вышло,
 * оригинал. Запоминается, чтобы повтор после обрыва связи не сжимал ролик заново.
 */
@Serializable
data class PreparedVideo(
    val uri: String,
    val sizeBytes: Long,
    val compressed: Boolean,
    val reason: String? = null,
)

/** Подход, который записан на телефоне, но ещё не дошёл до сервера. */
@Serializable
data class PendingSet(
    val id: String,
    /** Чей подход. Сессия истекла, а вошёл другой человек — чужой ролик под его именем не уйдёт. */
    val userId: Int? = null,
    val exerciseId: Int,
    val exerciseName: String,
    val measurement: Measurement,
    /** `yyyy-MM-dd` — тот же день, что ушёл бы с сайта. */
    val performedOn: String,
    val repetitions: Int? = null,
    val freeName: String? = null,
    val freeResult: String? = null,
    val note: String? = null,
    /**
     * null — галочки на экране не было: канала нет или неделя не загрузилась. Тогда поле не
     * отправляется, и сервер поступает так, как человек решил в прошлый раз.
     */
    val postToTelegram: Boolean? = null,
    val media: List<PendingMedia>,
    val quality: VideoQuality = VideoQuality.Q480,
    val createdAt: Long,
    val prepared: PreparedVideo? = null,
    /** Почему не доехал — после того, как автоматические повторы кончились. */
    val failure: String? = null,
) {
    val isPhoto: Boolean get() = media.firstOrNull()?.mime?.startsWith("image/") == true

    /** «15 повт.», «20 мин.», «планка — 3 подхода по 20». */
    val result: String
        get() = when (measurement) {
            Measurement.FREE -> listOfNotNull(freeName, freeResult?.takeIf { it.isNotBlank() }).joinToString(" — ")
            Measurement.MINUTES -> "$repetitions мин."
            Measurement.REPS -> "$repetitions повт."
        }
}

/**
 * Очередь подходов, которые ещё едут.
 *
 * WorkManager помнит, идёт ли работа, но не отдаёт обратно, что именно она отправляет. А дневнику
 * надо показать, какие подходы ещё в пути и какие не доехали, — поэтому описание подхода лежит
 * здесь, в маленьком файле, и переживает и свёрнутое приложение, и смерть процесса.
 */
class UploadQueue(context: Context) {
    private val file = File(context.filesDir, "uploads.json")
    private val mutex = Mutex()
    private val serializer = ListSerializer(PendingSet.serializer())

    private val _items = MutableStateFlow(read())
    val items: StateFlow<List<PendingSet>> = _items.asStateFlow()

    fun get(id: String): PendingSet? = _items.value.firstOrNull { it.id == id }

    suspend fun put(set: PendingSet) = change { list -> list.filterNot { it.id == set.id } + set }

    suspend fun update(id: String, transform: (PendingSet) -> PendingSet) =
        change { list -> list.map { if (it.id == id) transform(it) else it } }

    suspend fun remove(id: String) = change { list -> list.filterNot { it.id == id } }

    suspend fun clear() = change { emptyList() }

    private suspend fun change(transform: (List<PendingSet>) -> List<PendingSet>) = mutex.withLock {
        val next = transform(_items.value)
        withContext(Dispatchers.IO) { write(next) }
        _items.value = next
    }

    private fun read(): List<PendingSet> =
        runCatching { AppJson.decodeFromString(serializer, file.readText()) }.getOrDefault(emptyList())

    /** Через временный файл: оборванная запись не должна стереть очередь целиком. */
    private fun write(list: List<PendingSet>) {
        val tmp = File(file.path + ".tmp")
        tmp.writeText(AppJson.encodeToString(serializer, list))
        tmp.renameTo(file)
    }
}
