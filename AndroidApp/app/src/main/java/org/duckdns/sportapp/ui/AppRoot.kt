package org.duckdns.sportapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.navigation
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppLogo
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.theme.Palette

val LocalContainer = staticCompositionLocalOf<AppContainer> { error("контейнер не передан") }

/** Вкладка «Записать» — упражнения, дневник и запись подхода, со своей историей «назад». */
@Serializable data object RecordTab
@Serializable data object ExercisesRoute
@Serializable data class DiaryRoute(val exerciseId: Int)
@Serializable data class RecordRoute(val exerciseId: Int)
@Serializable data object FeedRoute
@Serializable data object WeeklyRoute
@Serializable data object ProfileRoute

/** Вкладка нижней панели: куда ведёт и какой экран у неё первый. */
private data class Tab<T : Any>(val label: String, val icon: ImageVector, val route: T, val home: Any)

private val recordTab by lazy { Tab("Записать", AppIcons.Camera, RecordTab, ExercisesRoute) }

// Порядок — как в нижней панели сайта: лента, запись, неделя.
private val tabs by lazy {
    listOf(
        Tab("Лента", AppIcons.ListBullet, FeedRoute, FeedRoute),
        recordTab,
        Tab("Неделя", AppIcons.Trophy, WeeklyRoute, WeeklyRoute),
    )
}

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
    val entry by nav.currentBackStackEntryAsState()
    val destination = entry?.destination

    // В зале человек обычно продолжает то же упражнение, что начал: приложение открывается
    // сразу на его дневнике, а к списку — один шаг назад.
    var autoOpened by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (autoOpened) return@LaunchedEffect
        autoOpened = true
        container.settings.lastExerciseId.first()?.let { nav.navigate(DiaryRoute(it)) }
    }

    // Запись подхода — форма с кнопкой «Отправить» внизу, профиль — отдельный экран со
    // стрелкой назад: панель там только отвлекала бы.
    val showTabs = destination != null && !destination.hasRoute<RecordRoute>() && !destination.hasRoute<ProfileRoute>()

    Scaffold(
        containerColor = Palette.Neutral50,
        // Отступы под полосы системы экраны берут сами: шапка у каждого своя.
        contentWindowInsets = WindowInsets(0),
        bottomBar = { if (showTabs) TabBar(destination, onSelect = { nav.openTab(it) }) },
    ) { padding ->
        NavHost(
            nav,
            startDestination = RecordTab,
            modifier = Modifier.padding(padding).consumeWindowInsets(padding),
        ) {
            navigation<RecordTab>(startDestination = ExercisesRoute) {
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
            }
            composable<FeedRoute> {
                FeedScreen(onProfile = { nav.navigate(ProfileRoute) }, onRecord = { nav.openTab(recordTab) })
            }
            composable<WeeklyRoute> {
                WeeklyScreen(onProfile = { nav.navigate(ProfileRoute) })
            }
            composable<ProfileRoute> {
                ProfileScreen(onBack = { nav.popBackStack() })
            }
        }
    }
}

private fun NavDestination?.inTab(tab: Tab<*>): Boolean = this?.hierarchy?.any { it.hasRoute(tab.route::class) } == true

/**
 * Переход на вкладку. У каждой своя история: ушли из дневника в ленту и вернулись — снова
 * дневник, а не список упражнений. Нажатие на открытую вкладку возвращает к её первому экрану.
 */
private fun NavHostController.openTab(tab: Tab<*>) {
    if (currentDestination.inTab(tab)) {
        popBackStack(tab.home, inclusive = false)
        return
    }
    navigate(tab.route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/** Нижняя панель — как на сайте с телефона: значок и подпись, открытая вкладка — синим. */
@Composable
private fun TabBar(current: NavDestination?, onSelect: (Tab<*>) -> Unit) {
    Surface(color = Color.White) {
        Column {
            HorizontalDivider(color = Palette.Neutral200)
            Row(Modifier.navigationBarsPadding().height(56.dp)) {
                tabs.forEach { tab ->
                    val active = current.inTab(tab)
                    val color = if (active) Palette.Primary600 else Palette.Neutral500
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .selectable(selected = active, role = Role.Tab, onClick = { onSelect(tab) }),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Icon(tab.icon, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
                        Spacer(Modifier.height(2.dp))
                        Text(tab.label, style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1)
                    }
                }
            }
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
