package org.duckdns.sportapp.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.graphics.Color as AndroidColor
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppLogo
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.components.SecondaryButton
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette

/**
 * Вход. Кнопки — свои, а сама авторизация идёт на странице сайта в браузере поверх
 * приложения: Google во встроенный браузер не пускает, а у телеграма вход только через виджет
 * на сайте. Страница сразу идёт тем путём, какую кнопку нажали здесь.
 */
@Composable
fun LoginScreen(state: AuthRepository.State.LoggedOut) {
    val container = LocalContainer.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var browserMissing by remember { mutableStateOf(false) }

    fun open(provider: String) {
        scope.launch {
            browserMissing = !openInBrowser(context, container.auth.beginLogin(provider))
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(Palette.Neutral50)
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        AppLogo(64.dp)
        Spacer(Modifier.height(16.dp))
        Text("SportApp", style = MaterialTheme.typography.headlineSmall, color = Palette.Neutral900)
        Spacer(Modifier.height(6.dp))
        Text(
            "Записывайте подходы с видео: оно сожмётся на телефоне и отправится само, даже если свернуть приложение",
            style = MaterialTheme.typography.bodyMedium,
            color = Palette.Neutral500,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 360.dp),
        )
        Spacer(Modifier.height(28.dp))

        AppCard(Modifier.widthIn(max = 440.dp), padding = androidx.compose.foundation.layout.PaddingValues(20.dp)) {
            Text("Войдите в аккаунт", style = MaterialTheme.typography.titleLarge, color = Palette.Neutral900)
            Spacer(Modifier.height(2.dp))
            Hint("Тот же аккаунт, что на сайте: подходы, лента и зачёт общие.")
            Spacer(Modifier.height(16.dp))

            if (state.message != null) {
                Notice(Tone.Danger, state.message)
                Spacer(Modifier.height(12.dp))
            }
            if (browserMissing) {
                Notice(Tone.Danger, "Не нашлось браузера, чтобы открыть вход", body = "Установите любой браузер — например, Chrome или Firefox — и попробуйте снова.")
                Spacer(Modifier.height(12.dp))
            }

            if (state.busy) {
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(20.dp), color = Palette.Primary600, strokeWidth = 2.dp)
                    Spacer(Modifier.padding(start = 10.dp))
                    Text("Входим…", style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral700)
                }
            } else {
                PrimaryButton("Войти через Telegram", onClick = { open("telegram") }, icon = AppIcons.Telegram, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(12.dp))
                SecondaryButton(
                    "Войти через Google", onClick = { open("google") },
                    icon = AppIcons.Google, iconTint = Color.Unspecified, modifier = Modifier.fillMaxWidth(),
                )
            }
            Spacer(Modifier.height(16.dp))
            Hint("Вход откроется в браузере — так требует Google. После входа вы вернётесь в приложение.", modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Страница сайта в браузере поверх приложения (Custom Tab); нет такого — в обычном браузере. */
fun openInBrowser(context: Context, uri: Uri): Boolean = try {
    CustomTabsIntent.Builder()
        .setShowTitle(true)
        .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(AndroidColor.WHITE).build())
        .build()
        .launchUrl(context, uri)
    true
} catch (_: ActivityNotFoundException) {
    false
}
