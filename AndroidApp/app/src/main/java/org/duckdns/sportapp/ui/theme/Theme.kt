package org.duckdns.sportapp.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Цвета сайта — палитра Tailwind из docs/design.md и tailwind.config.ts.
 *
 * Приложение — это тот же сайт, а не второй продукт, поэтому оттенки взяты один в один:
 * фирменный sky-600, нейтральная гамма для текста и рамок, зелёный, жёлтый и красный для
 * состояний. Тёмной темы у сайта нет — нет её и здесь.
 */
object Palette {
    val Neutral50 = Color(0xFFFAFAFA)
    val Neutral100 = Color(0xFFF5F5F5)
    val Neutral200 = Color(0xFFE5E5E5)
    val Neutral300 = Color(0xFFD4D4D4)
    val Neutral400 = Color(0xFFA3A3A3)
    val Neutral500 = Color(0xFF737373)
    val Neutral600 = Color(0xFF525252)
    val Neutral700 = Color(0xFF404040)
    val Neutral900 = Color(0xFF171717)

    val Primary50 = Color(0xFFF0F9FF)
    val Primary200 = Color(0xFFBAE6FD)
    val Primary500 = Color(0xFF0EA5E9)
    val Primary600 = Color(0xFF0284C7)
    val Primary700 = Color(0xFF0369A1)
    val Primary900 = Color(0xFF0C4A6E)

    val Emerald50 = Color(0xFFECFDF5)
    val Emerald200 = Color(0xFFA7F3D0)
    val Emerald600 = Color(0xFF059669)
    val Emerald700 = Color(0xFF047857)
    val Emerald800 = Color(0xFF065F46)
    val Emerald900 = Color(0xFF064E3B)

    val Amber50 = Color(0xFFFFFBEB)
    val Amber200 = Color(0xFFFDE68A)
    val Amber600 = Color(0xFFD97706)
    val Amber700 = Color(0xFFB45309)
    val Amber800 = Color(0xFF92400E)
    val Amber900 = Color(0xFF78350F)

    // Синие и красные — команды «Прогресса», как на сайте.
    val Blue500 = Color(0xFF3B82F6)
    val Blue600 = Color(0xFF2563EB)
    val Blue700 = Color(0xFF1D4ED8)
    val Red500 = Color(0xFFEF4444)

    // Отметки ленты: «лучший за неделю» и «новый личный рекорд».
    val Amber100 = Color(0xFFFEF3C7)
    val Emerald100 = Color(0xFFD1FAE5)

    val Red50 = Color(0xFFFEF2F2)
    val Red200 = Color(0xFFFECACA)
    val Red300 = Color(0xFFFCA5A5)
    val Red600 = Color(0xFFDC2626)
    val Red700 = Color(0xFFB91C1C)
    val Red800 = Color(0xFF991B1B)
    val Red900 = Color(0xFF7F1D1D)
}

private val Colors = lightColorScheme(
    primary = Palette.Primary600,
    onPrimary = Color.White,
    primaryContainer = Palette.Primary50,
    onPrimaryContainer = Palette.Primary900,
    secondary = Palette.Neutral700,
    onSecondary = Color.White,
    secondaryContainer = Palette.Neutral100,
    onSecondaryContainer = Palette.Neutral900,
    tertiary = Palette.Emerald600,
    onTertiary = Color.White,
    background = Palette.Neutral50,
    onBackground = Palette.Neutral900,
    surface = Color.White,
    onSurface = Palette.Neutral900,
    surfaceVariant = Palette.Neutral100,
    onSurfaceVariant = Palette.Neutral600,
    // Material подмешивает в поверхности оттенок фирменного цвета. На сайте карточки белые,
    // а фон страницы серый, — так же и здесь.
    surfaceTint = Color.Transparent,
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color.White,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White,
    surfaceContainerHighest = Palette.Neutral100,
    // Кнопка на тёмной плашке внизу экрана (снекбар) — фирменный голубой, а не сиреневый Material.
    inversePrimary = Palette.Primary200,
    outline = Palette.Neutral300,
    outlineVariant = Palette.Neutral200,
    error = Palette.Red600,
    onError = Color.White,
    errorContainer = Palette.Red50,
    onErrorContainer = Palette.Red800,
)

// Шрифт системный, как и на сайте: Tailwind берёт системный sans, на Android это Roboto.
private val Type = Typography(
    headlineSmall = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
)

// rounded-lg у кнопок и полей, rounded-xl у карточек.
private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

@Composable
fun SportTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Colors, typography = Type, shapes = AppShapes, content = content)
}
