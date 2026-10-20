package org.duckdns.sportapp.ui

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.ui.components.AppCard
import org.duckdns.sportapp.ui.components.AppIcons
import org.duckdns.sportapp.ui.components.AppTopBar
import org.duckdns.sportapp.ui.components.EmptyState
import org.duckdns.sportapp.ui.components.FormField
import org.duckdns.sportapp.ui.components.GhostButton
import org.duckdns.sportapp.ui.components.Hint
import org.duckdns.sportapp.ui.components.LoadingBox
import org.duckdns.sportapp.ui.components.Notice
import org.duckdns.sportapp.ui.components.PrimaryButton
import org.duckdns.sportapp.ui.components.SectionLabel
import org.duckdns.sportapp.ui.components.Tone
import org.duckdns.sportapp.ui.theme.Palette
import org.duckdns.sportapp.upload.UploadLimits
import org.duckdns.sportapp.upload.VideoLadder
import org.duckdns.sportapp.upload.VideoQuality
import org.duckdns.sportapp.upload.formatSize
import org.duckdns.sportapp.upload.humanDuration

/**
 * Запись подхода. Сначала видео — в зале его снимают первым, — потом результат, день, заметка.
 * После «Отправить» экран закрывается сразу: сжатие и отправка идут в фоне, а ход виден
 * в дневнике и в шторке.
 */
@Composable
fun RecordScreen(exerciseId: Int, onClose: () -> Unit) {
    val container = LocalContainer.current
    val context = LocalContext.current
    val vm = viewModel(key = "record-$exerciseId") { RecordViewModel(container, exerciseId) }
    val s by vm.state.collectAsStateWithLifecycle()

    var captureTarget by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        captureTarget?.let { vm.onCaptured(Uri.parse(it), result.resultCode == Activity.RESULT_OK, result.data?.data) }
        captureTarget = null
    }
    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { vm.onPicked(listOf(it), source = "gallery") }
    }
    val pickMany = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(UploadLimits.MAX_PHOTOS)) { uris ->
        vm.onPicked(uris, source = "gallery")
    }
    // Уведомление — единственное, что видно, пока подход едет со свёрнутым приложением.
    // Откажут — отправка всё равно пойдёт, просто без хода в шторке.
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (vm.send()) onClose()
    }

    fun shoot() {
        val target = vm.newCapture()
        captureTarget = target.toString()
        val intent = Intent(MediaStore.ACTION_VIDEO_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, target)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            camera.launch(intent)
        } catch (_: ActivityNotFoundException) {
            vm.cameraMissing(target)
        }
    }

    fun pick() {
        if (s.free) pickMany.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
        else pickVideo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
    }

    fun submit() {
        val needsPermission = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needsPermission && vm.isValid()) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        else if (vm.send()) onClose()
    }

    Scaffold(
        containerColor = Palette.Neutral50,
        topBar = { AppTopBar(s.exercise?.let { "Подход · ${it.name}" } ?: "Новый подход", onBack = onClose, backIcon = AppIcons.XMark) },
        bottomBar = {
            if (s.exercise != null) {
                Surface(color = Color.White, shadowElevation = 8.dp) {
                    Column(Modifier.navigationBarsPadding().imePadding().padding(horizontal = 16.dp, vertical = 10.dp)) {
                        // Прямо над кнопкой, а не в конце формы: форма длиннее экрана, и отказ
                        // внизу прокрутки выглядел бы как кнопка, которая ничего не делает.
                        s.error?.let {
                            Notice(Tone.Danger, it)
                            Spacer(Modifier.height(10.dp))
                        }
                        PrimaryButton(
                            "Отправить подход", onClick = ::submit, enabled = !s.probing,
                            icon = AppIcons.CloudUp, modifier = Modifier.fillMaxWidth(), height = 52.dp,
                        )
                        Spacer(Modifier.height(6.dp))
                        Hint(
                            if (s.photos.isNotEmpty()) "Фото уйдут в фоне — можно свернуть приложение."
                            else "Видео сожмётся и уйдёт в фоне — можно свернуть приложение и погасить экран.",
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        },
    ) { padding ->
        when {
            s.loading -> LoadingBox(Modifier.padding(padding))
            s.exercise == null -> Column(Modifier.padding(padding).padding(16.dp)) {
                EmptyState("Не загрузилось", body = s.loadError, action = "Повторить", onAction = vm::load)
            }
            else -> Column(
                Modifier
                    .padding(padding)
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                ReleaseBanner()
                if (s.offline) {
                    Notice(
                        Tone.Warning, "Нет связи с сервером",
                        body = "Подход можно записать и сейчас: он встанет в очередь и отправится сам, когда появится связь.",
                    )
                }
                MediaSection(s, onShoot = ::shoot, onPick = ::pick, onClear = vm::clearMedia)
                s.video?.probe?.takeIf { VideoLadder.needsChoice(it.durationSec) }?.let { probe ->
                    QualityChoice(probe.durationSec, s.quality, vm::setQuality)
                }
                ResultFields(s, vm)
                DayChoice(s, vm::setDate)
                if (!s.free) {
                    FormField(
                        "Заметка", s.note, vm::setNote, optional = true, placeholder = "второй подход, тяжело",
                        maxLength = UploadLimits.MAX_NOTE, keyboard = KeyboardOptions(imeAction = ImeAction.Done),
                    )
                }
                s.log?.telegramChannel?.let { TelegramSwitch(s.postToTelegram, vm::setPostToTelegram) }
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

@Composable
private fun MediaSection(s: RecordViewModel.UiState, onShoot: () -> Unit, onPick: () -> Unit, onClear: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row {
            SectionLabel(if (s.free) "Видео или до ${UploadLimits.MAX_PHOTOS} фото" else "Видео")
            Text(" *", style = MaterialTheme.typography.labelMedium, color = Palette.Red600)
        }
        val video = s.video
        val photos = s.photos
        when {
            s.probing -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 12.dp)) {
                CircularProgressIndicator(Modifier.size(18.dp), color = Palette.Primary600, strokeWidth = 2.dp)
                Text("  Читаем файл…", style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral600)
            }
            video != null -> AppCard(padding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
                Box(
                    Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(MaterialTheme.shapes.small).background(Palette.Neutral900),
                    contentAlignment = Alignment.Center,
                ) {
                    video.thumbnail?.let {
                        Image(it.asImageBitmap(), contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                    }
                    Box(Modifier.size(44.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.45f)), contentAlignment = Alignment.Center) {
                        Icon(AppIcons.Play, contentDescription = null, tint = Color.White, modifier = Modifier.size(22.dp))
                    }
                }
                Spacer(Modifier.height(8.dp))
                val probe = video.probe
                Text(
                    listOfNotNull(probe?.let { humanDuration(it.durationSec) }, video.size.takeIf { it > 0 }?.let(::formatSize)).joinToString(" · ").ifEmpty { video.name },
                    style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral900,
                )
                if (probe != null && probe.durationSec > 0) {
                    val estimate = VideoLadder.estimatedBytes(s.quality, probe.durationSec)
                    Hint(
                        when {
                            // Тот же расчёт, что у отправки: такой ролик она второй раз не жмёт.
                            VideoLadder.alreadyLight(probe.displayHeight, video.size, probe.durationMs, s.quality) ->
                                "Ролик и так лёгкий — уйдёт как есть."
                            // Короткий спокойный ролик сожмётся сильнее оценки: число здесь только пугало бы.
                            estimate >= video.size -> "Перед отправкой сожмём до ${s.quality.label}."
                            else -> "Перед отправкой сожмём до ${s.quality.label} — примерно ${formatSize(estimate)}."
                        },
                    )
                }
                GhostButton("Выбрать другое", onClear, color = Palette.Primary700)
            }
            photos.isNotEmpty() -> AppCard(padding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    photos.forEach { photo ->
                        AsyncImage(
                            photo.uri, contentDescription = null, contentScale = ContentScale.Crop,
                            modifier = Modifier.size(72.dp).clip(MaterialTheme.shapes.small).background(Palette.Neutral100),
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                Text("${photos.size} фото · ${formatSize(photos.sumOf { it.size })}", style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral900)
                Hint("Сервер сам уменьшит снимки и уберёт из них координаты места съёмки.")
                GhostButton("Выбрать другие", onClear, color = Palette.Primary700)
            }
            else -> Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SourceTile("Снять видео", AppIcons.Camera, onShoot, Modifier.weight(1f))
                SourceTile(if (s.free) "Видео или фото" else "Из галереи", AppIcons.Photo, onPick, Modifier.weight(1f))
            }
        }
        if (video == null && photos.isEmpty() && !s.probing) {
            Hint("Снимайте целиком один подход. Телефон снимает щедро — минута весит 150–200 МБ, но перед отправкой ролик сожмётся в несколько раз.")
        }
    }
}

@Composable
private fun SourceTile(text: String, icon: ImageVector, onClick: () -> Unit, modifier: Modifier) {
    Surface(
        modifier = modifier.height(104.dp).clip(MaterialTheme.shapes.medium).clickable(onClick = onClick),
        shape = MaterialTheme.shapes.medium,
        color = Color.White,
        border = BorderStroke(1.dp, Palette.Neutral200),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icon, contentDescription = null, tint = Palette.Primary600, modifier = Modifier.size(30.dp))
            Spacer(Modifier.height(8.dp))
            Text(text, style = MaterialTheme.typography.labelLarge, color = Palette.Neutral900)
        }
    }
}

/**
 * Длинный ролик: качество решается до сжатия. Для зарядки на четверть часа разрешение решает
 * и размер файла, и то, сколько человек будет его отдавать по мобильной сети.
 */
@Composable
private fun QualityChoice(durationSec: Double, chosen: VideoQuality, onChoose: (VideoQuality) -> Unit) {
    val advised = VideoLadder.recommended(durationSec)
    Notice(
        Tone.Warning, "Ролик длинный — ${humanDuration(durationSec)}. Выберите качество.",
        body = "Чем ниже разрешение, тем меньше файл и тем быстрее он уйдёт по мобильной сети.",
    ) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            VideoQuality.entries.forEach { q ->
                FilterChip(
                    selected = q == chosen, onClick = { onChoose(q) },
                    label = { Text(q.label + if (q == advised) " · советуем" else "") },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Palette.Amber600, selectedLabelColor = Color.White, containerColor = Color.White,
                    ),
                )
            }
        }
        Hint("${chosen.hint.replaceFirstChar { it.uppercase() }}. Получится примерно ${formatSize(VideoLadder.estimatedBytes(chosen, durationSec))}.", color = Palette.Amber800)
    }
}

@Composable
private fun ResultFields(s: RecordViewModel.UiState, vm: RecordViewModel) {
    if (s.free) {
        FormField(
            "Что за упражнение", s.freeName, vm::setFreeName, required = true, placeholder = "планка",
            maxLength = UploadLimits.MAX_FREE_TEXT, keyboard = KeyboardOptions(imeAction = ImeAction.Next),
        )
        FormField(
            "Результат", s.freeResult, vm::setFreeResult, optional = true, placeholder = "3 подхода по 20",
            maxLength = UploadLimits.MAX_FREE_TEXT, keyboard = KeyboardOptions(imeAction = ImeAction.Next),
        )
    } else {
        val minutes = s.exercise?.measurement == Measurement.MINUTES
        val week = s.log?.currentWeek
        FormField(
            if (minutes) "Минут" else "Повторений", s.reps, vm::setReps, required = true, placeholder = "8",
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
            hint = week?.best?.let { "В зачёт недели идёт лучший подход — сейчас это $it. Слабые подходы его не понижают." },
        )
    }
}

/** Идущая неделя и сутки после закрытия прошлой — дальше сервер подход не примет. */
@Composable
private fun DayChoice(s: RecordViewModel.UiState, onChoose: (java.time.LocalDate) -> Unit) {
    val today = Format.todayUtc()
    val days = generateSequence(today) { it.minusDays(1) }.takeWhile { !it.isBefore(s.firstDay) }.take(8).toList()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        SectionLabel("День")
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            days.forEach { day ->
                FilterChip(
                    selected = day == s.date, onClick = { onChoose(day) },
                    label = { Text(Format.pickedDay(day)) },
                    leadingIcon = if (day == s.date) ({ Icon(AppIcons.Check, null, Modifier.size(16.dp)) }) else null,
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Palette.Primary600, selectedLabelColor = Color.White,
                        selectedLeadingIconColor = Color.White, containerColor = Color.White,
                    ),
                )
            }
        }
        if (days.size > 1) Hint("Записать можно за идущую неделю, а за прошлую — ещё сутки после её закрытия.")
    }
}

@Composable
private fun TelegramSwitch(checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onChange(!checked) }, verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text("Выложить этот подход в телеграм-канал", style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral900)
            Hint("С подписью: ваше имя и ник из профиля, упражнение и результат. Удалите подход — пост уберётся сам.")
        }
        Switch(
            checked = checked, onCheckedChange = onChange,
            colors = SwitchDefaults.colors(checkedTrackColor = Palette.Primary600, checkedThumbColor = Color.White),
        )
    }
}
