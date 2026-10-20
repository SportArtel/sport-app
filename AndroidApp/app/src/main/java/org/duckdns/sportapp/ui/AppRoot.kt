package org.duckdns.sportapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.ui.components.AppLogo
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.theme.Palette

val LocalContainer = staticCompositionLocalOf<AppContainer> { error("контейнер не передан") }

@Serializable data object ExercisesRoute
@Serializable data class DiaryRoute(val exerciseId: Int)
@Serializable data class RecordRoute(val exerciseId: Int)
@Serializable data object ProfileRoute

/**
 * Какой экран показывать, решает сессия: нет входа — вход, нет имени — анкета (как
 * `RequireOnboarded` на сайте), иначе — приложение.
 */
@Composable
fun AppRoot() {
    val container = LocalContainer.current
    val session by container.auth.state.collectAsStateWithLifecycle()
    when (val s = session) {
        AuthRepository.State.Loading -> LoadingBox(Modifier.background(Palette.Neutral50))
        is AuthRepository.State.Offline -> OfflineScreen(s.message)
        is AuthRepository.State.LoggedOut -> LoginScreen(s)
        is AuthRepository.State.LoggedIn ->
            if (s.user.displayName.isBlank()) OnboardingScreen(s.user, s.hint) else MainNavigation()
    }
}

@Composable
private fun MainNavigation() {
    val container = LocalContainer.current
    val nav = rememberNavController()

    // В зале человек обычно продолжает то же упражнение, что начал: приложение открывается
    // сразу на его дневнике, а к списку — один шаг назад.
    var autoOpened by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (autoOpened) return@LaunchedEffect
        autoOpened = true
        container.settings.lastExerciseId.first()?.let { nav.navigate(DiaryRoute(it)) }
    }

    NavHost(nav, startDestination = ExercisesRoute) {
        composable<ExercisesRoute> {
            ExercisesScreen(
                onOpen = { nav.navigate(DiaryRoute(it)) },
                onProfile = { nav.navigate(ProfileRoute) },
            )
        }
        composable<DiaryRoute> { entry ->
            val route = entry.toRoute<DiaryRoute>()
            DiaryScreen(
                exerciseId = route.exerciseId,
                onBack = { if (!nav.popBackStack()) nav.navigate(ExercisesRoute) },
                onRecord = { nav.navigate(RecordRoute(route.exerciseId)) },
                onProfile = { nav.navigate(ProfileRoute) },
            )
        }
        composable<RecordRoute> { entry ->
            RecordScreen(exerciseId = entry.toRoute<RecordRoute>().exerciseId, onClose = { nav.popBackStack() })
        }
        composable<ProfileRoute> {
            ProfileScreen(onBack = { nav.popBackStack() })
        }
    }
}

/** Вход есть, но сервер недоступен, а профиля с прошлого раза не осталось. */
@Composable
private fun OfflineScreen(message: String) {
    val container = LocalContainer.current
    val scope = rememberCoroutineScope()
    var busy by rememberSaveable { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().background(Palette.Neutral50).safeDrawingPadding().padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        AppLogo()
        Spacer(Modifier.height(20.dp))
        Text("Нет связи с сервером", style = MaterialTheme.typography.titleLarge, color = Palette.Neutral900)
        Spacer(Modifier.height(6.dp))
        Text(message, style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral600, textAlign = TextAlign.Center)
        Spacer(Modifier.height(20.dp))
        PrimaryButton("Попробовать ещё раз", onClick = {
            busy = true
            scope.launch { container.auth.restore(); busy = false }
        }, busy = busy)
    }
}
