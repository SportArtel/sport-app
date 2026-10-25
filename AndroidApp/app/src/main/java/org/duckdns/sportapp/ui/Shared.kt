package org.duckdns.sportapp.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.GhostButton
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.ProgressLine
import org.duckdns.sportapp.ui.components.SecondaryButton
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette
import org.duckdns.sportapp.upload.UploadItem
import org.duckdns.sportapp.upload.UploadPhase
import org.duckdns.sportapp.upload.formatSize

/**
 * Подход по дороге на сервер.
 *
 * Шаги пронумерованы, как на сайте: сжатие, отправка, обработка. Третий шаг человек не видит
 * иначе как замершую полоску — поэтому он назван словами, а процентов у него нет: сервер о ходе
 * обработки не сообщает, и рисовать движение, которого мы не знаем, значит врать.
 */
@Composable
fun UploadCard(item: UploadItem, onRetry: () -> Unit, onDiscard: () -> Unit, showExercise: Boolean = false) {
    val container = LocalContainer.current
    val set = item.set
    val title = (if (showExercise) "${set.exerciseName} · " else "") + set.result
    val photos = set.isPhoto
    AppCard(padding = androidx.compose.foundation.layout.PaddingValues(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = Palette.Neutral900, modifier = Modifier.weight(1f))
            Hint(Format.day(set.performedOn))
        }
        Spacer(Modifier.height(8.dp))
        when (item.phase) {
            UploadPhase.Waiting -> Step(
                item.message ?: "Ждёт своей очереди — сначала уйдёт предыдущий подход",
                null, null, "Отправится сам, как только дойдёт очередь и будет связь. Приложение можно свернуть.", Tone.Neutral,
            )
            UploadPhase.Compressing -> Step(
                "Шаг 1 из 3: сжимаем видео на телефоне", item.percent, item.percent?.let { "$it%" },
                "Обычно это секунды. Приложение можно свернуть — дальше всё пойдёт само.", Tone.Success,
            )
            UploadPhase.Uploading -> Step(
                if (photos) "Отправляем фото на сервер" else "Шаг 2 из 3: отправляем видео на сервер",
                item.percent, item.percent?.let { "$it%" },
                if (item.totalBytes > 0) "${formatSize(item.sentBytes)} из ${formatSize(item.totalBytes)}. Можно свернуть приложение и погасить экран."
                else "Можно свернуть приложение и погасить экран.",
                Tone.Info,
            )
            UploadPhase.Processing -> Step(
                if (photos) "Сервер готовит фото" else "Шаг 3 из 3: сервер готовит видео",
                null, null,
                if (photos) "Фото дошли. Сервер уменьшает их и убирает служебные данные снимка." else
                    "Видео дошло целиком. Сервер переводит его в единый формат и проверяет, что картинка на месте.",
                Tone.Info,
            )
            UploadPhase.Retrying -> {
                Notice(Tone.Warning, item.message ?: "Связь прервалась — отправка повторится сама.")
                Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                    GhostButton("Убрать", onDiscard, color = Palette.Neutral500)
                    GhostButton("Повторить сейчас", onRetry, color = Palette.Primary700)
                }
            }
            UploadPhase.Failed -> {
                SeenEffect(set.id) { container.uploads.seen(set) }
                Notice(Tone.Danger, "Подход не отправлен", body = item.message)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    SecondaryButton("Повторить", onRetry, icon = AppIcons.ArrowPath, height = 40.dp)
                    GhostButton("Убрать", onDiscard, color = Palette.Red700)
                }
            }
        }
    }
}

/**
 * Карточку увидели: её экран открыт и простоял так [SEEN_MS]. Под свёрнутым приложением экран
 * тоже рисуется, но его никто не видит, а при запуске список упражнений мелькает перед дневником.
 */
@Composable
private fun SeenEffect(key: Any, onSeen: () -> Unit) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(key) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            delay(SEEN_MS)
            onSeen()
        }
    }
}

private const val SEEN_MS = 2_000L

@Composable
private fun Step(title: String, percent: Int?, right: String?, body: String, tone: Tone) {
    val (bar, track, text) = when (tone) {
        Tone.Success -> Triple(Palette.Emerald600, Palette.Emerald200, Palette.Emerald900)
        Tone.Info -> Triple(Palette.Primary600, Palette.Primary200, Palette.Primary900)
        else -> Triple(Palette.Neutral400, Palette.Neutral200, Palette.Neutral700)
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row {
            Text(title, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = text, modifier = Modifier.weight(1f))
            if (right != null) Text(right, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = text)
        }
        ProgressLine(percent, bar, track)
        Hint(body)
    }
}

/**
 * Вышла новая версия. APK ставится не из магазина, и сам себя он не обновит — поэтому
 * приложение говорит об этом само, а слишком старое просит обновиться до отправки подходов.
 */
@Composable
fun ReleaseBanner(modifier: Modifier = Modifier) {
    val container = LocalContainer.current
    val context = LocalContext.current
    val state by container.releases.state.collectAsStateWithLifecycle()
    when (val s = state) {
        is ReleaseChecker.State.Available -> Notice(
            Tone.Info, "Вышла версия ${s.release.versionName}", modifier,
            body = "Скачайте и установите её поверх этой — подходы и вход сохранятся.",
        ) {
            GhostButton(downloadLabel(s.release.sizeBytes), { openUrl(context, s.release.apkUrl) }, color = Palette.Primary700)
        }
        is ReleaseChecker.State.Required -> Notice(
            Tone.Danger, "Эта версия приложения устарела", modifier,
            body = "Отправка подходов выключена, пока приложение не обновлено: сервер изменился, и старая версия " +
                "может записать подход неправильно. Установите новую поверх этой — подходы и вход сохранятся.",
        ) {
            GhostButton(downloadLabel(s.release.sizeBytes), { openUrl(context, s.release.apkUrl) }, color = Palette.Red700)
        }
        else -> Unit
    }
}

private fun downloadLabel(size: Long) = if (size > 0) "Скачать — ${formatSize(size)}" else "Скачать"

/** Обычный браузер, а не вкладка поверх приложения: сайт и скачивание живут там. */
fun openUrl(context: Context, url: String) {
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
        // Браузера нет — открыть нечем; кнопка просто ничего не сделает.
    }
}

@Composable
fun ScreenTitle(title: String, subtitle: String? = null) {
    Column(Modifier.padding(top = 4.dp, bottom = 4.dp)) {
        Text(title, style = MaterialTheme.typography.headlineSmall, color = Palette.Neutral900)
        if (subtitle != null) {
            Spacer(Modifier.height(4.dp))
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral600)
        }
    }
}
