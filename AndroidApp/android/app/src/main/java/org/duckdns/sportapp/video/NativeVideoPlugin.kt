package org.duckdns.sportapp.video

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import androidx.activity.result.ActivityResult
import androidx.lifecycle.Observer
import androidx.work.Data
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.UUID

/**
 * Съёмка, сжатие и отправка — то, что веб-странице не давалось.
 *
 * Плёнка с роликом в WebView не попадает вообще: страница получает только ссылку и цифры.
 * Оригинал на 190 МБ живёт в файловой системе, кодировщик читает его оттуда же, а наверх
 * уходит путь к готовому файлу. Именно из-за обратного — файла, затянутого в память вкладки, —
 * браузер и падал на длинных роликах.
 */
@CapacitorPlugin(name = "NativeVideo")
class NativeVideoPlugin : Plugin() {

    private val transcoder by lazy { VideoTranscoder(context) }

    /** Наблюдатели за идущими отправками: снимаются, когда работа закончилась. */
    private val watched = mutableMapOf<UUID, Observer<WorkInfo?>>()

    /**
     * Идущее сжатие.
     *
     * Вызов из веба висит до конца обработки, и у отмены нет иного способа его отпустить.
     * Без этой ссылки `cancel()` останавливал кодировщик, но обещание на странице не
     * получало ответа никогда — а форма ждёт именно его, чтобы разблокировать отправку.
     */
    private var compressing: PluginCall? = null

    // -----------------------------------------------------------------------
    // Выбор ролика
    // -----------------------------------------------------------------------

    /**
     * Снять на камеру или выбрать из галереи.
     *
     * Разрешений не спрашиваем ни на то, ни на другое: съёмку ведёт приложение камеры, выбор —
     * системный выбиратель, и оба отдают нам готовую ссылку. Объяви мы CAMERA в манифесте —
     * Android начал бы требовать разрешение там, где сейчас обходится без него.
     */
    @PluginMethod
    fun pick(call: PluginCall) {
        val intent = if (call.getString("source") == "camera") {
            Intent(MediaStore.ACTION_VIDEO_CAPTURE)
        } else {
            // OPEN_DOCUMENT, а не GET_CONTENT: только он умеет отдать доступ к файлу
            // надолго. Доступ нужен не на секунду — если сжать ролик не удалось, отправлять
            // придётся оригинал, и делать это будет фоновая работа, уже после того как
            // человек ушёл с экрана.
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                type = "video/*"
                addCategory(Intent.CATEGORY_OPENABLE)
                addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }
        startActivityForResult(call, intent, "pickResult")
    }

    @ActivityCallback
    private fun pickResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.reject("ERR_NO_VIDEO", "камера не вернула файл")
            return
        }
        // Доступ к выбранному файлу — на будущее, а не только на этот экран. Камера
        // отдаёт свой ролик иначе, и там просить нечего: на такой ссылке это бросает.
        runCatching {
            context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        try {
            val probe = MediaProbe.of(context, uri)
            call.resolve(
                JSObject()
                    .put("cancelled", false)
                    .put("uri", uri.toString())
                    .put("size", probe.sizeBytes)
                    .put("durationMs", probe.durationMs)
                    .put("width", probe.width)
                    .put("height", probe.height)
                    .put("displayHeight", probe.displayHeight)
                    .put("rotation", probe.rotationDegrees)
                    .put("hasAudio", probe.hasAudio)
            )
        } catch (e: Exception) {
            call.reject("ERR_PROBE", e.message ?: "не удалось прочитать ролик")
        }
    }

    // -----------------------------------------------------------------------
    // Сжатие
    // -----------------------------------------------------------------------

    @PluginMethod
    fun compress(call: PluginCall) {
        val uri = call.getString("uri")?.let(Uri::parse)
            ?: return call.reject("ERR_ARGS", "не сказано, что сжимать")
        val targetHeight = call.getInt("height") ?: 480
        val bitrate = call.getInt("bitrate") ?: 2_000_000

        val probe = try {
            MediaProbe.of(context, uri)
        } catch (e: Exception) {
            return call.reject("ERR_PROBE", e.message ?: "не удалось прочитать ролик")
        }

        // Уже маленький ролик второй раз не жмём: перекодирование только испортит картинку,
        // а веса не снимет. Так приходят ролики, уже пережатые телеграмом или присланные
        // с другого телефона.
        val currentBitrate = if (probe.durationMs > 0) probe.sizeBytes * 8000 / probe.durationMs else Long.MAX_VALUE
        if (probe.displayHeight in 1..targetHeight && currentBitrate <= bitrate * 13 / 10) {
            call.resolve(
                JSObject()
                    .put("uri", uri.toString())
                    .put("compressed", false)
                    .put("reason", "ролик и так лёгкий")
                    .put("size", probe.sizeBytes)
                    .put("durationMs", probe.durationMs)
                    .put("originalSize", probe.sizeBytes)
            )
            return
        }

        // Вверх не растягиваем. Ролик, снятый в 360p, от «приведения к 480p» станет только
        // тяжелее: пикселей прибавится, а деталей в них не появится.
        val height = if (probe.displayHeight > 0) minOf(targetHeight, probe.displayHeight) else targetHeight

        val output = File(outgoingDir(), "set-${System.currentTimeMillis()}.mp4")
        call.setKeepAlive(true)
        compressing = call

        transcoder.start(
            source = uri,
            targetHeight = height,
            bitrate = bitrate,
            output = output,
            onProgress = { percent ->
                notifyListeners("compressProgress", JSObject().put("percent", percent))
            },
            onDone = { done ->
                if (compressing !== call) return@start
                compressing = null
                val result = try {
                    MediaProbe.of(context, Uri.fromFile(done.file))
                } catch (e: Exception) {
                    null
                }
                call.setKeepAlive(false)
                call.resolve(
                    JSObject()
                        .put("uri", Uri.fromFile(done.file).toString())
                        .put("compressed", true)
                        .put("size", done.file.length())
                        .put("originalSize", probe.sizeBytes)
                        .put("width", result?.width ?: 0)
                        .put("height", result?.height ?: 0)
                        .put("durationMs", result?.durationMs ?: probe.durationMs)
                        .put("hasAudio", result?.hasAudio ?: false)
                        .put("elapsedMs", done.elapsedMs)
                )
            },
            onError = { code, message ->
                if (compressing !== call) return@start
                compressing = null
                call.setKeepAlive(false)
                output.delete()
                call.reject(message, code)
            },
        )
    }

    /**
     * Прервать сжатие.
     *
     * Человек выбрал другой ролик или решил отправить как есть. Ждущему вызову отвечаем
     * отменой — молча оборвать его нельзя: форма на той стороне разблокируется только
     * ответом, каким бы он ни был.
     */
    @PluginMethod
    fun cancelCompress(call: PluginCall) {
        transcoder.cancel()
        compressing?.let { pending ->
            compressing = null
            pending.setKeepAlive(false)
            pending.resolve(JSObject().put("cancelled", true).put("compressed", false))
        }
        call.resolve()
    }

    // -----------------------------------------------------------------------
    // Отправка
    // -----------------------------------------------------------------------

    /**
     * Ставит отправку в очередь и сразу отвечает её номером.
     *
     * Ответ приходит до того, как ушёл хоть байт, — и это не небрежность: работа переживёт и
     * этот экран, и само приложение, так что ждать её в вызове нечего. Ход и исход прилетают
     * событиями `uploadProgress` и `uploadDone`.
     */
    @PluginMethod
    fun upload(call: PluginCall) {
        val uri = call.getString("uri") ?: return call.reject("ERR_ARGS", "нечего отправлять")
        val url = call.getString("url") ?: return call.reject("ERR_ARGS", "некуда отправлять")
        val token = call.getString("token").orEmpty()
        val fields = call.getObject("fields") ?: JSObject()
        val size = try {
            MediaProbe.of(context, Uri.parse(uri)).sizeBytes
        } catch (e: Exception) {
            0L
        }

        val data: Data = workDataOf(
            UploadWorker.KEY_URI to uri,
            UploadWorker.KEY_URL to url,
            UploadWorker.KEY_TOKEN to token,
            UploadWorker.KEY_FIELDS to fields.toString(),
            UploadWorker.KEY_FILENAME to (call.getString("filename") ?: "set.mp4"),
            UploadWorker.KEY_SIZE to size,
        )

        val request = OneTimeWorkRequestBuilder<UploadWorker>()
            .setInputData(data)
            .build()

        WorkManager.getInstance(context).enqueue(request)
        watch(request.id)
        call.resolve(JSObject().put("id", request.id.toString()).put("size", size))
    }

    /**
     * Следит за работой и пересказывает её вебу.
     *
     * Наблюдать LiveData можно только с главного потока, а методы плагина зовутся с фонового —
     * отсюда переход через runOnUiThread.
     */
    private fun watch(id: UUID) {
        val manager = WorkManager.getInstance(context)
        activity.runOnUiThread {
            val live = manager.getWorkInfoByIdLiveData(id)
            val observer = object : Observer<WorkInfo?> {
                override fun onChanged(value: WorkInfo?) {
                    val info = value ?: return
                    when (info.state) {
                        WorkInfo.State.RUNNING -> {
                            val percent = info.progress.getInt(UploadWorker.KEY_PERCENT, -1)
                            if (percent >= 0) {
                                notifyListeners(
                                    "uploadProgress",
                                    JSObject()
                                        .put("id", id.toString())
                                        .put("percent", percent)
                                        .put("sent", info.progress.getLong(UploadWorker.KEY_SENT, 0))
                                        .put("total", info.progress.getLong(UploadWorker.KEY_TOTAL, 0))
                                )
                            }
                        }
                        WorkInfo.State.SUCCEEDED, WorkInfo.State.FAILED, WorkInfo.State.CANCELLED -> {
                            notifyListeners(
                                "uploadDone",
                                JSObject()
                                    .put("id", id.toString())
                                    .put("ok", info.state == WorkInfo.State.SUCCEEDED)
                                    .put("status", info.outputData.getInt(UploadWorker.KEY_STATUS, 0))
                                    .put("body", info.outputData.getString(UploadWorker.KEY_BODY) ?: "")
                                    .put("error", info.outputData.getString(UploadWorker.KEY_ERROR) ?: "")
                            )
                            live.removeObserver(this)
                            watched.remove(id)
                        }
                        else -> Unit
                    }
                }
            }
            watched[id] = observer
            live.observeForever(observer)
        }
    }

    // -----------------------------------------------------------------------
    // Уборка
    // -----------------------------------------------------------------------

    /**
     * Удаляет сжатую копию после успешной отправки.
     *
     * Копии лежат в кеше, и когда-нибудь система вычистит их сама — но «когда-нибудь» на
     * телефоне с забитой памятью наступает позже, чем кончается место.
     */
    @PluginMethod
    fun discard(call: PluginCall) {
        val uri = call.getString("uri")?.let(Uri::parse)
        if (uri?.scheme == "file") uri.path?.let { path ->
            val file = File(path)
            if (file.parentFile == outgoingDir()) file.delete()
        }
        call.resolve()
    }

    private fun outgoingDir(): File =
        File(context.cacheDir, "outgoing").apply { mkdirs() }
}
