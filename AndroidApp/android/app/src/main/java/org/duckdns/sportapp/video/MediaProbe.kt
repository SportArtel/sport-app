package org.duckdns.sportapp.video

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns

/**
 * Что известно о ролике до обработки.
 *
 * Читается из контейнера, а не проигрыванием: длительность и размер кадра нужны до того, как
 * что-то начнётся, — по ним выбирается качество, а человеку показывается, сколько ждать.
 */
data class Probe(
    val sizeBytes: Long,
    val durationMs: Long,
    val width: Int,
    val height: Int,
    /** Поворот, записанный в контейнере: телефон снимает «боком» и помечает это флагом. */
    val rotationDegrees: Int,
    val hasAudio: Boolean,
) {
    /**
     * Высота кадра так, как её увидит зритель.
     *
     * У снятого вертикально ролика в контейнере лежит 1920×1080 с пометкой «повернуть на 90°».
     * Сравнивать с целевой высотой надо именно повёрнутое: иначе вертикальное видео 1080p
     * считается за 1920p и жмётся вдвое сильнее, чем просили.
     */
    val displayHeight: Int get() = if (rotationDegrees == 90 || rotationDegrees == 270) width else height
}

object MediaProbe {

    fun of(context: Context, uri: Uri): Probe {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            fun meta(key: Int): Long =
                retriever.extractMetadata(key)?.toLongOrNull() ?: 0L

            return Probe(
                sizeBytes = sizeOf(context, uri),
                durationMs = meta(MediaMetadataRetriever.METADATA_KEY_DURATION),
                width = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt(),
                height = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt(),
                rotationDegrees = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt(),
                hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
            )
        } finally {
            // release() бросает на части прошивок, если setDataSource не удался. Падать здесь
            // нельзя: наружу должна уйти причина, по которой не прочитался файл, а не ошибка
            // закрытия читателя.
            runCatching { retriever.release() }
        }
    }

    /**
     * Размер файла за content-URI.
     *
     * У выбранного через системный выбиратель ролика нет пути в файловой системе — только
     * ссылка у поставщика содержимого, и вес приходится спрашивать у него.
     */
    private fun sizeOf(context: Context, uri: Uri): Long {
        if (uri.scheme == "file") return uri.path?.let { java.io.File(it).length() } ?: 0L
        context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
            ?.use { cursor ->
                val column = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (column >= 0 && cursor.moveToFirst() && !cursor.isNull(column)) {
                    return cursor.getLong(column)
                }
            }
        // Поставщик не обязан отвечать про размер. Не знаем — пусть будет ноль: на решения он
        // не влияет, а врать числом хуже, чем не показать его вовсе.
        return 0L
    }
}
