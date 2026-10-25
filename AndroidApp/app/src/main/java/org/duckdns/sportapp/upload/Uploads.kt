package org.duckdns.sportapp.upload

import android.content.Context
import android.net.Uri
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import java.io.File
import java.util.concurrent.TimeUnit

/** Где сейчас подход по дороге на сервер — то, что видно в дневнике и в шторке. */
enum class UploadPhase { Waiting, Compressing, Uploading, Processing, Retrying, Failed }

data class UploadItem(
    val set: PendingSet,
    val phase: UploadPhase,
    val percent: Int? = null,
    val sentBytes: Long = 0,
    val totalBytes: Long = 0,
    val message: String? = null,
)

/**
 * Отправка подходов: поставить в очередь, повторить, убрать — и что сейчас с каждым.
 *
 * Сама работа — [UploadWorker]. Отсюда её только ставят: подход уходит в фон сразу после
 * нажатия «Отправить», и экран записи больше ничего не ждёт.
 */
class Uploads(private val context: Context, private val queue: UploadQueue) {

    private val workManager by lazy { WorkManager.getInstance(context) }
    private val notifications by lazy { UploadNotifications(context) }

    private val _completed = MutableSharedFlow<Int>(extraBufferCapacity = 8)

    /** Подход дошёл до сервера — дневнику этого упражнения пора перечитать себя. */
    val completed: SharedFlow<Int> = _completed.asSharedFlow()

    internal fun markCompleted(exerciseId: Int) {
        _completed.tryEmit(exerciseId)
    }

    val items: Flow<List<UploadItem>> by lazy {
        combine(queue.items, workManager.getWorkInfosByTagFlow(TAG)) { sets, infos ->
            sets.map { set -> itemOf(set, infos.filter { "$ID_TAG${set.id}" in it.tags }) }
        }
    }

    suspend fun enqueue(set: PendingSet) {
        queue.put(set)
        schedule(set.id)
    }

    /**
     * Повтор по кнопке. Удачно сжатая копия остаётся — второй раз ролик не жмётся, — а вот
     * отказ сжатия забывается: вдруг кодировщик был занят, и теперь ролик сожмётся.
     */
    suspend fun retry(id: String) {
        queue.get(id)?.let(notifications::dismiss)
        queue.update(id) { it.copy(failure = null, prepared = it.prepared?.takeIf { p -> p.compressed }) }
        schedule(id)
    }

    suspend fun discard(id: String) {
        workManager.cancelUniqueWork(id)
        queue.get(id)?.let {
            deleteFiles(it)
            notifications.dismiss(it)
        }
        queue.remove(id)
    }

    /**
     * Неудачу увидели в приложении: подход с «Повторить» ждёт на экране, и уведомление о нём
     * только висело бы в шторке и в счётчике на значке.
     */
    fun seen(set: PendingSet) = notifications.dismiss(set)

    /** Выход из аккаунта: недоехавшие подходы принадлежат ему, отправлять их от другого нельзя. */
    suspend fun discardAll() {
        for (set in queue.items.value) discard(set.id)
    }

    private fun schedule(id: String) {
        val request = OneTimeWorkRequestBuilder<UploadWorker>()
            .setInputData(workDataOf(UploadWorker.KEY_ID to id))
            // Без связи работа ждёт её сама — человеку не надо стоять над экраном.
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .addTag(TAG)
            .addTag("$ID_TAG$id")
            .build()
        workManager.enqueueUniqueWork(id, ExistingWorkPolicy.REPLACE, request)
    }

    private fun itemOf(set: PendingSet, infos: List<WorkInfo>): UploadItem {
        // После повтора у подхода две работы: отменённая прежняя и новая. Смотрим на живую.
        val info = infos.firstOrNull { it.state == WorkInfo.State.RUNNING }
            ?: infos.firstOrNull { it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.BLOCKED }
            ?: infos.firstOrNull { it.state != WorkInfo.State.CANCELLED }
        if (set.failure != null && (info == null || info.state.isFinished)) {
            return UploadItem(set, UploadPhase.Failed, message = set.failure)
        }
        return when (info?.state) {
            WorkInfo.State.RUNNING -> {
                val p = info.progress
                val phase = runCatching { UploadPhase.valueOf(p.getString(UploadWorker.KEY_PHASE) ?: "") }.getOrDefault(UploadPhase.Waiting)
                UploadItem(
                    set, phase,
                    percent = p.getInt(UploadWorker.KEY_PERCENT, -1).takeIf { it >= 0 },
                    sentBytes = p.getLong(UploadWorker.KEY_SENT, 0),
                    totalBytes = p.getLong(UploadWorker.KEY_TOTAL, 0),
                )
            }
            // Работа, ещё ни разу не запущенная, стоит за условием «есть сеть»: она ждёт связи.
            // Запущенная, но стоящая за другой отправкой, приходит сюда как RUNNING.
            WorkInfo.State.ENQUEUED, WorkInfo.State.BLOCKED ->
                if (info.runAttemptCount > 0) UploadItem(set, UploadPhase.Retrying, message = "Связь прервалась — отправка повторится сама.")
                else UploadItem(set, UploadPhase.Waiting, message = "Ждёт связи")
            // Удачная работа убирает подход из очереди сама; это мгновение между двумя событиями.
            WorkInfo.State.SUCCEEDED -> UploadItem(set, UploadPhase.Processing)
            else -> UploadItem(set, UploadPhase.Failed, message = set.failure ?: "Отправка остановилась. Нажмите «Повторить».")
        }
    }

    /** Файлы подхода, которые принадлежат приложению: сжатая копия и снятый камерой ролик. */
    internal fun deleteFiles(set: PendingSet) {
        set.prepared?.takeIf { it.compressed }?.let { ownFile(it.uri, outgoingDir(context))?.delete() }
        for (media in set.media) ownFile(media.uri, capturesDir(context))?.delete()
    }

    /** Только то, что лежит в нашем каталоге: ролик из галереи — чужой, его не трогаем. */
    private fun ownFile(uri: String, dir: File): File? {
        val parsed = Uri.parse(uri)
        if (parsed.scheme != "file") return null
        return File(parsed.path ?: return null).takeIf { it.parentFile == dir }
    }

    companion object {
        const val TAG = "upload"
        private const val ID_TAG = "upload:"

        /** Сжатые копии — в памяти приложения, а не в кеше: кеш система чистит, не спросив. */
        fun outgoingDir(context: Context): File = File(context.filesDir, "outgoing").apply { mkdirs() }

        /** Снятое камерой для подхода. Тот же каталог объявлен для FileProvider в file_paths.xml. */
        fun capturesDir(context: Context): File = File(context.filesDir, "captures").apply { mkdirs() }
    }
}
