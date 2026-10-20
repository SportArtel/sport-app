package org.duckdns.sportapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.Exercise
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.Avatar
import org.duckdns.sportapp.ui.components.Badge
import org.duckdns.sportapp.ui.components.EmptyState
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.SectionLabel
import org.duckdns.sportapp.ui.theme.Palette

class ExercisesViewModel(private val container: AppContainer) : ViewModel() {
    data class UiState(val loading: Boolean = true, val items: List<Exercise> = emptyList(), val error: String? = null)

    private val _state = MutableStateFlow(UiState(items = container.exercises.items.value.orEmpty()))
    val state = _state.asStateFlow()
    val lastId = container.settings.lastExerciseId.stateIn(viewModelScope, SharingStarted.Eagerly, null)
    val uploads = container.uploads.items.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            _state.value = try {
                UiState(loading = false, items = container.exercises.load())
            } catch (e: Exception) {
                UiState(loading = false, items = _state.value.items, error = e.humanMessage())
            }
        }
    }
}

/** Упражнения. Отсюда — в дневник, а в шапке — свои отправки, которые ещё едут или застряли. */
@Composable
fun ExercisesScreen(onOpen: (Int) -> Unit, onProfile: () -> Unit) {
    val container = LocalContainer.current
    val vm = viewModel { ExercisesViewModel(container) }
    val state by vm.state.collectAsStateWithLifecycle()
    val lastId by vm.lastId.collectAsStateWithLifecycle()
    val uploads by vm.uploads.collectAsStateWithLifecycle()
    val session by container.auth.state.collectAsStateWithLifecycle()
    val user = (session as? AuthRepository.State.LoggedIn)?.user
    val scope = rememberCoroutineScope()

    Scaffold(
        containerColor = Palette.Neutral50,
        topBar = {
            AppTopBar("SportApp", actions = {
                IconButton(onClick = onProfile) {
                    Avatar(container.absoluteUrl(user?.avatarUrl), user?.displayName.orEmpty(), 32.dp)
                }
            })
        },
    ) { padding ->
        PullToRefreshBox(isRefreshing = state.loading && state.items.isNotEmpty(), onRefresh = vm::load, modifier = Modifier.padding(padding)) {
            if (state.loading && state.items.isEmpty()) {
                LoadingBox()
                return@PullToRefreshBox
            }
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item { ReleaseBanner() }
                if (uploads.isNotEmpty()) {
                    item { SectionLabel("Отправка") }
                    items(uploads, key = { "u" + it.set.id }) { item ->
                        UploadCard(
                            item, showExercise = true,
                            onRetry = { scope.launch { container.uploads.retry(item.set.id) } },
                            onDiscard = { scope.launch { container.uploads.discard(item.set.id) } },
                        )
                    }
                }
                item {
                    ScreenTitle(
                        "Записать подход",
                        "Каждый подход отдельно, со своим видео. В зачёт недели идёт лучший результат.",
                    )
                }
                state.error?.let { error ->
                    item { EmptyState("Не загрузилось", body = error, action = "Повторить", onAction = vm::load) }
                }
                if (!state.loading && state.error == null && state.items.isEmpty()) {
                    item { EmptyState("Упражнений пока нет", body = "Их заводит администратор на сайте.") }
                }
                items(state.items, key = { it.id }) { exercise ->
                    ExerciseRow(exercise, last = exercise.id == lastId, onClick = { onOpen(exercise.id) })
                }
            }
        }
    }
}

@Composable
private fun ExerciseRow(exercise: Exercise, last: Boolean, onClick: () -> Unit) {
    AppCard(Modifier.clickable(onClick = onClick), padding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(exercise.name, style = MaterialTheme.typography.titleMedium, color = Palette.Neutral900)
                    if (last) {
                        Spacer(Modifier.width(8.dp))
                        Badge("последнее", background = Palette.Primary50, color = Palette.Primary700)
                    }
                }
                Text(
                    when (exercise.measurement) {
                        Measurement.REPS -> "Повторения · идёт в зачёт недели"
                        Measurement.MINUTES -> "Минуты · идёт в зачёт недели"
                        Measurement.FREE -> "Что угодно словами · без зачёта"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = Palette.Neutral500,
                )
            }
            Icon(AppIcons.ChevronRight, contentDescription = null, tint = Palette.Neutral400, modifier = Modifier.size(20.dp).background(androidx.compose.ui.graphics.Color.Transparent))
        }
    }
}
