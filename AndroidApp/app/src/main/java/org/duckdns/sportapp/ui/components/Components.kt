package org.duckdns.sportapp.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import org.duckdns.sportapp.ui.theme.Palette

/** Карточка сайта: белая, рамка neutral-200, rounded-xl, лёгкая тень. */
@Composable
fun AppCard(
    modifier: Modifier = Modifier,
    padding: PaddingValues = PaddingValues(16.dp),
    borderColor: Color = Palette.Neutral200,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = Color.White,
        border = BorderStroke(1.dp, borderColor),
        shadowElevation = 1.dp,
    ) {
        Column(Modifier.padding(padding), content = content)
    }
}

@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    busy: Boolean = false,
    height: Dp = 48.dp,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = modifier.height(height),
        shape = MaterialTheme.shapes.small,
        colors = ButtonDefaults.buttonColors(
            containerColor = Palette.Primary600,
            contentColor = Color.White,
            disabledContainerColor = Palette.Primary600.copy(alpha = 0.5f),
            disabledContentColor = Color.White,
        ),
        contentPadding = PaddingValues(horizontal = 20.dp),
    ) {
        ButtonContent(text, icon, busy)
    }
}

@Composable
fun SecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    iconTint: Color? = null,
    height: Dp = 48.dp,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(height),
        shape = MaterialTheme.shapes.small,
        border = BorderStroke(1.dp, Palette.Neutral200),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = Color.White,
            contentColor = Palette.Neutral900,
            disabledContentColor = Palette.Neutral400,
        ),
        contentPadding = PaddingValues(horizontal = 16.dp),
    ) {
        ButtonContent(text, icon, busy = false, iconTint = iconTint)
    }
}

/** Неприметное действие: «Отмена», «Удалить», ссылки внутри карточки. */
@Composable
fun GhostButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = Palette.Neutral700) {
    TextButton(onClick = onClick, modifier = modifier, shape = MaterialTheme.shapes.small) {
        Text(text, color = color, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun RowScope.ButtonContent(text: String, icon: ImageVector?, busy: Boolean, iconTint: Color? = null) {
    if (busy) {
        CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
        Spacer(Modifier.width(10.dp))
    } else if (icon != null) {
        Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp), tint = iconTint ?: androidx.compose.material3.LocalContentColor.current)
        Spacer(Modifier.width(10.dp))
    }
    Text(text, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
}

enum class Tone { Neutral, Info, Success, Warning, Danger }

private data class ToneColors(val border: Color, val background: Color, val title: Color, val body: Color)

private fun Tone.colors() = when (this) {
    Tone.Neutral -> ToneColors(Palette.Neutral200, Palette.Neutral50, Palette.Neutral900, Palette.Neutral600)
    Tone.Info -> ToneColors(Palette.Primary200, Palette.Primary50, Palette.Primary900, Palette.Primary900)
    Tone.Success -> ToneColors(Palette.Emerald200, Palette.Emerald50, Palette.Emerald900, Palette.Emerald800)
    Tone.Warning -> ToneColors(Palette.Amber200, Palette.Amber50, Palette.Amber900, Palette.Amber800)
    Tone.Danger -> ToneColors(Palette.Red200, Palette.Red50, Palette.Red900, Palette.Red800)
}

/**
 * Плашка состояния — как на сайте: `rounded-lg border bg-*-50 px-3 py-2.5`, заголовок
 * и пояснение под ним. Здесь живут все «что сейчас происходит» и «почему не вышло».
 */
@Composable
fun Notice(
    tone: Tone,
    title: String?,
    modifier: Modifier = Modifier,
    body: String? = null,
    content: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val c = tone.colors()
    Column(
        modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.small)
            .background(c.background)
            .border(1.dp, c.border, MaterialTheme.shapes.small)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (title != null) Text(title, color = c.title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium))
        if (body != null) Text(body, color = c.body, style = MaterialTheme.typography.bodySmall)
        content?.invoke(this)
    }
}

/** Полоса хода: `h-2 rounded-full`. Без процента — бегущая, для шага, о ходе которого мы не знаем. */
@Composable
fun ProgressLine(percent: Int?, color: Color, track: Color, modifier: Modifier = Modifier) {
    if (percent == null) {
        androidx.compose.material3.LinearProgressIndicator(
            modifier = modifier.fillMaxWidth().height(8.dp).clip(CircleShape),
            color = color, trackColor = track, gapSize = 0.dp,
        )
    } else {
        androidx.compose.material3.LinearProgressIndicator(
            progress = { percent.coerceIn(0, 100) / 100f },
            modifier = modifier.fillMaxWidth().height(8.dp).clip(CircleShape),
            color = color, trackColor = track, gapSize = 0.dp, drawStopIndicator = {},
        )
    }
}

/** Крупная цифра с подписью — плитка статистики дневника. */
@Composable
fun StatTile(label: String, value: String, modifier: Modifier = Modifier, sub: String? = null) {
    Surface(
        modifier = modifier,
        shape = MaterialTheme.shapes.medium,
        color = Color.White,
        border = BorderStroke(1.dp, Palette.Neutral200),
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(label, style = MaterialTheme.typography.bodySmall, color = Palette.Neutral500, maxLines = 2)
            Text(value, style = MaterialTheme.typography.headlineSmall, color = Palette.Neutral900)
            if (sub != null) Text(sub, style = MaterialTheme.typography.bodySmall, color = Palette.Neutral500, maxLines = 2)
        }
    }
}

@Composable
fun AppTopBar(
    title: String,
    onBack: (() -> Unit)? = null,
    backIcon: ImageVector = AppIcons.ArrowLeft,
    actions: @Composable RowScope.() -> Unit = {},
) {
    TopAppBar(
        title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium) },
        navigationIcon = {
            if (onBack != null) {
                IconButton(onClick = onBack) { Icon(backIcon, contentDescription = "Назад", tint = Palette.Neutral700) }
            }
        },
        actions = actions,
        colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White, scrolledContainerColor = Color.White),
    )
}

@Composable
fun LoadingBox(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(Modifier.size(28.dp), color = Palette.Primary600, strokeWidth = 2.5.dp)
    }
}

/** Пустое или ошибочное состояние: `border-dashed`, текст и действие для повтора. */
@Composable
fun EmptyState(
    title: String,
    modifier: Modifier = Modifier,
    body: String? = null,
    action: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(Color.White)
            .border(1.dp, Palette.Neutral300, MaterialTheme.shapes.medium)
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = Palette.Neutral900, textAlign = TextAlign.Center)
        if (body != null) {
            Spacer(Modifier.height(4.dp))
            Text(body, style = MaterialTheme.typography.bodyMedium, color = Palette.Neutral600, textAlign = TextAlign.Center)
        }
        if (action != null && onAction != null) {
            Spacer(Modifier.height(16.dp))
            SecondaryButton(action, onAction, height = 40.dp)
        }
    }
}

/** Значок приложения, как на странице входа сайта: кубок в синем скруглённом квадрате. */
@Composable
fun AppLogo(size: Dp = 64.dp) {
    Box(
        Modifier.size(size).clip(RoundedCornerShape(size / 4)).background(Palette.Primary600),
        contentAlignment = Alignment.Center,
    ) {
        Icon(AppIcons.Trophy, contentDescription = null, tint = Color.White, modifier = Modifier.size(size * 0.56f))
    }
}

/** Аватар по адресу с сайта; без адреса — первая буква имени на фирменном фоне. */
@Composable
fun Avatar(url: String?, name: String, size: Dp, modifier: Modifier = Modifier) {
    Box(modifier.size(size).clip(CircleShape).background(Palette.Primary600), contentAlignment = Alignment.Center) {
        Text(
            name.trim().take(1).uppercase().ifEmpty { "?" },
            color = Color.White,
            style = MaterialTheme.typography.titleMedium,
        )
        if (!url.isNullOrBlank()) {
            AsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(size).clip(CircleShape),
            )
        }
    }
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier = modifier, style = MaterialTheme.typography.labelMedium, color = Palette.Neutral700)
}

@Composable
fun Hint(text: String, modifier: Modifier = Modifier, color: Color = Palette.Neutral500) {
    Text(text, modifier = modifier, style = MaterialTheme.typography.bodySmall, color = color)
}

@Composable
fun Badge(text: String, background: Color = Palette.Neutral100, color: Color = Palette.Neutral700) {
    Text(
        text,
        modifier = Modifier.clip(CircleShape).background(background).padding(horizontal = 10.dp, vertical = 3.dp),
        style = MaterialTheme.typography.labelSmall,
        color = color,
    )
}

@Composable
fun SpacedRow(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, content = content)
}

/**
 * Поле формы, как на сайте: подпись над полем, рамка neutral-200, фокус — фирменным цветом,
 * ошибка — красной рамкой и строкой под полем.
 */
@Composable
fun FormField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    required: Boolean = false,
    optional: Boolean = false,
    error: String? = null,
    hint: String? = null,
    keyboard: androidx.compose.foundation.text.KeyboardOptions = androidx.compose.foundation.text.KeyboardOptions.Default,
    maxLength: Int? = null,
    singleLine: Boolean = true,
    enabled: Boolean = true,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, style = MaterialTheme.typography.labelLarge, color = Palette.Neutral900)
            if (required) Text(" *", style = MaterialTheme.typography.labelLarge, color = Palette.Red600)
            if (optional) Text("  необязательно", style = MaterialTheme.typography.bodySmall, color = Palette.Neutral400)
        }
        androidx.compose.material3.OutlinedTextField(
            value = value,
            onValueChange = { next -> onValueChange(if (maxLength != null) next.take(maxLength) else next) },
            modifier = Modifier.fillMaxWidth(),
            placeholder = placeholder?.let { { Text(it, color = Palette.Neutral400) } },
            singleLine = singleLine,
            isError = error != null,
            enabled = enabled,
            keyboardOptions = keyboard,
            shape = MaterialTheme.shapes.small,
            textStyle = MaterialTheme.typography.bodyLarge,
            colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Palette.Primary500,
                unfocusedBorderColor = Palette.Neutral200,
                errorBorderColor = Palette.Red300,
                focusedContainerColor = Color.White,
                unfocusedContainerColor = Color.White,
                errorContainerColor = Color.White,
                disabledContainerColor = Palette.Neutral100,
                cursorColor = Palette.Primary600,
            ),
        )
        when {
            error != null -> Text(error, style = MaterialTheme.typography.bodySmall, color = Palette.Red600)
            hint != null -> Text(hint, style = MaterialTheme.typography.bodySmall, color = Palette.Neutral500)
        }
    }
}
