package org.duckdns.sportapp.video

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File

/**
 * Перекодирование ролика кодировщиком телефона.
 *
 * Ради этого приложение и затевалось. В браузере тот же ролик жался либо через WebCodecs, либо
 * проигрыванием на канву в реальном времени — минута съёмки означала минуту ожидания, и всё это
 * время вкладку мог убить Android. Здесь работает аппаратный кодировщик: минута 1080p
 * укладывается в считанные секунды, а происходит это в сервисе, который система не гасит
 * за то, что человек свернул приложение.
 *
 * Transformer требует поток с Looper — и запуск, и опрос хода идут с главного потока. Метод
 * [start] сам об этом заботится: звать его можно откуда угодно.
 */
class VideoTranscoder(private val context: Context) {

    /** Как часто спрашиваем о ходе работы. Чаще незачем: полоска на экране обновляется глазом. */
    private val pollMs = 300L

    private val main = Handler(Looper.getMainLooper())
    private var transformer: Transformer? = null
    private var polling: Runnable? = null

    data class Result(val file: File, val elapsedMs: Long)

    /**
     * @param targetHeight высота готового ролика; ширина считается по пропорции исходника
     * @param bitrate      битрейт картинки, бит/с — тот же расчёт, что и в вебе
     */
    fun start(
        source: Uri,
        targetHeight: Int,
        bitrate: Int,
        output: File,
        onProgress: (Int) -> Unit,
        onDone: (Result) -> Unit,
        onError: (String, String) -> Unit,
    ) {
        val startedAt = System.currentTimeMillis()

        main.post {
            val encoderFactory = DefaultEncoderFactory.Builder(context)
                .setRequestedVideoEncoderSettings(
                    VideoEncoderSettings.Builder().setBitrate(bitrate).build()
                )
                // Кодировщики врут о том, что умеют. Запрошенный битрейт или размер кадра
                // часть чипов не берёт вовсе — и без этого флага обработка кончается ошибкой
                // вместо ролика. Пусть лучше параметры съедут, чем человек останется без
                // возможности отправить подход.
                .setEnableFallback(true)
                .build()

            val built = Transformer.Builder(context)
                .setVideoMimeType(MimeTypes.VIDEO_H264)
                .setAudioMimeType(MimeTypes.AUDIO_AAC)
                .setEncoderFactory(encoderFactory)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        stopPolling()
                        transformer = null
                        onProgress(100)
                        onDone(Result(output, System.currentTimeMillis() - startedAt))
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException,
                    ) {
                        stopPolling()
                        transformer = null
                        // Код ошибки Media3 — единственное, по чему потом отличить «формат не
                        // поддержан» от «кодировщик занят другим приложением». В логе это
                        // важнее текста исключения: текст у вендоров свой у каждого.
                        onError(
                            "ERR_TRANSCODE_${exportException.errorCode}",
                            exportException.message ?: "перекодирование не удалось",
                        )
                    }
                })
                .build()

            transformer = built

            val item = EditedMediaItem.Builder(MediaItem.fromUri(source))
                .setEffects(
                    Effects(
                        /* audioProcessors= */ emptyList(),
                        /* videoEffects= */ listOf(Presentation.createForHeight(targetHeight)),
                    )
                )
                .build()

            try {
                built.start(item, output.absolutePath)
            } catch (e: Throwable) {
                transformer = null
                onError("ERR_TRANSCODE_START", e.message ?: "не удалось начать обработку")
                return@post
            }

            pollProgress(built, onProgress)
        }
    }

    private fun pollProgress(t: Transformer, onProgress: (Int) -> Unit) {
        val holder = ProgressHolder()
        val tick = object : Runnable {
            override fun run() {
                if (transformer !== t) return
                if (t.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
                    onProgress(holder.progress)
                }
                main.postDelayed(this, pollMs)
            }
        }
        polling = tick
        main.postDelayed(tick, pollMs)
    }

    private fun stopPolling() {
        polling?.let { main.removeCallbacks(it) }
        polling = null
    }

    /**
     * Человек выбрал другой ролик или ушёл с экрана.
     *
     * Без отмены кодировщик продолжает жечь батарею ради файла, который уже никому не нужен,
     * а следующий запуск встаёт в очередь за ним же: аппаратный кодировщик на телефоне один.
     */
    fun cancel() {
        main.post {
            stopPolling()
            transformer?.cancel()
            transformer = null
        }
    }
}
