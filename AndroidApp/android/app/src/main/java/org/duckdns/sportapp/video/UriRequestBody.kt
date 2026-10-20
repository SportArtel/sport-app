package org.duckdns.sportapp.video

import android.content.Context
import android.net.Uri
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okio.BufferedSink
import okio.source

/**
 * Тело запроса, которое читается прямо из файла и по дороге считает отданные байты.
 *
 * Ролик не загружается в память целиком ни на секунду — ровно то, чего не умел браузер:
 * там файл сначала оказывался объектом в памяти вкладки, и на этом телефоны и падали.
 */
class UriRequestBody(
    private val context: Context,
    private val uri: Uri,
    private val contentType: String,
    private val sizeBytes: Long,
    private val onProgress: (sent: Long, total: Long) -> Unit,
) : RequestBody() {

    override fun contentType(): MediaType = contentType.toMediaType()

    override fun contentLength(): Long = sizeBytes

    override fun writeTo(sink: BufferedSink) {
        val stream = context.contentResolver.openInputStream(uri)
            ?: throw java.io.IOException("не удалось открыть $uri")

        stream.use { input ->
            val source = input.source()
            val buffer = okio.Buffer()
            var sent = 0L
            while (true) {
                val read = source.read(buffer, CHUNK)
                if (read == -1L) break
                sink.write(buffer, read)
                sent += read
                onProgress(sent, sizeBytes)
            }
        }
    }

    private companion object {
        /**
         * Кусок, которым читаем.
         *
         * 64 КБ — это и шаг индикатора: на ролике в 6 МБ выходит около сотни отметок, чего
         * хватает на плавную полоску и не хватает, чтобы завалить систему сообщениями.
         */
        const val CHUNK = 64L * 1024L
    }
}
