package org.duckdns.sportapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import org.duckdns.sportapp.ui.components.AppIcons

/**
 * Видео подхода. Адреса `/uploads/videos/…` сервер отдаёт без авторизации, так что плееру
 * хватает ссылки — ролик идёт потоком и не скачивается целиком.
 */
@Composable
fun VideoDialog(url: String, onClose: () -> Unit) {
    val context = LocalContext.current
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
            playWhenReady = true
        }
    }
    DisposableEffect(player) { onDispose { player.release() } }

    FullScreen(onClose) {
        AndroidView(
            factory = { ctx -> PlayerView(ctx).apply { this.player = player; setShowNextButton(false); setShowPreviousButton(false) } },
            modifier = Modifier.fillMaxSize(),
        )
    }
}

/** Фото подхода из «Разного» — листаются, как альбом в телеграме. `start` — то, на которое нажали. */
@Composable
fun PhotosDialog(urls: List<String>, onClose: () -> Unit, start: Int = 0) {
    val pager = rememberPagerState(initialPage = start.coerceIn(0, (urls.size - 1).coerceAtLeast(0))) { urls.size }
    FullScreen(onClose) {
        HorizontalPager(pager, Modifier.fillMaxSize()) { page ->
            AsyncImage(model = urls[page], contentDescription = "фото ${page + 1}", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
        }
        if (urls.size > 1) {
            // На плашке: фото бывают белыми, и белая подпись поверх них пропадает.
            Text(
                "${pager.currentPage + 1} из ${urls.size}",
                color = Color.White, style = MaterialTheme.typography.labelLarge,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 24.dp)
                    .background(Color.Black.copy(alpha = 0.6f), androidx.compose.foundation.shape.CircleShape)
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
private fun FullScreen(onClose: () -> Unit, content: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit) {
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding()) {
            content()
            IconButton(onClick = onClose, modifier = Modifier.align(Alignment.TopEnd).padding(8.dp)) {
                Icon(AppIcons.XMark, contentDescription = "Закрыть", tint = Color.White)
            }
        }
    }
}
