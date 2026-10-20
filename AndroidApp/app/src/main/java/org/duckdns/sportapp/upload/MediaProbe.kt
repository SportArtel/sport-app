package org.duckdns.sportapp.upload

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File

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
    val hasVideo: Boolean,
) {
    /**
     * Высота кадра так, как её увидит зритель. У снятого вертикально ролика в контейнере лежит
     * 1920×1080 с пометкой «повернуть на 90°», и сравнивать с целевой высотой надо повёрнутое:
     * иначе вертикальное 1080p считалось бы за 1920p и жалось вдвое сильнее, чем просили.
     */
    val displayHeight: Int get() = if (rotationDegrees == 90 || rotationDegrees == 270) width else height
    val displayWidth: Int get() = if (rotationDegrees == 90 || rotationDegrees == 270) height else width
    val durationSec: Double get() = durationMs / 1000.0
}

object MediaProbe {

    fun of(context: Context, uri: Uri): Probe {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            fun meta(key: Int): Long = retriever.extractMetadata(key)?.toLongOrNull() ?: 0L
            return Probe(
                sizeBytes = sizeOf(context, uri),
                durationMs = meta(MediaMetadataRetriever.METADATA_KEY_DURATION),
                width = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt(),
                height = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt(),
                rotationDegrees = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt(),
                hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
                hasVideo = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes",
            )
        } finally {
            // release() бросает на части прошивок, если setDataSource не удался: наружу должна уйти
            // причина, по которой файл не прочитался, а не ошибка закрытия читателя.
            runCatching { retriever.release() }
        }
    }

    /** Кадр для миниатюры в форме — видно, тот ли ролик выбран. */
    fun frame(context: Context, uri: Uri, maxSide: Int = 480): Bitmap? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            val frame = retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return null
            val scale = maxSide.toFloat() / maxOf(frame.width, frame.height)
            if (scale >= 1f) frame else Bitmap.createScaledBitmap(frame, (frame.width * scale).toInt(), (frame.height * scale).toInt(), true)
        } catch (_: Exception) {
            null
        } finally {
            runCatching { retriever.release() }
        }
    }

    /**
     * Размер за content-URI. У выбранного в галерее ролика нет пути в файловой системе — только
     * ссылка у поставщика содержимого, и вес приходится спрашивать у него.
     */
    fun sizeOf(context: Context, uri: Uri): Long {
        if (uri.scheme == "file") return uri.path?.let { File(it).length() } ?: 0L
        context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            val column = cursor.getColumnIndex(OpenableColumns.SIZE)
            if (column >= 0 && cursor.moveToFirst() && !cursor.isNull(column)) return cursor.getLong(column)
        }
        // Поставщик не обязан отвечать про размер. Не знаем — пусть будет ноль: врать числом хуже.
        return 0L
    }

    fun displayName(context: Context, uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (column >= 0 && cursor.moveToFirst()) cursor.getString(column) else null
        }
    }.getOrNull()
}
