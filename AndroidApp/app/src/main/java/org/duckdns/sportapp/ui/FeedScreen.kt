package org.duckdns.sportapp.ui

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.duckdns.sportapp.AppContainer
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.CommentRequest
import org.duckdns.sportapp.data.FeedItem
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.Reaction
import org.duckdns.sportapp.data.ReactionRequest
import org.duckdns.sportapp.data.ReportRequest
import org.duckdns.sportapp.data.SetComment
import org.duckdns.sportapp.data.humanMessage
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.Avatar
import org.duckdns.sportapp.ui.components.Badge
import org.duckdns.sportapp.ui.components.EmptyState
import org.duckdns.sportapp.ui.components.FormField
import org.duckdns.sportapp.ui.components.GhostButton
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette
import retrofit2.HttpException

private const val PAGE = 20

/** Больше сервер за раз не отдаёт. */
private const val MAX_PAGE = 50

/** Через сколько вернувшегося на ленту она перечитывается сама: за это время успели позаниматься другие. */
private const val STALE_MS = 2 * 60_000L

/** Столько же принимает сервер (social.controller.ts). */
private const val MAX_COMMENT = 500

/** Причины жалобы — коды сервера, по порядку как на сайте. */
private val reportReasons = listOf(
    "not_full_range" to "Не полная амплитуда",
    "technique" to "Нарушена техника",
    "wrong_person" to "На видео не тот человек",
    "edited_video" to "Видео смонтировано",
    "other" to "Другое",
)

class FeedViewModel(private val container: AppContainer) : ViewModel() {
    data class UiState(
        val items: List<FeedItem> = emptyList(),
        val nextCursor: String? = null,
        /** Лента грузится сверху: первый раз или обновление. */
        val loading: Boolean = true,
        val loadingMore: Boolean = false,
        /** Не загрузилось вовсе — показывать нечего. */
        val error: String? = null,
        /** Не загрузилась следующая страница — то, что выше, остаётся. */
        val moreError: String? = null,
        /** Жалобы, отправленные отсюда: кнопка сменяется подписью, второй раз не жалуются. */
        val reported: Set<Int> = emptySet(),
    )

    /** Открытое обсуждение подхода. items == null — ещё не загрузилось. */
    data class Thread(
        val items: List<SetComment>? = null,
        val error: String? = null,
        val sending: Boolean = false,
    )

    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()

    private val _threads = MutableStateFlow<Map<Int, Thread>>(emptyMap())
    val threads = _threads.asStateFlow()

    /**
     * Черновики комментариев — здесь, а не в карточке: при прокрутке карточка уходит с экрана,
     * а написанное должно остаться.
     */
    val drafts = mutableStateMapOf<Int, String>()

    /** Сообщения, которые не живут на экране долго: «жалоба отправлена», «не удалось». */
    val messages = MutableStateFlow<String?>(null)

    private var pageJob: Job? = null
    private var loadedAt = 0L

    /** Реакции, ответа на которые ещё ждём: второе нажатие до ответа пропускается. */
    private val reacting = mutableSetOf<Int>()

    init {
        refresh()
        // Свой подход доехал — он первый в ленте, и показать его надо сразу.
        viewModelScope.launch { container.uploads.completed.collect { refresh() } }
        viewModelScope.launch {
            container.setRemoved.collect { removed ->
                _state.update { s -> s.copy(items = s.items.filterNot { it.id == removed.setId }) }
                // Удаление двигает и соседние карточки: зачётным за неделю становится другой подход.
                refresh()
            }
        }
    }

    /**
     * Перечитать ленту сверху — столько карточек, сколько уже загружено: обновление не должно
     * обрывать ленту на первой странице у того, кто долистал далеко.
     */
    fun refresh() {
        val count = _state.value.items.size.coerceAtLeast(PAGE)
        pageJob?.cancel()
        pageJob = viewModelScope.launch {
            _state.update { it.copy(loading = true, loadingMore = false, error = null, moreError = null) }
            try {
                val items = mutableListOf<FeedItem>()
                var cursor: String? = null
                do {
                    val page = container.api.feed(cursor, limit = (count - items.size).coerceIn(1, MAX_PAGE))
                    items += page.items
                    cursor = page.page.nextCursor
                } while (cursor != null && items.size < count)
                loadedAt = SystemClock.elapsedRealtime()
                _state.update { it.copy(items = items.distinctBy { item -> item.id }, nextCursor = cursor, loading = false) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (_state.value.items.isEmpty()) {
                    _state.update { it.copy(loading = false, error = e.humanMessage()) }
                } else {
                    // Лента уже на экране — пусть остаётся, о неудаче скажет строка внизу.
                    _state.update { it.copy(loading = false) }
                    messages.value = e.humanMessage("Лента не обновилась. Попробуйте ещё раз.")
                }
            }
        }
    }

    fun loadMore() {
        val s = _state.value
        val cursor = s.nextCursor ?: return
        if (s.loading || s.loadingMore) return
        pageJob = viewModelScope.launch {
            _state.update { it.copy(loadingMore = true, moreError = null) }
            try {
                val page = container.api.feed(cursor, limit = PAGE)
                _state.update { st ->
                    st.copy(items = (st.items + page.items).distinctBy { it.id }, nextCursor = page.page.nextCursor, loadingMore = false)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(loadingMore = false, moreError = e.humanMessage()) }
            }
        }
    }

    fun refreshIfStale() {
        if (_state.value.loading || loadedAt == 0L) return
        if (SystemClock.elapsedRealtime() - loadedAt > STALE_MS) refresh()
    }

    /** Нажатие на ту реакцию, что уже стоит, снимает её — как на сайте. */
    fun react(setId: Int, tapped: Reaction) {
        val before = item(setId) ?: return
        if (!reacting.add(setId)) return
        val next = if (before.myReaction == tapped) null else tapped
        change(setId) { it.withReaction(next) }
        viewModelScope.launch {
            try {
                val s = container.api.react(setId, ReactionRequest(next))
                change(setId) { it.copy(likes = s.likes, weak = s.weak, myReaction = s.myReaction) }
            } catch (e: Exception) {
                change(setId) { it.copy(likes = before.likes, weak = before.weak, myReaction = before.myReaction) }
                messages.value = e.humanMessage("Реакция не сохранилась. Попробуйте ещё раз.")
            } finally {
                reacting.remove(setId)
            }
        }
    }

    fun toggleThread(setId: Int) {
        if (_threads.value.containsKey(setId)) {
            _threads.update { it - setId }
            return
        }
        _threads.update { it + (setId to Thread()) }
        loadThread(setId)
    }

    fun loadThread(setId: Int) {
        viewModelScope.launch {
            thread(setId) { it.copy(error = null) }
            try {
                val items = container.api.comments(setId).items
                thread(setId) { it.copy(items = items) }
                // Счётчик на кнопке — по тому, что пришло: пока лента лежала, могли написать ещё.
                change(setId) { it.copy(comments = items.size) }
            } catch (e: Exception) {
                thread(setId) { it.copy(error = e.humanMessage("Комментарии не загрузились")) }
            }
        }
    }

    fun send(setId: Int) {
        val text = drafts[setId].orEmpty().trim()
        if (text.isEmpty() || _threads.value[setId]?.sending == true) return
        viewModelScope.launch {
            thread(setId) { it.copy(sending = true) }
            try {
                val comment = container.api.addComment(setId, CommentRequest(text))
                drafts.remove(setId)
                thread(setId) { it.copy(sending = false, items = it.items.orEmpty() + comment) }
                change(setId) { it.copy(comments = it.comments + 1) }
            } catch (e: Exception) {
                thread(setId) { it.copy(sending = false) }
                messages.value = e.humanMessage("Комментарий не отправился. Попробуйте ещё раз.")
            }
        }
    }

    fun deleteComment(setId: Int, comment: SetComment) {
        viewModelScope.launch {
            try {
                val response = container.api.deleteComment(comment.id)
                if (!response.isSuccessful) throw HttpException(response)
                thread(setId) { it.copy(items = it.items?.filterNot { c -> c.id == comment.id }) }
                change(setId) { it.copy(comments = (it.comments - 1).coerceAtLeast(0)) }
            } catch (e: Exception) {
                messages.value = e.humanMessage("Комментарий не удалился. Попробуйте ещё раз.")
            }
        }
    }

    fun report(setId: Int, reasonCode: String, note: String) {
        viewModelScope.launch {
            try {
                val response = container.api.report(setId, ReportRequest(reasonCode, note.trim().ifEmpty { null }))
                if (!response.isSuccessful) throw HttpException(response)
                _state.update { it.copy(reported = it.reported + setId) }
                messages.value = "Жалоба отправлена администратору"
            } catch (e: Exception) {
                messages.value = e.humanMessage("Жалоба не отправилась. Попробуйте ещё раз.")
            }
        }
    }

    fun delete(item: FeedItem) {
        viewModelScope.launch {
            try {
                val response = container.api.deleteSet(item.id)
                if (!response.isSuccessful) throw HttpException(response)
                messages.value = "Подход удалён вместе с ${mediaWord(item)}"
                container.setRemoved.emit(AppContainer.RemovedSet(item.id, item.exercise.id))
            } catch (e: Exception) {
                messages.value = e.humanMessage("Не получилось удалить подход")
            }
        }
    }

    private fun item(id: Int) = _state.value.items.firstOrNull { it.id == id }

    private fun change(id: Int, transform: (FeedItem) -> FeedItem) =
        _state.update { s -> s.copy(items = s.items.map { if (it.id == id) transform(it) else it }) }

    /** Обсуждение закрыли, пока шёл запрос, — ответ ему уже не нужен. */
    private fun thread(id: Int, transform: (Thread) -> Thread) =
        _threads.update { map -> map[id]?.let { map + (id to transform(it)) } ?: map }
}

private fun mediaWord(item: FeedItem) = if (item.mediaKind == "photo") "фото" else "видео"

/**
 * Лента подходов — как главная страница сайта: кто чем занимался, с видео, реакциями и
 * комментариями. Видно, что остальные занимаются, — это и держало группу целый год.
 */
@Composable
fun FeedScreen(onProfile: () -> Unit, onRecord: () -> Unit) {
    val container = LocalContainer.current
    val vm = viewModel { FeedViewModel(container) }
    val state by vm.state.collectAsStateWithLifecycle()
    val threads by vm.threads.collectAsStateWithLifecycle()
    val message by vm.messages.collectAsStateWithLifecycle()
    val session by container.auth.state.collectAsStateWithLifecycle()
    val me = (session as? AuthRepository.State.LoggedIn)?.user
    val snackbar = remember { SnackbarHostState() }
    val list = rememberLazyListState()

    var playing by remember { mutableStateOf<String?>(null) }
    var photos by remember { mutableStateOf<Pair<List<String>, Int>?>(null) }
    var deleting by remember { mutableStateOf<FeedItem?>(null) }
    var reporting by remember { mutableStateOf<FeedItem?>(null) }

    LaunchedEffect(message) {
        message?.let { snackbar.showSnackbar(it); vm.messages.value = null }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { vm.refreshIfStale() }

    // Следующая страница — заранее, когда до конца остаётся несколько карточек.
    val nearEnd by remember {
        derivedStateOf {
            val info = list.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf false
            last >= info.totalItemsCount - 4
        }
    }
    LaunchedEffect(nearEnd, state.items.size) { if (nearEnd) vm.loadMore() }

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
        PullToRefreshBox(
            isRefreshing = state.loading && state.items.isNotEmpty(),
            onRefresh = vm::refresh,
            // Поле комментария — внизу карточки, и клавиатура не должна его закрывать.
            modifier = Modifier.padding(padding).consumeWindowInsets(padding).imePadding(),
        ) {
            if (state.loading && state.items.isEmpty()) {
                LoadingBox()
                return@PullToRefreshBox
            }
            LazyColumn(
                Modifier.fillMaxSize(),
                state = list,
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item { ReleaseBanner() }
                item { ScreenTitle("Лента", "Кто чем занимался. В зачёт недели идёт лучший подход — он помечен.") }
                state.error?.let { error ->
                    item { EmptyState("Лента не загрузилась", body = error, action = "Повторить", onAction = vm::refresh) }
                }
                if (state.error == null && state.items.isEmpty()) {
                    item {
                        EmptyState(
                            "Пока пусто",
                            body = "Запишите первый подход — он появится здесь, и его увидят остальные.",
                            action = "Записать подход", onAction = onRecord,
                        )
                    }
                }
                items(state.items, key = { it.id }) { item ->
                    FeedCard(
                        item, vm,
                        thread = threads[item.id],
                        reported = item.id in state.reported,
                        meId = me?.id,
                        onPlay = { playing = it },
                        onPhotos = { urls, start -> photos = urls to start },
                        onDelete = { deleting = item },
                        onReport = { reporting = item },
                    )
                }
                if (state.loadingMore) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(Modifier.size(24.dp), color = Palette.Primary600, strokeWidth = 2.dp)
                        }
                    }
                }
                state.moreError?.let { error ->
                    item {
                        Notice(Tone.Warning, "Дальше не загрузилось", body = error) {
                            GhostButton("Повторить", vm::loadMore, color = Palette.Amber800)
                        }
                    }
                }
                item { Spacer(Modifier.height(8.dp)) }
            }
        }
    }

    playing?.let { url -> VideoDialog(url, onClose = { playing = null }) }
    photos?.let { (urls, start) -> PhotosDialog(urls, onClose = { photos = null }, start = start) }
    deleting?.let { item ->
        DeleteDialog(item, onConfirm = { vm.delete(item); deleting = null }, onDismiss = { deleting = null })
    }
    reporting?.let { item ->
        ReportDialog(onSend = { reason, note -> vm.report(item.id, reason, note); reporting = null }, onDismiss = { reporting = null })
    }
}

@Composable
private fun FeedCard(
    item: FeedItem,
    vm: FeedViewModel,
    thread: FeedViewModel.Thread?,
    reported: Boolean,
    meId: Int?,
    onPlay: (String) -> Unit,
    onPhotos: (List<String>, Int) -> Unit,
    onDelete: () -> Unit,
    onReport: () -> Unit,
) {
    val container = LocalContainer.current
    AppCard(
        padding = PaddingValues(start = 14.dp, end = 14.dp, top = 14.dp, bottom = 4.dp),
        // Свой подход — в синей рамке, как на сайте: среди чужих его видно сразу.
        borderColor = if (item.isMine) Palette.Primary200 else Palette.Neutral200,
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Avatar(container.absoluteUrl(item.user.avatarUrl), item.user.displayName, 40.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        buildAnnotatedString {
                            append(item.user.displayName)
                            if (item.isMine) withStyle(SpanStyle(color = Palette.Neutral400)) { append(" — вы") }
                        },
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Medium),
                        color = Palette.Neutral900,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Spacer(Modifier.width(8.dp))
                    Hint(Format.ago(item.createdAt))
                }
                Text(resultLine(item), style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral600)
            }
        }
        Badges(item)
        item.note?.takeIf { it.isNotBlank() }?.let { note ->
            Text(
                "«$note»",
                modifier = Modifier.padding(top = 8.dp),
                style = MaterialTheme.typography.bodyMedium.copy(fontStyle = FontStyle.Italic),
                color = Palette.Neutral500,
            )
        }
        Media(item, onPlay, onPhotos)
        HorizontalDivider(color = Palette.Neutral100, modifier = Modifier.padding(top = 12.dp))
        SocialRow(
            item, vm,
            threadOpen = thread != null,
            comments = thread?.items?.size ?: item.comments,
            reported = reported,
            onDelete = onDelete,
            onReport = onReport,
        )
        thread?.let { CommentsThread(item.id, it, vm, meId) }
    }
}

/** «Подтягивания — 18 повт. · вчера», у «Разного» — «Разное: планка — 3 подхода по 20». */
private fun resultLine(item: FeedItem): AnnotatedString = buildAnnotatedString {
    val bold = SpanStyle(fontWeight = FontWeight.SemiBold, color = Palette.Neutral900)
    if (item.exercise.measurement == Measurement.FREE) {
        // У «Разного» числа нет: упражнение и результат человек написал словами.
        append("${item.exercise.name}: ")
        withStyle(bold) { append(item.freeName.orEmpty()) }
        item.freeResult?.takeIf { it.isNotBlank() }?.let { append(" — $it") }
    } else {
        append("${item.exercise.name} — ")
        withStyle(bold) { append(item.repetitions.toString()) }
        append(" ${Format.unit(item.exercise.measurement)}")
    }
    if (item.performedOn != Format.todayUtc().toString()) {
        withStyle(SpanStyle(color = Palette.Neutral400)) { append(" · ${Format.feedDay(item.performedOn)}") }
    }
}

/** Отметки значат то же, что на сайте: что этот подход изменил в зачёте и в рекордах. */
@Composable
private fun Badges(item: FeedItem) {
    val gain = item.gain
    if (!item.weekBest && item.record == null && gain == null && item.setsThatDay <= 1) return
    FlowRow(
        Modifier.padding(top = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (item.weekBest) Badge("лучший за неделю", Palette.Amber100, Palette.Amber800)
        when (item.record) {
            "new" -> Badge("новый личный рекорд", Palette.Emerald100, Palette.Emerald800)
            "repeat" -> Badge("повтор личного рекорда", Palette.Emerald50, Palette.Emerald700)
        }
        if (gain != null) {
            Badge("${Format.signed(gain)} к уровню ${item.level?.let(Format::number).orEmpty()}", Palette.Neutral100, Palette.Neutral600)
        }
        if (item.setsThatDay > 1) Badge("подходов в этот день: ${item.setsThatDay}", Palette.Neutral100, Palette.Neutral600)
    }
}

@Composable
private fun Media(item: FeedItem, onPlay: (String) -> Unit, onPhotos: (List<String>, Int) -> Unit) {
    val container = LocalContainer.current
    // У фото videoUrl ведёт на первое из них.
    val first = container.absoluteUrl(item.videoUrl)
    val photos = item.photoUrls.mapNotNull(container::absoluteUrl)
    Box(Modifier.padding(top = 12.dp)) {
        when {
            first != null && item.mediaKind == "photo" && photos.size > 1 -> PhotoGrid(photos, onOpen = { onPhotos(photos, it) })
            // Одно фото — сразу в карточке: снимок лёгкий, и ради него незачем что-то открывать.
            first != null && item.mediaKind == "photo" -> AsyncImage(
                model = first,
                contentDescription = "фото подхода",
                contentScale = ContentScale.Fit,
                modifier = Modifier.heightIn(max = 320.dp).clip(MaterialTheme.shapes.small).clickable { onPhotos(listOf(first), 0) },
            )
            first != null -> VideoButton(item.videoDurationSec, onClick = { onPlay(first) })
            else -> Hint(
                when {
                    item.mediaKind == "photo" -> "фото недоступно"
                    item.videoExpired -> "видео удалено по сроку хранения"
                    else -> "видео недоступно"
                },
                color = Palette.Neutral400,
            )
        }
    }
}

/** Несколько фото — сеткой по три, как альбом в телеграме; каждое открывается целиком. */
@Composable
private fun PhotoGrid(urls: List<String>, onOpen: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        urls.chunked(3).forEachIndexed { row, chunk ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                chunk.forEachIndexed { col, url ->
                    val index = row * 3 + col
                    AsyncImage(
                        model = url,
                        contentDescription = "фото ${index + 1}",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .weight(1f)
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(6.dp))
                            .background(Palette.Neutral100)
                            .clickable { onOpen(index) },
                    )
                }
                // Неполный ряд — той же сетки: иначе последние фото растянулись бы на всю ширину.
                repeat(3 - chunk.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun VideoButton(durationSec: Double?, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = Modifier.height(36.dp),
        shape = MaterialTheme.shapes.small,
        colors = ButtonDefaults.buttonColors(containerColor = Palette.Neutral900, contentColor = Color.White),
        contentPadding = PaddingValues(horizontal = 14.dp),
    ) {
        Icon(AppIcons.Play, contentDescription = null, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(8.dp))
        Text("Смотреть видео", style = MaterialTheme.typography.labelLarge)
        durationSec?.let {
            Spacer(Modifier.width(6.dp))
            Text(
                Format.duration(it),
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Normal),
                color = Color.White.copy(alpha = 0.6f),
            )
        }
    }
}

/**
 * Реакции и одно действие «что-то здесь не так»: свой подход — удалить, чужой — пожаловаться.
 * Жалоба — не «слабовато»: та уходит администратору, когда подход нельзя засчитать, поэтому
 * она неприметной ссылкой и живёт отдельно от реакций.
 */
@Composable
private fun SocialRow(
    item: FeedItem,
    vm: FeedViewModel,
    threadOpen: Boolean,
    comments: Int,
    reported: Boolean,
    onDelete: () -> Unit,
    onReport: () -> Unit,
) {
    FlowRow(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val center = Modifier.align(Alignment.CenterVertically)
        ReactionChip("👍", item.likes, item.myReaction == Reaction.LIKE, "Хорошо", { vm.react(item.id, Reaction.LIKE) }, center)
        ReactionChip("👎", item.weak, item.myReaction == Reaction.WEAK, "Слабовато", { vm.react(item.id, Reaction.WEAK) }, center)
        ReactionChip("💬", comments, threadOpen, "Комментарии", { vm.toggleThread(item.id) }, center)
        Box(Modifier.weight(1f).align(Alignment.CenterVertically), contentAlignment = Alignment.CenterEnd) {
            when {
                // Свой подход закрытой недели заморожен — удалять его уже нельзя, и кнопки нет.
                item.isMine && item.editable -> GhostButton("Удалить", onDelete, color = Palette.Neutral500)
                item.isMine -> Unit
                reported -> Hint("жалоба отправлена", color = Palette.Neutral400)
                else -> GhostButton("Пожаловаться", onReport, color = Palette.Neutral500)
            }
        }
    }
}

@Composable
private fun ReactionChip(emoji: String, count: Int, active: Boolean, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier.clearAndSetSemantics {
            contentDescription = if (count > 0) "$label: $count" else label
            role = Role.Button
            selected = active
            onClick { onClick(); true }
        },
        shape = MaterialTheme.shapes.small,
        color = if (active) Palette.Primary50 else Color.White,
        border = BorderStroke(1.dp, if (active) Palette.Primary200 else Palette.Neutral200),
    ) {
        Row(Modifier.height(32.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(emoji, style = MaterialTheme.typography.bodyMedium)
            if (count > 0) {
                Spacer(Modifier.width(6.dp))
                Text(
                    count.toString(),
                    style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
                    color = if (active) Palette.Primary700 else Palette.Neutral600,
                )
            }
        }
    }
}

@Composable
private fun CommentsThread(setId: Int, thread: FeedViewModel.Thread, vm: FeedViewModel, meId: Int?) {
    Column(Modifier.padding(top = 4.dp, bottom = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val items = thread.items
        when {
            items == null && thread.error != null -> Row(verticalAlignment = Alignment.CenterVertically) {
                Hint(thread.error, Modifier.weight(1f), color = Palette.Red700)
                GhostButton("Повторить", { vm.loadThread(setId) }, color = Palette.Primary700)
            }
            items == null -> CircularProgressIndicator(Modifier.size(20.dp), color = Palette.Primary600, strokeWidth = 2.dp)
            items.isEmpty() -> Hint("Комментариев пока нет.", color = Palette.Neutral400)
            else -> items.forEach { c -> CommentRow(c, mine = c.user.id == meId, onDelete = { vm.deleteComment(setId, c) }) }
        }
        CommentInput(
            value = vm.drafts[setId].orEmpty(),
            onValueChange = { vm.drafts[setId] = it },
            sending = thread.sending,
            onSend = { vm.send(setId) },
        )
    }
}

@Composable
private fun CommentRow(c: SetComment, mine: Boolean, onDelete: () -> Unit) {
    val container = LocalContainer.current
    Row(verticalAlignment = Alignment.Top) {
        Avatar(container.absoluteUrl(c.user.avatarUrl), c.user.displayName, 28.dp, Modifier.padding(top = 2.dp))
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    c.user.displayName,
                    style = MaterialTheme.typography.labelMedium,
                    color = Palette.Neutral900,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Spacer(Modifier.width(8.dp))
                Hint(Format.ago(c.createdAt, compact = true), color = Palette.Neutral400)
            }
            Text(c.text, style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral700)
        }
        if (mine) {
            IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                Icon(AppIcons.Trash, contentDescription = "Удалить комментарий", tint = Palette.Neutral400, modifier = Modifier.size(16.dp))
            }
        }
    }
}

@Composable
private fun CommentInput(value: String, onValueChange: (String) -> Unit, sending: Boolean, onSend: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            value = value,
            onValueChange = { onValueChange(it.take(MAX_COMMENT)) },
            modifier = Modifier.weight(1f),
            placeholder = { Text("Написать комментарий", color = Palette.Neutral400) },
            maxLines = 4,
            textStyle = MaterialTheme.typography.bodyMedium,
            shape = MaterialTheme.shapes.small,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { onSend() }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Palette.Primary500,
                unfocusedBorderColor = Palette.Neutral200,
                focusedContainerColor = Color.White,
                unfocusedContainerColor = Color.White,
                cursorColor = Palette.Primary600,
            ),
        )
        Spacer(Modifier.width(4.dp))
        if (sending) {
            Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(20.dp), color = Palette.Primary600, strokeWidth = 2.dp)
            }
        } else {
            IconButton(onClick = onSend, enabled = value.isNotBlank()) {
                Icon(
                    AppIcons.PaperAirplane,
                    contentDescription = "Отправить",
                    tint = if (value.isNotBlank()) Palette.Primary600 else Palette.Neutral300,
                )
            }
        }
    }
}

/**
 * Видео стирается с сервера безвозвратно, поэтому спрашиваем и называем цену для зачёта:
 * удалить лишний дубль и удалить свой лучший подход недели — разные поступки.
 */
@Composable
private fun DeleteDialog(item: FeedItem, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val result = if (item.exercise.measurement == Measurement.FREE) Format.freeResult(item.freeName, item.freeResult)
    else "${item.repetitions} ${Format.unit(item.exercise.measurement)}"
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Удалить подход?") },
        text = {
            Text(
                "Подход «$result» удалится вместе с ${mediaWord(item)} — файл сотрётся с сервера безвозвратно." +
                    if (item.weekBest) "\n\nЭто ваш лучший подход недели: сейчас в зачёт идёт именно он. После удаления зачётным станет следующий по величине." else "",
            )
        },
        confirmButton = { GhostButton("Удалить", onConfirm, color = Palette.Red600) },
        dismissButton = { GhostButton("Отмена", onDismiss) },
        containerColor = Color.White,
    )
}

@Composable
private fun ReportDialog(onSend: (reason: String, note: String) -> Unit, onDismiss: () -> Unit) {
    var reason by rememberSaveable { mutableStateOf(reportReasons.first().first) }
    var note by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Пожаловаться на подход") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    "Жалоба уйдёт администратору. Это не то же самое, что «слабовато» — сюда пишут, когда подход нельзя засчитать.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Palette.Neutral600,
                )
                Spacer(Modifier.height(8.dp))
                reportReasons.forEach { (code, label) ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .selectable(selected = reason == code, role = Role.RadioButton, onClick = { reason = code })
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = reason == code, onClick = null, colors = RadioButtonDefaults.colors(selectedColor = Palette.Red600))
                        Spacer(Modifier.width(10.dp))
                        Text(label, style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral900)
                    }
                }
                Spacer(Modifier.height(8.dp))
                FormField("Что именно не так", note, { note = it }, optional = true, maxLength = 1000, singleLine = false)
            }
        },
        confirmButton = { GhostButton("Отправить", { onSend(reason, note) }, color = Palette.Red600) },
        dismissButton = { GhostButton("Отмена", onDismiss) },
        containerColor = Color.White,
    )
}
