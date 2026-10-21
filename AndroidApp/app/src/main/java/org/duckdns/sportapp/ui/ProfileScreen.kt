package org.duckdns.sportapp.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import org.duckdns.sportapp.BuildConfig
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.Avatar
import org.duckdns.sportapp.ui.components.GhostButton
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.SecondaryButton
import org.duckdns.sportapp.ui.theme.Palette

/**
 * Профиль. В приложении то, чем пользуются с телефоном в руке: запись, лента, таблица недели;
 * всё остальное — на сайте, и туда уводит только явное нажатие: сам по себе браузер не
 * открывается никогда.
 */
@Composable
fun ProfileScreen(onBack: () -> Unit) {
    val container = LocalContainer.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val session by container.auth.state.collectAsStateWithLifecycle()
    val release by container.releases.state.collectAsStateWithLifecycle()
    val pending by container.uploadQueue.items.collectAsStateWithLifecycle()
    val user = (session as? AuthRepository.State.LoggedIn)?.user ?: return
    var confirmLogout by remember { mutableStateOf(false) }

    Scaffold(containerColor = Palette.Neutral50, topBar = { AppTopBar("Профиль", onBack = onBack) }) { padding ->
        Column(
            Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Avatar(container.absoluteUrl(user.avatarUrl), user.displayName, 64.dp)
                    Spacer(Modifier.width(14.dp))
                    Column {
                        Text(user.displayName, style = MaterialTheme.typography.titleLarge, color = Palette.Neutral900)
                        val details = listOfNotNull(user.city?.takeIf { it.isNotBlank() }, user.age?.let { "$it лет" }).joinToString(", ")
                        if (details.isNotEmpty()) Hint(details)
                        user.telegramUsername?.let { Hint("@$it в Telegram") }
                    }
                }
            }

            ReleaseBanner()

            AppCard {
                Text("Всё остальное — на сайте", style = MaterialTheme.typography.titleMedium, color = Palette.Neutral900)
                Spacer(Modifier.height(4.dp))
                Hint(
                    "Клубы, статистика, топ и разбор недели, деление на команды по шагам. Там же — правка профиля " +
                        "и перенос подхода в другое упражнение. Если на сайте вы ещё не входили, войдите тем же способом.",
                )
                Spacer(Modifier.height(12.dp))
                SecondaryButton("Открыть сайт", { openUrl(context, container.siteUrl) }, icon = AppIcons.ExternalLink, modifier = Modifier.fillMaxWidth())
            }

            AppCard {
                Text("Отправка в фоне", style = MaterialTheme.typography.titleMedium, color = Palette.Neutral900)
                Spacer(Modifier.height(4.dp))
                Hint(
                    "Подход отправляется, даже если свернуть приложение и погасить экран. Если отправка всё же " +
                        "обрывается, разрешите приложению работу в фоне: «Батарея» → «Без ограничений». На Huawei: " +
                        "Настройки → Батарея → Запуск приложений → SportApp → «Вручную», и включите все три переключателя.",
                )
                Spacer(Modifier.height(12.dp))
                SecondaryButton("Настройки приложения", {
                    try {
                        context.startActivity(
                            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                        )
                    } catch (_: ActivityNotFoundException) {
                    }
                }, modifier = Modifier.fillMaxWidth())
            }

            AppCard {
                Text("Версия ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleMedium, color = Palette.Neutral900)
                Hint(
                    when (release) {
                        is ReleaseChecker.State.Available, is ReleaseChecker.State.Required -> "Есть новая версия — кнопка «Скачать» выше."
                        ReleaseChecker.State.Current -> "Это последняя версия."
                        ReleaseChecker.State.Unknown -> "Проверим обновление, когда будет связь."
                    },
                )
            }

            SecondaryButton("Выйти из аккаунта", { confirmLogout = true }, icon = AppIcons.Logout, iconTint = Palette.Red600, modifier = Modifier.fillMaxWidth())
        }
    }

    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text("Выйти из аккаунта?") },
            text = {
                Text(
                    if (pending.isEmpty()) "Чтобы снова записывать подходы, войдите тем же способом."
                    else "Неотправленные подходы (${pending.size}) удалятся с телефона: отправить их от другого аккаунта нельзя.",
                )
            },
            confirmButton = {
                GhostButton("Выйти", {
                    confirmLogout = false
                    scope.launch { container.logout() }
                }, color = Palette.Red600)
            },
            dismissButton = { GhostButton("Отмена", { confirmLogout = false }) },
            containerColor = Color.White,
        )
    }
}
