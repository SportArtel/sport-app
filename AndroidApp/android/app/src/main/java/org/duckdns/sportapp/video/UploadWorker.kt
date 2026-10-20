package org.duckdns.sportapp.video

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Отправка подхода, переживающая сворачивание приложения.
 *
 * Та самая вещь, ради которой это всё и делается. В браузере отправку убивало вместе со
 * вкладкой: человек сворачивал телефон, Android экономил память, и подход пропадал на 99 %.
 * Здесь работа живёт в системном сервисе с уведомлением — её видно в шторке, и гасится она
 * последней, уже вместе с самим приложением.
 *
 * Обновлять токен работа не умеет и не должна: refresh-токен лежит в httpOnly-cookie внутри
 * WebView, и трогать его отсюда значило бы завести вторую правду об авторизации. Протух
 * токен — отдаём наверх 401, веб обновляет его и зовёт отправку заново. Файл при этом никуда
 * не делся, так что повтор стоит одного запроса, а не второго кодирования.
 */
class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val uri = inputData.getString(KEY_URI)?.let(Uri::parse)
            ?: return Result.failure(workDataOf(KEY_ERROR to "нет файла"))
        val url = inputData.getString(KEY_URL) ?: return Result.failure()
        val token = inputData.getString(KEY_TOKEN).orEmpty()
        val fields = JSONObject(inputData.getString(KEY_FIELDS) ?: "{}")
        val size = inputData.getLong(KEY_SIZE, 0L)

        // Уведомление в шторке — цена за право работать в фоне. Если система его не дала
        // (на Android 13+ человек мог запретить уведомления), отправка всё равно идёт —
        // просто без защиты от закрытия приложения.
        runCatching { setForeground(notification(0)) }

        val body = MultipartBody.Builder().setType(MultipartBody.FORM).apply {
            fields.keys().forEach { key -> addFormDataPart(key, fields.getString(key)) }
            addFormDataPart(
                "video",
                inputData.getString(KEY_FILENAME) ?: "set.mp4",
                UriRequestBody(applicationContext, uri, "video/mp4", size, ::report),
            )
        }.build()

        val request = Request.Builder()
            .url(url)
            .addHeader("Authorization", "Bearer $token")
            .post(body)
            .build()

        return try {
            client.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (response.isSuccessful) {
                    Result.success(workDataOf(KEY_STATUS to response.code, KEY_BODY to text.take(BODY_LIMIT)))
                } else {
                    // Неуспех сервера — не повод повторять самим: 400 не станет 200 от второй
                    // попытки, а 401 должен дойти до веба, чтобы тот обновил токен.
                    Result.failure(workDataOf(KEY_STATUS to response.code, KEY_BODY to text.take(BODY_LIMIT)))
                }
            }
        } catch (e: Exception) {
            Result.failure(
                workDataOf(KEY_STATUS to 0, KEY_ERROR to (e.message ?: "связь прервалась"))
            )
        }
    }

    /** Сколько байт ушло. Реже, чем считаются: сотня отметок на ролик, не тысяча. */
    private var lastPercent = -1

    private fun report(sent: Long, total: Long) {
        val percent = if (total > 0) ((sent * 100) / total).toInt() else 0
        if (percent == lastPercent) return
        lastPercent = percent
        setProgressAsync(workDataOf(KEY_SENT to sent, KEY_TOTAL to total, KEY_PERCENT to percent))
        runCatching { setForegroundAsync(notification(percent)) }
    }

    private fun notification(percent: Int): ForegroundInfo {
        val manager = applicationContext.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "Отправка видео", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val note = NotificationCompat.Builder(applicationContext, CHANNEL)
            .setContentTitle("Отправляем подход")
            .setContentText(if (percent > 0) "$percent %" else "Подготовка")
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setProgress(100, percent, percent <= 0)
            .setOngoing(true)
            .build()

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, note)
        }
    }

    companion object {
        const val KEY_URI = "uri"
        const val KEY_URL = "url"
        const val KEY_TOKEN = "token"
        const val KEY_FIELDS = "fields"
        const val KEY_FILENAME = "filename"
        const val KEY_SIZE = "size"
        const val KEY_SENT = "sent"
        const val KEY_TOTAL = "total"
        const val KEY_PERCENT = "percent"
        const val KEY_STATUS = "status"
        const val KEY_BODY = "body"
        const val KEY_ERROR = "error"

        private const val CHANNEL = "uploads"
        private const val NOTIFICATION_ID = 42
        /** Ответ сервера кладём в результат работы, а тот ограничен килобайтами. */
        private const val BODY_LIMIT = 4096

        /**
         * Таймауты под наш сервер, а не под обычный запрос.
         *
         * Чтение — шесть минут, потому что после последнего байта сервер ещё перекодирует
         * ролик, не отвечая (ffmpeg там с потолком в 240 секунд и очередью на один ролик).
         * Запись не ограничена вовсе: отправка по мобильной сети длится сколько длится, и
         * обрывать её по таймеру значит терять подход на ровном месте.
         */
        private val client = OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(0, TimeUnit.SECONDS)
            .readTimeout(6, TimeUnit.MINUTES)
            .build()
    }
}
