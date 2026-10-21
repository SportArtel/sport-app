package org.duckdns.sportapp.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SecondaryTabRow
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.Exercise
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.StandingsWeek
import org.duckdns.sportapp.data.TeamStanding
import org.duckdns.sportapp.data.WeeklyEntry
import org.duckdns.sportapp.data.WeeklyStandings
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.Avatar
import org.duckdns.sportapp.ui.components.EmptyState
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.SecondaryButton
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette

/** Через сколько вернувшегося на «Неделю» таблица перечитывается сама. */
private const val STALE_MS = 2 * 60_000L

/**
 * Две таблицы, потому что одна не может быть честной для всех: в «Абсолюте» выигрывает самый
 * сильный, в «Прогрессе» — тот, кто сильнее превзошёл свой обычный уровень. Клубы, деление на
 * команды по шагам и разбор недели — на сайте.
 */
private enum class Board(val label: String) { Absolute("Абсолют"), Progress("Прогресс") }

/** «Разное» вне зачёта: соревноваться в нём не в чем. */
private fun scored(list: List<Exercise>?) = list.orEmpty().filter { it.isActive && it.measurement != Measurement.FREE }

class WeeklyViewModel(private val container: AppContainer) : ViewModel() {
    data class UiState(
        val exercises: List<Exercise> = emptyList(),
        val exerciseId: Int? = null,
        /** Недели от текущей: 0 — идёт сейчас, -1 — прошлая. */
        val offset: Int = 0,
        /** Таблица выбранных упражнения и недели; null — грузится или не загрузилась. */
        val standings: WeeklyStandings? = null,
        val loading: Boolean = true,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(UiState(exercises = scored(container.exercises.items.value)))
    val state = _state.asStateFlow()

    val messages = MutableStateFlow<String?>(null)

    private var job: Job? = null
    private var loadedAt = 0L

    init {
        start()
        // Свой подход доехал или удалён — таблица его упражнения уже другая.
        viewModelScope.launch { container.uploads.completed.collect { if (it == _state.value.exerciseId) load() } }
        viewModelScope.launch { container.setRemoved.collect { if (it.exerciseId == _state.value.exerciseId) load() } }
    }

    /** Упражнения — с сервера, без связи — из копии; выбрано то, с которым человек работал последним. */
    private fun start() {
        job?.cancel()
        job = viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            val list = try {
                scored(container.exercises.load())
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.value.exercises.ifEmpty {
                    _state.update { it.copy(loading = false, error = e.humanMessage()) }
                    return@launch
                }
            }
            val current = _state.value.exerciseId
            val last = container.settings.lastExerciseId.first()
            val id = (list.firstOrNull { it.id == current } ?: list.firstOrNull { it.id == last } ?: list.firstOrNull())?.id
            _state.update { it.copy(exercises = list, exerciseId = id) }
            if (id == null) _state.update { it.copy(loading = false) } else fetch(id, _state.value.offset)
        }
    }

    fun select(id: Int) {
        if (id == _state.value.exerciseId) return
        _state.update { it.copy(exerciseId = id, standings = null) }
        load()
    }

    fun earlier() {
        _state.update { it.copy(offset = it.offset - 1, standings = null) }
        load()
    }

    /** Дальше текущей недели ходить некуда: её ещё не отыграли. */
    fun later() {
        if (_state.value.offset >= 0) return
        _state.update { it.copy(offset = it.offset + 1, standings = null) }
        load()
    }

    fun load() {
        val id = _state.value.exerciseId ?: return start()
        job?.cancel()
        job = viewModelScope.launch { fetch(id, _state.value.offset) }
    }

    fun refreshIfStale() {
        if (_state.value.loading || loadedAt == 0L) return
        if (SystemClock.elapsedRealtime() - loadedAt > STALE_MS) load()
    }

    private suspend fun fetch(exerciseId: Int, offset: Int) {
        _state.update { it.copy(loading = true, error = null) }
        try {
            val standings = container.api.weekly(exerciseId, offset)
            loadedAt = SystemClock.elapsedRealtime()
            _state.update { it.copy(standings = standings, loading = false) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (_state.value.standings == null) {
                _state.update { it.copy(loading = false, error = e.humanMessage()) }
            } else {
                // Таблица уже на экране — пусть остаётся, о неудаче скажет строка внизу.
                _state.update { it.copy(loading = false) }
                messages.value = e.humanMessage("Таблица не обновилась. Попробуйте ещё раз.")
            }
        }
    }
}

/**
 * Соревнование недели — упрощённо: таблица и сколько осталось до конца недели. Записываться
 * никуда не нужно, в зачёт сам идёт лучший подход недели.
 */
@Composable
fun WeeklyScreen(onProfile: () -> Unit) {
    val container = LocalContainer.current
    val context = LocalContext.current
    val vm = viewModel { WeeklyViewModel(container) }
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.messages.collectAsStateWithLifecycle()
    val session by container.auth.state.collectAsStateWithLifecycle()
    val me = (session as? AuthRepository.State.LoggedIn)?.user
    val snackbar = remember { SnackbarHostState() }
    var board by rememberSaveable { mutableStateOf(Board.Absolute) }
    var playing by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(message) {
        message?.let { snackbar.showSnackbar(it); vm.messages.value = null }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { vm.refreshIfStale() }

    Scaffold(
        containerColor = Palette.Neutral50,
        topBar = {
            AppTopBar("SportApp", actions = {
                IconButton(onClick = onProfile) {
                    Avatar(container.absoluteUrl(me?.avatarUrl), me?.displayName.orEmpty(), 32.dp)
                }
            })
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        PullToRefreshBox(isRefreshing = state.loading && state.standings != null, onRefresh = vm::load, modifier = Modifier.padding(padding)) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item { ReleaseBanner() }
                item {
                    ScreenTitle(
                        "Соревнование недели",
                        "Записываться никуда не нужно: в зачёт автоматически идёт ваш лучший подход за неделю.",
                    )
                }
                if (state.exercises.size > 1) {
                    item { ExerciseChips(state.exercises, state.exerciseId, vm::select) }
                }
                if (state.exerciseId != null) {
                    item { WeekSwitcher(state.standings?.week, canLater = state.offset < 0, onEarlier = vm::earlier, onLater = vm::later) }
                }
                val standings = state.standings
                when {
                    standings != null -> standings(
                        standings, board, onBoard = { board = it }, meId = me?.id,
                        onPlay = { url -> playing = container.absoluteUrl(url) },
                        onRecap = { openUrl(context, "${container.siteUrl}/recap/${standings.week.key}") },
                    )
                    state.error != null -> item {
                        EmptyState("Таблица не загрузилась", body = state.error, action = "Повторить", onAction = vm::load)
                    }
                    state.loading -> item { Box(Modifier.fillMaxWidth().height(160.dp)) { LoadingBox() } }
                    else -> item { EmptyState("Соревноваться пока не в чем", body = "Упражнения с зачётом заводит администратор на сайте.") }
                }
                item { Spacer(Modifier.height(8.dp)) }
            }
        }
    }

    playing?.let { url -> VideoDialog(url, onClose = { playing = null }) }
}

@Composable
private fun ExerciseChips(exercises: List<Exercise>, selected: Int?, onSelect: (Int) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        exercises.forEach { ex ->
            FilterChip(
                selected = ex.id == selected,
                onClick = { onSelect(ex.id) },
                label = { Text(ex.name) },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = Palette.Primary600, selectedLabelColor = Color.White, containerColor = Color.White,
                ),
            )
        }
    }
}

@Composable
private fun WeekSwitcher(week: StandingsWeek?, canLater: Boolean, onEarlier: () -> Unit, onLater: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        SecondaryButton("← Раньше", onEarlier, height = 40.dp)
        Column(Modifier.weight(1f).padding(horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                week?.label ?: "…",
                style = MaterialTheme.typography.titleSmall,
                color = Palette.Neutral900,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Hint(
                when {
                    week == null -> " "
                    week.isCurrent -> "идёт сейчас"
                    else -> "завершена"
                },
            )
        }
        SecondaryButton("Позже →", onLater, enabled = canLater, height = 40.dp)
    }
}

private fun LazyListScope.standings(
    s: WeeklyStandings,
    board: Board,
    onBoard: (Board) -> Unit,
    meId: Int?,
    onPlay: (String) -> Unit,
    onRecap: () -> Unit,
) {
    item {
        if (s.week.isCurrent) {
            Notice(
                Tone.Neutral,
                Format.weekTimeLeft(s.week.endsAt).replaceFirstChar { it.uppercase() },
                body = Format.weekDeadline(s.week.endsAt)?.let {
                    "Неделя закроется $it по вашему времени (воскресенье 23:59 по Гринвичу — у всех участников одинаково)."
                },
            )
        } else {
            // Закрытая неделя — это уже разбор: кому что вручили, смотрят на сайте.
            SecondaryButton("Разбор этой недели — на сайте", onRecap, icon = AppIcons.ExternalLink, modifier = Modifier.fillMaxWidth(), height = 44.dp)
        }
    }
    item { BoardTabs(board, onBoard) }
    item { Hint(explanation(board, s.exercise.measurement)) }
    val teams = s.teams.size == 2
    if (board == Board.Progress) {
        // Команды — только когда их хватает на соревнование, а когда не хватило, говорим об
        // этом прямо: пустое место на месте прошлонедельного табло читается как поломка.
        if (teams) {
            item { TeamsScoreboard(s.teams) }
        } else if (s.absolute.isNotEmpty()) {
            item { NoTeamsNotice(eligible = s.progress.size, total = s.absolute.size, minimum = s.minTeamParticipants) }
        }
    }
    item {
        AppCard(padding = PaddingValues(0.dp)) {
            if (board == Board.Progress && teams) TeamsTable(s.progress, s.teams, meId, onPlay)
            else RankedTable(if (board == Board.Absolute) s.absolute else s.progress, board, meId, onPlay)
        }
    }
}

private fun explanation(board: Board, measurement: Measurement) = when (board) {
    Board.Absolute -> "По результату лучшего подхода (${Format.unit(measurement, long = true)}). Здесь выигрывает самый сильный, " +
        "и команд тут нет: вклад человека равен его силе, а она отличается в разы — делить составы поровну всё равно не получится."
    Board.Progress -> "По превышению своего обычного уровня — среднего из лучших результатов прошлых недель. Здесь у новичка те же " +
        "шансы, что у ветерана, и только здесь есть команды: ожидаемый прирост у всех одинаково нулевой, поэтому состав " +
        "преимущества не даёт. Первая неделя человека сюда не попадает — прироста без прошлых недель не бывает."
}

@Composable
private fun BoardTabs(selected: Board, onSelect: (Board) -> Unit) {
    SecondaryTabRow(selectedTabIndex = selected.ordinal, containerColor = Color.Transparent) {
        Board.entries.forEach { b ->
            Tab(
                selected = b == selected,
                onClick = { onSelect(b) },
                text = { Text(b.label, style = MaterialTheme.typography.labelLarge) },
                selectedContentColor = Palette.Primary600,
                unselectedContentColor = Palette.Neutral500,
            )
        }
    }
}

/**
 * Табло двух команд «Прогресса». Счёт — средний прирост, а не сумма: иначе побеждала бы
 * численность.
 */
@Composable
private fun TeamsScoreboard(teams: List<TeamStanding>) {
    val (a, b) = teams.sortedBy { it.team }
    val leader = when {
        a.avgGain == b.avgGain -> null
        a.avgGain > b.avgGain -> 0
        else -> 1
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).clip(MaterialTheme.shapes.medium)) {
            listOf(a, b).forEachIndexed { i, t ->
                Column(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .background(if (i == 0) Palette.Blue600 else Palette.Red600)
                        .padding(horizontal = 12.dp, vertical = 14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(t.name, style = MaterialTheme.typography.labelMedium, color = Color.White.copy(alpha = 0.8f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        Format.score(t.avgGain),
                        style = TextStyle(fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                        color = Color.White,
                    )
                    Text(
                        "средний прирост · ${t.members} чел.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.White.copy(alpha = 0.75f),
                        textAlign = TextAlign.Center,
                    )
                    if (leader == i) {
                        Text("ведёт", style = MaterialTheme.typography.labelMedium, color = Color.White, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
        Hint(
            "Команды делятся автоматически по уровням, посчитанным до начала недели, — поэтому повлиять на свой состав " +
                "нельзя ничем, и порядок, в котором люди записали подходы, на него не влияет. Счёт — средний прирост: " +
                "ни сила состава, ни его численность преимущества не дают.",
        )
    }
}

@Composable
private fun NoTeamsNotice(eligible: Int, total: Int, minimum: Int) {
    Notice(
        Tone.Neutral,
        "Команды на этой неделе не сформированы",
        body = if (eligible == 0) {
            "В «Прогресс» пока никто не попадает: прирост считается от уровня — среднего за прошлые недели, — а прошлых " +
                "недель по этому упражнению ещё ни у кого нет. Команды собираются от $minimum участников с историей."
        } else {
            "В зачёте $eligible из $total, а команды собираются от $minimum участников. В «Прогресс» попадают со второй " +
                "недели по упражнению: в первую прирост считать не от чего."
        },
    )
}

/** Места сверху вниз. Так всегда выглядит «Абсолют», и так же — «Прогресс» без команд. */
@Composable
private fun RankedTable(rows: List<WeeklyEntry>, board: Board, meId: Int?, onPlay: (String) -> Unit) {
    if (rows.isEmpty()) {
        Text(
            if (board == Board.Absolute) "На этой неделе ещё никто не записал подход."
            else "Пока никого: в «Прогресс» попадают со второй недели, когда появляется с чем сравнивать.",
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 24.dp),
            style = MaterialTheme.typography.bodyMedium,
            color = Palette.Neutral500,
            textAlign = TextAlign.Center,
        )
        return
    }
    rows.forEachIndexed { i, e ->
        if (i > 0) HorizontalDivider(color = Palette.Neutral100)
        RankedRow(i + 1, e, board, mine = e.userId == meId, onPlay = onPlay)
    }
}

@Composable
private fun RankedRow(place: Int, e: WeeklyEntry, board: Board, mine: Boolean, onPlay: (String) -> Unit) {
    val container = LocalContainer.current
    val firstWeek = e.weeksCounted == 0
    val value = when {
        board == Board.Absolute -> e.best.toString()
        firstWeek -> "—"
        else -> Format.fixed2(e.gain, sign = true)
    }
    val details = when {
        board == Board.Absolute -> "подходов ${e.sets}"
        firstWeek -> "первая неделя · ${e.best} — с чем сравнивать, появится на следующей"
        else -> "уровень ${Format.fixed2(e.level)}"
    }
    val video = e.videoUrl
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (video != null) Modifier.clickable { onPlay(video) } else Modifier)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Место — первое, что ищут глазами, поэтому и стоит первым.
        Text(
            place.toString(),
            modifier = Modifier.width(24.dp),
            style = MaterialTheme.typography.bodyMedium.copy(
                fontWeight = if (place == 1) FontWeight.Bold else FontWeight.Normal,
                fontFeatureSettings = "tnum",
            ),
            color = if (place == 1) Palette.Amber600 else Palette.Neutral400,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.width(8.dp))
        Avatar(container.absoluteUrl(e.avatarUrl), e.displayName, 36.dp, Modifier.border(2.dp, Palette.Neutral200, CircleShape))
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            EntryName(e, mine, Palette.Neutral900)
            Hint(details)
        }
        Spacer(Modifier.width(8.dp))
        Score(value, Palette.Neutral900, video = video != null)
    }
}

/**
 * Команды — колонками: слева синие, справа красные. Одним списком с пометкой команды
 * противостояние не читается, а оно тут главное.
 */
@Composable
private fun TeamsTable(rows: List<WeeklyEntry>, teams: List<TeamStanding>, meId: Int?, onPlay: (String) -> Unit) {
    val blue = rows.filter { it.team == 0 }
    val red = rows.filter { it.team == 1 }
    fun name(team: Int, fallback: String) = teams.firstOrNull { it.team == team }?.name?.takeIf { it.isNotBlank() } ?: fallback
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
        Text(
            "${name(0, "Синие")} · ${blue.size} чел.",
            modifier = Modifier.weight(1f).padding(horizontal = 12.dp, vertical = 8.dp),
            style = MaterialTheme.typography.bodySmall,
            color = Palette.Neutral500,
        )
        VerticalDivider(color = Palette.Neutral100)
        Text(
            "${name(1, "Красные")} · ${red.size} чел.",
            modifier = Modifier.weight(1f).padding(horizontal = 12.dp, vertical = 8.dp),
            style = MaterialTheme.typography.bodySmall,
            color = Palette.Neutral500,
            textAlign = TextAlign.End,
        )
    }
    HorizontalDivider(color = Palette.Neutral200)
    repeat(maxOf(blue.size, red.size)) { i ->
        if (i > 0) HorizontalDivider(color = Palette.Neutral100)
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Box(Modifier.weight(1f).fillMaxHeight()) {
                blue.getOrNull(i)?.let { TeamCell(it, left = true, mine = it.userId == meId, onPlay = onPlay) }
            }
            VerticalDivider(color = Palette.Neutral100)
            Box(Modifier.weight(1f).fillMaxHeight()) {
                red.getOrNull(i)?.let { TeamCell(it, left = false, mine = it.userId == meId, onPlay = onPlay) }
            }
        }
    }
}

/** Пол-экрана на человека — тесно, поэтому имя, счёт и уровень идут строками друг под другом. */
@Composable
private fun TeamCell(e: WeeklyEntry, left: Boolean, mine: Boolean, onPlay: (String) -> Unit) {
    val container = LocalContainer.current
    val tone = if (left) Palette.Blue700 else Palette.Red700
    val ring = if (left) Palette.Blue500 else Palette.Red500
    val video = e.videoUrl
    val avatar = @Composable {
        Avatar(container.absoluteUrl(e.avatarUrl), e.displayName, 32.dp, Modifier.border(2.dp, ring, CircleShape))
    }
    Row(
        Modifier
            .fillMaxSize()
            .then(if (video != null) Modifier.clickable { onPlay(video) } else Modifier)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (left) {
            avatar()
            Spacer(Modifier.width(8.dp))
        }
        Column(Modifier.weight(1f), horizontalAlignment = if (left) Alignment.Start else Alignment.End) {
            EntryName(e, mine, tone)
            Score(Format.fixed2(e.gain, sign = true), tone, video = video != null)
            Hint("уровень ${Format.fixed2(e.level)}")
        }
        if (!left) {
            Spacer(Modifier.width(8.dp))
            avatar()
        }
    }
}

@Composable
private fun EntryName(e: WeeklyEntry, mine: Boolean, color: Color) {
    Text(
        buildAnnotatedString {
            append(e.displayName)
            if (mine) withStyle(SpanStyle(color = Palette.Neutral400)) { append(" — вы") }
        },
        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
        color = color,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

/** Цифра с видео проверяется на месте: нажатие на строку открывает зачётный подход. */
@Composable
private fun Score(value: String, color: Color, video: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(value, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = color)
        if (video) {
            Spacer(Modifier.width(4.dp))
            Icon(AppIcons.Play, contentDescription = "есть видео", tint = Palette.Primary600, modifier = Modifier.size(14.dp))
        }
    }
}
