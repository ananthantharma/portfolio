package org.ananthan.notes.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** Named colours of the calm "paper" look, for art and accents beyond Material roles. */
object Paper {
    val Cream = Color(0xFFF6EFE6)
    val Terracotta = Color(0xFFC8664F)
    val Coral = Color(0xFFE3876F)
    val Sage = Color(0xFF7E9F92)
    val Sand = Color(0xFFD5B483)
    val Mist = Color(0xFF8FA9BE)
    val Ink = Color(0xFF3F3A36)
    val Stone = Color(0xFF8B827A)
    /** Soft colours used for art when a notebook has no colour of its own. */
    val washes = listOf(Color(0xFFD98C7A), Color(0xFF8FB3A8), Color(0xFF7E9DC0), Color(0xFFD7B27E), Color(0xFFB49AC4), Color(0xFF9DB48A))
}

/** Warm cream paper, white cards, terracotta accent. */
val PaperLight = lightColorScheme(
    primary = Color(0xFFB4533D),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF7DDD3),
    onPrimaryContainer = Color(0xFF4A1C10),
    secondary = Color(0xFF4F7568),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFDCE9E2),
    onSecondaryContainer = Color(0xFF173329),
    tertiary = Color(0xFF8A6A35),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFF1E2C6),
    onTertiaryContainer = Color(0xFF2E2108),
    background = Paper.Cream,
    onBackground = Color(0xFF2F2A26),
    surface = Paper.Cream,
    onSurface = Color(0xFF2F2A26),
    surfaceVariant = Color(0xFFECE2D6),
    onSurfaceVariant = Color(0xFF625951),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFFFFCF8),
    surfaceContainer = Color(0xFFF1E9DE),
    surfaceContainerHigh = Color(0xFFEDE4D8),
    surfaceContainerHighest = Color(0xFFE6DCCE),
    outline = Color(0xFF9C9188),
    outlineVariant = Color(0xFFE3D9CD),
    error = Color(0xFFB3261E),
    errorContainer = Color(0xFFF9DEDA),
    onErrorContainer = Color(0xFF410E0B),
)

/** Warm charcoal evening version. */
val PaperDark = darkColorScheme(
    primary = Color(0xFFEFA48F),
    onPrimary = Color(0xFF4A1C10),
    primaryContainer = Color(0xFF6E3324),
    onPrimaryContainer = Color(0xFFFFDBD0),
    secondary = Color(0xFFA6CBBC),
    onSecondary = Color(0xFF12302A),
    secondaryContainer = Color(0xFF2E4A40),
    onSecondaryContainer = Color(0xFFDCE9E2),
    tertiary = Color(0xFFE2C38D),
    onTertiary = Color(0xFF3A2A0C),
    tertiaryContainer = Color(0xFF574420),
    onTertiaryContainer = Color(0xFFF1E2C6),
    background = Color(0xFF1C1916),
    onBackground = Color(0xFFEDE5DC),
    surface = Color(0xFF1C1916),
    onSurface = Color(0xFFEDE5DC),
    surfaceVariant = Color(0xFF3A342E),
    onSurfaceVariant = Color(0xFFCFC4B8),
    surfaceContainerLowest = Color(0xFF26221E),
    surfaceContainerLow = Color(0xFF29241F),
    surfaceContainer = Color(0xFF2E2924),
    surfaceContainerHigh = Color(0xFF38322C),
    surfaceContainerHighest = Color(0xFF433C35),
    outline = Color(0xFF9A8F85),
    outlineVariant = Color(0xFF4A423B),
    errorContainer = Color(0xFF8C1D18),
    onErrorContainer = Color(0xFFF9DEDA),
)

/** The same palette on every phone (Android's wallpaper colours are not used). */
fun paperScheme(dark: Boolean): ColorScheme = if (dark) PaperDark else PaperLight

@Composable
fun NotesTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = paperScheme(dark), typography = NotesTypography, content = content)
}
