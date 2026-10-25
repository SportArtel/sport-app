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
 * что подход едет, не открывая приложение. Неудача — обычное: подход ждёт в приложении, и без
 * человека он не уедет. Об удаче уведомления нет: ход исчез без ошибки — значит, дошло, а сам
 * подход виден в дневнике и в группе. Уведомление о каждом дошедшем подходе только копило
 * счётчик на значке приложения (так было до версии 1.3; при обновлении Android убирает
 * уведомления приложения сам, так что старые уйдут с установкой новой версии).
 */
class UploadNotifications(private val context: Context) {

    init {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(PROGRESS, "Отправка подходов", NotificationManager.IMPORTANCE_LOW))
            // Канал прежний, «Итог отправки», — переименован: удач в нём больше нет.
            manager.createNotificationChannel(NotificationChannel(RESULTS, "Ошибки отправки", NotificationManager.IMPORTANCE_DEFAULT))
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

    /** Неудачу увидели в приложении или подход убрали — в шторке она больше не нужна. */
    fun dismiss(set: PendingSet) = NotificationManagerCompat.from(context).cancel(resultId(set))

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
