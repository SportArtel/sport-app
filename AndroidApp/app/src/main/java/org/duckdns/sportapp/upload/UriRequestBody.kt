package org.duckdns.sportapp.upload

import android.content.Context
import android.net.Uri
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okio.Buffer
import okio.BufferedSink
import okio.source
import java.io.IOException

/**
 * Тело запроса, которое читается прямо из файла и по дороге считает отданные байты.
 *
 * Ролик не загружается в память целиком ни на секунду — ровно то, чего не умел браузер: там файл
 * сначала оказывался объектом в памяти вкладки, и на этом телефоны и падали.
 */
class UriRequestBody(
    private val context: Context,
    private val uri: Uri,
    private val contentType: String,
    private val sizeBytes: Long,
    /** Тело начато — в первый раз или заново, после обрыва соединения. */
    private val onStart: () -> Unit,
    private val onBytes: (Long) -> Unit,
) : RequestBody() {

    override fun contentType(): MediaType = contentType.toMediaType()

    override fun contentLength(): Long = if (sizeBytes > 0) sizeBytes else -1

    override fun writeTo(sink: BufferedSink) {
        val stream = context.contentResolver.openInputStream(uri) ?: throw IOException("не удалось открыть $uri")
        onStart()
        stream.source().use { source ->
            val buffer = Buffer()
            while (true) {
                val read = source.read(buffer, CHUNK)
                if (read == -1L) break
                sink.write(buffer, read)
                onBytes(read)
            }
        }
    }

    private companion object {
        /** 64 КБ — и кусок чтения, и шаг индикатора: плавно и без лавины сообщений. */
        const val CHUNK = 64L * 1024L
    }
}

/**
 * Всё тело запроса — одноразовое, хотя прочитать файл второй раз ничего не стоит.
 *
 * Иначе OkHttp при обрыве соединения сам, молча, отправляет запрос заново, — а сервер к этому
 * моменту мог уже записать подход, и выходил второй такой же с тем же видео. Так и было на
 * проверке: ответ потерялся, OkHttp повторил, в дневнике два подхода. Решать, повторять ли,
 * должен тот, кто умеет сначала заглянуть в дневник, — [UploadWorker].
 *
 * Пометка нужна именно на всём теле: OkHttp смотрит на него, а не на части multipart.
 */
class OneShotBody(private val delegate: RequestBody) : RequestBody() {
    override fun contentType(): MediaType? = delegate.contentType()
    override fun contentLength(): Long = delegate.contentLength()
    override fun writeTo(sink: BufferedSink) = delegate.writeTo(sink)
    override fun isOneShot(): Boolean = true
}
