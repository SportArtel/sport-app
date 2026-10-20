package org.duckdns.sportapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.duckdns.sportapp.data.UserProfile
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppLogo
import org.duckdns.sportapp.ui.components.Avatar
import org.duckdns.sportapp.ui.components.FormField
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette

/**
 * Анкета нового участника — те же три поля, что на сайте. Без имени дальше не пускаем:
 * им подписан каждый подход в ленте и в телеграм-канале.
 */
@Composable
fun OnboardingScreen(user: UserProfile, hint: String) {
    val container = LocalContainer.current
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf(user.displayName.ifBlank { hint }) }
    var city by rememberSaveable { mutableStateOf(user.city.orEmpty()) }
    var age by rememberSaveable { mutableStateOf(user.age?.toString().orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val nameError = Validation.displayName(name)
    val ageError = Validation.age(age)

    Column(
        Modifier
            .fillMaxSize()
            .background(Palette.Neutral50)
            .safeDrawingPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        AppLogo(48.dp)
        Spacer(Modifier.height(14.dp))
        Text("Расскажи о себе", style = MaterialTheme.typography.headlineSmall, color = Palette.Neutral900)
        Spacer(Modifier.height(6.dp))
        Text(
            "Имя увидят все: им подписаны ваши подходы в ленте и в телеграм-канале",
            style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral500, textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(24.dp))
        AppCard(Modifier.widthIn(max = 440.dp), padding = PaddingValues(20.dp)) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Avatar(container.absoluteUrl(user.avatarUrl), name.ifBlank { hint }, 88.dp)
                Spacer(Modifier.height(6.dp))
                Hint("Фото из аккаунта Google или Telegram")
            }
            Spacer(Modifier.height(18.dp))
            if (error != null) {
                Notice(Tone.Danger, error)
                Spacer(Modifier.height(12.dp))
            }
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                FormField(
                    "Имя", name, { name = it }, required = true, placeholder = "Введите ваше имя",
                    error = nameError?.takeIf { name.isNotEmpty() || it == Validation.NAME_REQUIRED },
                    maxLength = 64, keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                )
                FormField(
                    "Город", city, { city = it }, optional = true, placeholder = "Например: Москва", maxLength = 128,
                    keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                )
                FormField(
                    "Возраст", age, { age = it.filter(Char::isDigit) }, optional = true, placeholder = "Например: 25",
                    error = ageError, maxLength = 3, keyboard = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
            }
            Spacer(Modifier.height(24.dp))
            PrimaryButton(
                if (saving) "Сохранение…" else "Продолжить",
                onClick = {
                    saving = true
                    error = null
                    scope.launch {
                        try {
                            container.auth.saveProfile(name.trim(), city.trim().ifBlank { null }, age.toIntOrNull())
                        } catch (e: Exception) {
                            error = e.humanMessage("Не удалось сохранить данные. Попробуйте снова.")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = nameError == null && ageError == null,
                busy = saving,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Те же правила, что у сервера (users.service.ts): иначе отказ узнаётся только после отправки. */
object Validation {
    const val NAME_REQUIRED = "Имя обязательно для продолжения"
    private val forbidden = Regex("[<>&\"']")

    fun displayName(value: String): String? {
        val name = value.trim()
        return when {
            name.isEmpty() -> NAME_REQUIRED
            name.length > 64 -> "Не длиннее 64 знаков"
            forbidden.containsMatchIn(name) -> "Без знаков < > & \" '"
            else -> null
        }
    }

    fun age(value: String): String? {
        if (value.isBlank()) return null
        val n = value.toIntOrNull() ?: return "Только цифры"
        return if (n in 5..120) null else "От 5 до 120"
    }
}
