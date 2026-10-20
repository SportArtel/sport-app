package org.duckdns.sportapp.upload

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.duckdns.sportapp.MainActivity
import org.duckdns.sportapp.R

/**
 * Уведомления об отправке.
 *
 * Ход — тихое уведомление в шторке: это цена за право работать в фоне, и заодно человек видит,
 * что подход едет, не открывая приложение. Итог — обычное: свернувший приложение должен узнать,
 * дошёл подход или нет.
 */
class UploadNotifications(private val context: Context) {

    init {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(PROGRESS, "Отправка подходов", NotificationManager.IMPORTANCE_LOW))
            manager.createNotificationChannel(NotificationChannel(RESULTS, "Итог отправки", NotificationManager.IMPORTANCE_DEFAULT))
        }
    }

    fun progress(set: PendingSet, phase: UploadPhase, percent: Int?, detail: String? = null): Notification {
        val text = when (phase) {
            UploadPhase.Compressing -> "Сжимаем видео${percent?.let { " · $it%" } ?: ""}"
            UploadPhase.Uploading -> "Отправляем${percent?.let { " · $it%" } ?: ""}${detail?.let { " · $it" } ?: ""}"
            UploadPhase.Processing -> if (set.isPhoto) "Сервер готовит фото" else "Сервер готовит видео"
            else -> "Ждёт очереди"
        }
        return NotificationCompat.Builder(context, PROGRESS)
            .setSmallIcon(R.drawable.ic_stat_upload)
            .setContentTitle("${set.exerciseName} · ${set.result}")
            .setContentText(text)
            .setProgress(100, percent ?: 0, percent == null || phase == UploadPhase.Processing)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openApp())
            .build()
    }

    fun done(set: PendingSet, toTelegram: Boolean) = post(
        set,
        NotificationCompat.Builder(context, RESULTS)
            .setSmallIcon(R.drawable.ic_stat_done)
            .setContentTitle("Подход записан")
            .setContentText(
                "${set.exerciseName} · ${set.result}" +
                    if (toTelegram) " — уже в дневнике, скоро будет в телеграм-канале" else " — уже в дневнике",
            )
            .setAutoCancel(true)
            .setContentIntent(openApp())
            .build(),
    )

    fun failed(set: PendingSet, message: String) = post(
        set,
        NotificationCompat.Builder(context, RESULTS)
            .setSmallIcon(R.drawable.ic_stat_warning)
            .setContentTitle("Подход не отправлен: ${set.exerciseName} · ${set.result}")
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$message\n\nОткройте приложение — подход ждёт в дневнике, там же «Повторить»."))
            .setAutoCancel(true)
            .setContentIntent(openApp())
            .build(),
    )

    @SuppressLint("MissingPermission") // проверено через areNotificationsEnabled
    private fun post(set: PendingSet, notification: Notification) {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        runCatching { manager.notify(resultId(set), notification) }
    }

    private fun openApp(): PendingIntent = PendingIntent.getActivity(
        context, 0,
        Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    companion object {
        private const val PROGRESS = "uploads"
        private const val RESULTS = "upload_results"

        /** У каждого подхода своё уведомление: две отправки подряд не должны затирать друг друга. */
        fun progressId(set: PendingSet) = set.id.hashCode()
        fun resultId(set: PendingSet) = set.id.hashCode() + 1
    }
}
