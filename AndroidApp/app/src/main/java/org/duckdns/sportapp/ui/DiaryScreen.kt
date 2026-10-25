package org.duckdns.sportapp.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.Exercise
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.data.WorkoutDay
import org.duckdns.sportapp.data.WorkoutLog
import org.duckdns.sportapp.data.WorkoutSet
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.EmptyState
import org.duckdns.sportapp.ui.components.GhostButton
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.components.SectionLabel
import org.duckdns.sportapp.ui.components.StatTile
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette
import retrofit2.HttpException

class DiaryViewModel(private val container: AppContainer, private val exerciseId: Int) : ViewModel() {
    data class UiState(
        val loading: Boolean = true,
        val exercise: Exercise? = null,
        val log: WorkoutLog? = null,
        val error: String? = null,
        val notFound: Boolean = false,
    )

    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()

    val uploads = container.uploads.items
        .map { list -> list.filter { it.set.exerciseId == exerciseId } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Сообщения, которые не живут на экране долго: «подход удалён», «не удалось удалить». */
    val messages = MutableStateFlow<String?>(null)

    init {
        load()
        // Подход доехал — его место теперь в дневнике, а не в списке отправок.
        viewModelScope.launch { container.uploads.completed.filter { it == exerciseId }.collect { load() } }
        // Удалили здесь или в ленте — дневник перечитывается в обоих случаях.
        viewModelScope.launch { container.setRemoved.filter { it.exerciseId == exerciseId }.collect { load() } }
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            // Упражнение и дневник — по отдельности: без связи упражнение берётся из копии, и
            // записать подход можно, даже если сам дневник не загрузился.
            val exercise = try {
                container.exercises.get(exerciseId)
            } catch (e: Exception) {
                _state.update { it.copy(loading = false, error = e.humanMessage()) }
                return@launch
            }
            if (exercise == null) {
                container.settings.forgetLastExercise(exerciseId)
                _state.value = UiState(loading = false, notFound = true)
                return@launch
            }
            container.settings.setLastExercise(exerciseId)
            _state.update { it.copy(exercise = exercise) }
            try {
                _state.value = UiState(loading = false, exercise = exercise, log = container.api.workouts(exerciseId))
            } catch (e: Exception) {
                _state.update { it.copy(loading = false, error = e.humanMessage()) }
            }
        }
    }

    fun delete(set: WorkoutSet) {
        viewModelScope.launch {
            try {
                val response = container.api.deleteSet(set.id)
                if (!response.isSuccessful) throw HttpException(response)
                messages.value = "Подход удалён вместе с видео"
                container.setRemoved.emit(AppContainer.RemovedSet(set.id, exerciseId))
            } catch (e: Exception) {
                messages.value = e.humanMessage("Не получилось удалить подход")
            }
        }
    }
}

/**
 * Дневник упражнения: подходы за полгода по дням, лучший и объём, итог недели — и запись
 * нового подхода. Графика нет: он остаётся на сайте.
 */
@Composable
fun DiaryScreen(exerciseId: Int, onBack: () -> Unit, onRecord: () -> Unit, onProfile: () -> Unit) {
    val container = LocalContainer.current
    val vm = viewModel(key = "diary-$exerciseId") { DiaryViewModel(container, exerciseId) }
    val state by vm.state.collectAsStateWithLifecycle()
    val uploads by vm.uploads.collectAsStateWithLifecycle()
    val release by container.releases.state.collectAsStateWithLifecycle()
    val message by vm.messages.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    var playing by remember { mutableStateOf<String?>(null) }
    var photos by remember { mutableStateOf<List<String>?>(null) }
    var deleting by remember { mutableStateOf<WorkoutSet?>(null) }

    LaunchedEffect(message) {
        message?.let { snackbar.showSnackbar(it); vm.messages.value = null }
    }

    // Подход только что ушёл в группу, а бот не подключён. Плашка уходит сама, и бывает она
    // редко — когда именно, решает BotHint.
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(Unit) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            val url = container.botHint.take() ?: return@repeatOnLifecycle
            val result = snackbar.showSnackbar(
                "О реакциях и комментариях под постом бот может писать вам в Telegram",
                actionLabel = "Подключить", withDismissAction = true, duration = SnackbarDuration.Long,
            )
            if (result == SnackbarResult.ActionPerformed) openUrl(context, url)
        }
    }

    val exercise = state.exercise
    val outdated = release is ReleaseChecker.State.Required

    Scaffold(
        containerColor = Palette.Neutral50,
        topBar = {
            AppTopBar(exercise?.name ?: "Дневник", onBack = onBack, actions = {
                IconButton(onClick = onProfile) { Icon(AppIcons.User, contentDescription = "Профиль", tint = Palette.Neutral700) }
            })
        },
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            if (exercise != null) {
                Surface(color = Color.White, shadowElevation = 8.dp) {
                    Column(Modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp)) {
                        PrimaryButton(
                            if (outdated) "Обновите приложение, чтобы записывать" else "Записать подход",
                            onClick = onRecord, enabled = !outdated, icon = AppIcons.VideoCamera,
                            modifier = Modifier.fillMaxWidth(), height = 52.dp,
                        )
                    }
                }
            }
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = state.loading && state.log != null, onRefresh = vm::load, modifier = Modifier.padding(padding)) {
            when {
                state.loading && state.log == null && !state.notFound -> LoadingBox()
                state.notFound -> Column(Modifier.padding(16.dp)) {
                    EmptyState("Упражнения больше нет", body = "Его убрали с сайта. Выберите другое.", action = "К упражнениям", onAction = onBack)
                }
                else -> LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item { ReleaseBanner() }
                    items(uploads, key = { "u" + it.set.id }) { item ->
                        UploadCard(
                            item,
                            onRetry = { scope.launch { container.uploads.retry(item.set.id) } },
                            onDiscard = { scope.launch { container.uploads.discard(item.set.id) } },
                        )
                    }
                    state.error?.let { error ->
                        item { EmptyState("Дневник не загрузился", body = error, action = "Повторить", onAction = vm::load) }
                    }
                    val log = state.log
                    if (exercise != null && log != null) {
                        diary(exercise, log, onPlay = { playing = it }, onPhotos = { photos = it }, onDelete = { deleting = it }, container)
                    }
                }
            }
        }
    }

    playing?.let { url -> VideoDialog(url, onClose = { playing = null }) }
    photos?.let { urls -> PhotosDialog(urls, onClose = { photos = null }) }
    deleting?.let { set ->
        val week = state.log?.currentWeek
        // Как на сайте: о зачётном подходе предупреждаем отдельно — после удаления зачётным
        // станет следующий по величине.
        val weekBest = week != null && set.performedOn >= week.from && set.performedOn <= week.to && set.repetitions == week.best &&
            exercise?.measurement != Measurement.FREE
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Удалить подход?") },
            text = {
                Text(
                    "Подход удалится вместе с видео — файл сотрётся с сервера безвозвратно." +
                        if (weekBest) "\n\nЭто лучший подход недели: сейчас в зачёт идёт именно он. После удаления зачётным станет следующий по величине." else "",
                )
            },
            confirmButton = { GhostButton("Удалить", { vm.delete(set); deleting = null }, color = Palette.Red600) },
            dismissButton = { GhostButton("Отмена", { deleting = null }) },
            containerColor = Color.White,
        )
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.diary(
    exercise: Exercise,
    log: WorkoutLog,
    onPlay: (String) -> Unit,
    onPhotos: (List<String>) -> Unit,
    onDelete: (WorkoutSet) -> Unit,
    container: AppContainer,
) {
    val free = exercise.measurement == Measurement.FREE
    val week = log.currentWeek
    item {
        if (free) {
            Notice(
                Tone.Neutral, "Всё, чего нет среди зачётных упражнений",
                body = "Напишите, что делали и какой результат. «${exercise.name}» в зачёт недели не идёт — без таблиц и медалей.",
            )
        } else {
            Notice(
                Tone.Neutral,
                if (week.best != null) "В зачёт недели идёт лучший подход. Сейчас это ${week.best} (${Format.sets(week.sets)} за неделю)."
                else "В зачёт недели идёт лучший подход. На этой неделе подходов ещё нет.",
                body = "Записывать можно всё подряд: слабые подходы максимум не понижают и статистику не портят." +
                    (Format.weekDeadline(week.endsAt)?.let { "\nНеделя закроется $it по вашему времени (воскресенье 23:59 по Гринвичу — у всех одинаково)." } ?: ""),
            )
        }
    }
    if (!free && log.days.isNotEmpty()) {
        item {
            val unit = Format.unit(exercise.measurement, long = true)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                // Плитки ряда — одной высоты, как в сетке на сайте, сколько бы строк ни заняла подпись.
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatTile("Тренировок за полгода", log.totals.trainings.toString(), Modifier.weight(1f).fillMaxHeight(), sub = "подходов: ${log.totals.sets}")
                    StatTile("Лучший подход", log.totals.best?.toString() ?: "—", Modifier.weight(1f).fillMaxHeight())
                }
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatTile("Всего $unit", "%,d".format(log.totals.volume).replace(',', ' '), Modifier.weight(1f).fillMaxHeight())
                    StatTile("Лучшее за неделю", week.best?.toString() ?: "—", Modifier.weight(1f).fillMaxHeight(), sub = "идёт в зачёт, ${Format.weekTimeLeft(week.endsAt)}")
                }
            }
        }
    }
    if (log.days.isEmpty()) {
        item { EmptyState("Подходов пока нет", body = "Запишите первый — с видео, снятым прямо сейчас или из галереи.") }
    } else {
        item { SectionLabel(if (free) "Мои подходы" else "Мои тренировки", Modifier.padding(top = 4.dp)) }
        items(log.days.reversed(), key = { it.date }) { day ->
            DayCard(exercise, day, onPlay = { onPlay(container.absoluteUrl(it)!!) }, onPhotos = { urls -> onPhotos(urls.mapNotNull(container::absoluteUrl)) }, onDelete = onDelete)
        }
    }
    item { Spacer(Modifier.height(8.dp)) }
}

@Composable
private fun DayCard(exercise: Exercise, day: WorkoutDay, onPlay: (String) -> Unit, onPhotos: (List<String>) -> Unit, onDelete: (WorkoutSet) -> Unit) {
    val free = exercise.measurement == Measurement.FREE
    AppCard(padding = PaddingValues(start = 14.dp, end = 4.dp, top = 12.dp, bottom = 6.dp)) {
        Row(Modifier.padding(end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(Format.day(day.date), style = MaterialTheme.typography.titleSmall, color = Palette.Neutral900, modifier = Modifier.weight(1f))
            if (!free && day.sets.any { !it.removed }) {
                Hint("лучший ${day.best} · всего ${day.volume} ${Format.unit(exercise.measurement)}")
            }
        }
        Spacer(Modifier.height(4.dp))
        day.sets.forEachIndexed { index, set ->
            if (index > 0) HorizontalDivider(color = Palette.Neutral100, modifier = Modifier.padding(end = 10.dp))
            SetRow(exercise, set, onPlay, onPhotos, onDelete)
        }
    }
}

@Composable
private fun SetRow(exercise: Exercise, set: WorkoutSet, onPlay: (String) -> Unit, onPhotos: (List<String>) -> Unit, onDelete: (WorkoutSet) -> Unit) {
    val free = exercise.measurement == Measurement.FREE
    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            Text(
                if (free) Format.freeResult(set) else "${set.repetitions} ${Format.unit(exercise.measurement)}",
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = if (free) FontWeight.Normal else FontWeight.SemiBold),
                color = if (set.removed) Palette.Neutral400 else Palette.Neutral900,
                textDecoration = if (set.removed) TextDecoration.LineThrough else null,
            )
            set.note?.takeIf { it.isNotBlank() }?.let { Hint(it, color = Palette.Neutral600) }
            if (set.removed) Hint("снят администратором${set.removedReason?.let { ": $it" } ?: ""}", color = Palette.Amber700)
            else if (set.videoExpired) Hint("видео удалено по сроку хранения")
        }
        if (!set.removed) {
            if (set.mediaKind == "photo" && set.photoUrls.isNotEmpty()) {
                GhostButton(if (set.photoUrls.size > 1) "фото ×${set.photoUrls.size}" else "фото", { onPhotos(set.photoUrls) }, color = Palette.Primary700)
            } else if (set.videoUrl != null) {
                IconButton(onClick = { onPlay(set.videoUrl) }) {
                    Icon(AppIcons.Play, contentDescription = "Смотреть видео", tint = Palette.Primary600, modifier = Modifier.size(22.dp))
                }
            }
            // Удалить можно, пока неделя подхода открыта: дальше она заморожена.
            if (set.editable) {
                IconButton(onClick = { onDelete(set) }) {
                    Icon(AppIcons.Trash, contentDescription = "Удалить подход", tint = Palette.Neutral400, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}
