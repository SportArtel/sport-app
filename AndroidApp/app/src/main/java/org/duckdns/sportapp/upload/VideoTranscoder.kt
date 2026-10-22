package org.duckdns.sportapp.upload

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Перекодирование ролика кодировщиком телефона — ради этого приложение и затевалось.
 *
 * В браузере тот же ролик жался либо через WebCodecs, либо проигрыванием на канву в реальном
 * времени: минута съёмки — минута ожидания, и всё это время вкладку мог убить Android. Здесь
 * работает аппаратный кодировщик, а происходит это внутри фоновой работы, которую система не
 * гасит за то, что человек свернул приложение.
 *
 * Transformer требует поток с Looper: запуск и опрос хода идут с главного потока.
 *
 * Transformer у Media3 помечен нестабильным API — его интерфейс меняется между версиями, и при
 * обновлении Media3 этот файл проверяется первым.
 */
@OptIn(UnstableApi::class)
class VideoTranscoder(private val context: Context) {

    class Done(val elapsedMs: Long, val encoder: String?, val width: Int, val height: Int)

    class Failed(val code: String, message: String) : Exception(message)

    private val main = Handler(Looper.getMainLooper())

    /**
     * @param targetHeight высота готового ролика; ширина считается по пропорции исходника
     * @param bitrate битрейт картинки, бит/с — тот же расчёт, что и на сайте
     */
    suspend fun transcode(
        source: Uri,
        targetHeight: Int,
        bitrate: Int,
        output: File,
        onProgress: (Int) -> Unit,
    ): Done = suspendCancellableCoroutine { continuation ->
        val startedAt = System.currentTimeMillis()
        var transformer: Transformer? = null
        var polling: Runnable? = null

        fun stopPolling() {
            polling?.let(main::removeCallbacks)
            polling = null
        }

        main.post {
            if (!continuation.isActive) return@post
            val encoders = DefaultEncoderFactory.Builder(context)
                .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(bitrate).build())
                // Кодировщики врут о том, что умеют: запрошенный битрейт или размер кадра часть
                // чипов не берёт вовсе. Пусть лучше параметры съедут, чем человек останется без
                // возможности отправить подход.
                .setEnableFallback(true)
                .build()

            val built = Transformer.Builder(context)
                .setVideoMimeType(MimeTypes.VIDEO_H264)
                .setAudioMimeType(MimeTypes.AUDIO_AAC)
                .setEncoderFactory(encoders)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        stopPolling()
                        onProgress(100)
                        if (continuation.isActive) {
                            continuation.resume(
                                Done(
                                    elapsedMs = System.currentTimeMillis() - startedAt,
                                    encoder = exportResult.videoEncoderName,
                                    width = exportResult.width,
                                    height = exportResult.height,
                                ),
                            )
                        }
                    }

                    override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                        stopPolling()
                        // Код ошибки Media3 — единственное, по чему потом отличить «формат не
                        // поддержан» от «кодировщик занят другим приложением»: текст у вендоров свой.
                        if (continuation.isActive) {
                            continuation.resumeWithException(
                                Failed("ERR_TRANSCODE_${exportException.errorCode}", exportException.message ?: "перекодирование не удалось"),
                            )
                        }
                    }
                })
                .build()
            transformer = built

            val item = EditedMediaItem.Builder(MediaItem.fromUri(source))
                .setEffects(Effects(emptyList(), listOf(Presentation.createForHeight(targetHeight))))
                .build()
            // HDR, в котором снимают флагманы, переводим в обычный цвет здесь же. Иначе Transformer
            // его сохраняет и ради этого сам меняет h264 на hevc, сервер перекодирует ролик заново,
            // а Telegram показывает такой ролик блёклым (подходы 275 и 276 с Galaxy S25 Ultra).
            //
            // Устаревший конструктор — тот же, что внутри start(EditedMediaItem): дорожки берутся
            // из самого ролика. withAudioAndVideoFrom объявляет звук заранее, а ролик бывает немым.
            @Suppress("DEPRECATION")
            val composition = Composition.Builder(EditedMediaItemSequence.Builder(item).build())
                .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
                .build()

            try {
                built.start(composition, output.absolutePath)
            } catch (e: Exception) {
                if (continuation.isActive) continuation.resumeWithException(Failed("ERR_TRANSCODE_START", e.message ?: "не удалось начать обработку"))
                return@post
            }

            val holder = ProgressHolder()
            val tick = object : Runnable {
                override fun run() {
                    if (built.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) onProgress(holder.progress)
                    main.postDelayed(this, POLL_MS)
                }
            }
            polling = tick
            main.postDelayed(tick, POLL_MS)
        }

        // Человек убрал подход из очереди: кодировщик на телефоне один, и следующий ролик
        // встал бы за этим, уже никому не нужным.
        continuation.invokeOnCancellation {
            main.post {
                stopPolling()
                transformer?.cancel()
            }
        }
    }

    private companion object {
        /** Чаще спрашивать о ходе незачем: полоска обновляется глазом. */
        const val POLL_MS = 300L
    }
}
