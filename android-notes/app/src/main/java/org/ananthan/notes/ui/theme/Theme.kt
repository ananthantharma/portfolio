package org.ananthan.notes.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/** The website's notes page on a phone: white pages in a soft green frame, one deep green accent. */
val LightColors = lightColorScheme(
    primary = Color(0xFF2C5F43),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE1EBE3),
    onPrimaryContainer = Color(0xFF1C4230),
    secondary = Color(0xFF3D6650),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE8F1EA),
    onSecondaryContainer = Color(0xFF1C4230),
    tertiary = Color(0xFF8A5300),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFDF2DC),
    onTertiaryContainer = Color(0xFF6B4100),
    background = Color(0xFFF3F6F3),
    onBackground = Color(0xFF17201A),
    surface = Color.White,
    onSurface = Color(0xFF17201A),
    surfaceVariant = Color(0xFFEFF3EF),
    onSurfaceVariant = Color(0xFF505B53),
    surfaceTint = Color.White,
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFF7FAF7),
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White,
    surfaceContainerHighest = Color(0xFFE6ECE7),
    outline = Color(0xFF5E6961),
    outlineVariant = Color(0xFFE4E9E4),
    error = Color(0xFFB42318),
    onError = Color.White,
    errorContainer = Color(0xFFFDECEB),
    onErrorContainer = Color(0xFF8E1B12),
    inverseSurface = Color(0xFF1C2620),
    inverseOnSurface = Color(0xFFF1F5F2),
    inversePrimary = Color(0xFF9FD3B3),
    scrim = Color(0xFF0C140F),
)

/** The same page at night: green-black, not grey. */
val DarkColors = darkColorScheme(
    primary = Color(0xFF93CDA8),
    onPrimary = Color(0xFF0D2B1B),
    primaryContainer = Color(0xFF24402F),
    onPrimaryContainer = Color(0xFFD2EADB),
    secondary = Color(0xFFA9C9B5),
    onSecondary = Color(0xFF12291C),
    secondaryContainer = Color(0xFF21342A),
    onSecondaryContainer = Color(0xFFD2EADB),
    tertiary = Color(0xFFE5B466),
    onTertiary = Color(0xFF3A2600),
    tertiaryContainer = Color(0xFF3D2F14),
    onTertiaryContainer = Color(0xFFF6DDAF),
    background = Color(0xFF0E1310),
    onBackground = Color(0xFFE7EDE8),
    surface = Color(0xFF151B17),
    onSurface = Color(0xFFE7EDE8),
    surfaceVariant = Color(0xFF1F2721),
    onSurfaceVariant = Color(0xFFABB6AE),
    surfaceTint = Color(0xFF151B17),
    surfaceContainerLowest = Color(0xFF1A211C),
    surfaceContainerLow = Color(0xFF1A211C),
    surfaceContainer = Color(0xFF1F2721),
    surfaceContainerHigh = Color(0xFF1F2721),
    surfaceContainerHighest = Color(0xFF2C362F),
    outline = Color(0xFF8F9C93),
    outlineVariant = Color(0xFF28312B),
    error = Color(0xFFF4A095),
    onError = Color(0xFF4A0F08),
    errorContainer = Color(0xFF452019),
    onErrorContainer = Color(0xFFFAD5CF),
    inverseSurface = Color(0xFFE7EDE8),
    inverseOnSurface = Color(0xFF17201A),
    inversePrimary = Color(0xFF2C5F43),
    scrim = Color.Black,
)

/** Colours that mean something of their own, next to Material's roles. The website uses the same ones. */
@Immutable
class Tones(
    /** Borders of fields, buttons and chips. */
    val edge: Color,
    /** Gains, paid, saved. */
    val up: Color,
    val upSoft: Color,
    /** Pending, soon. */
    val due: Color,
    val dueSoft: Color,
    val star: Color,
    val high: Color,
    val medium: Color,
    val low: Color,
    val info: Color,
    val infoSoft: Color,
)

val LightTones = Tones(
    edge = Color(0xFFD3DAD4),
    up = Color(0xFF26734A), upSoft = Color(0xFFE4F2E9),
    due = Color(0xFF8A5300), dueSoft = Color(0xFFFDF2DC),
    star = Color(0xFFC27C0E),
    high = Color(0xFFCF3A2C), medium = Color(0xFFB26F08), low = Color(0xFF356DBB),
    info = Color(0xFF2458A6), infoSoft = Color(0xFFE9F0FB),
)

val DarkTones = Tones(
    edge = Color(0xFF364039),
    up = Color(0xFF8CCBA4), upSoft = Color(0xFF1F3A2A),
    due = Color(0xFFE5B466), dueSoft = Color(0xFF3A2D14),
    star = Color(0xFFE9B44C),
    high = Color(0xFFF08A7D), medium = Color(0xFFE0A84E), low = Color(0xFF8DB7EE),
    info = Color(0xFF9DBEF0), infoSoft = Color(0xFF1D2C44),
)

private val LocalTones = staticCompositionLocalOf { LightTones }
private val LocalIsDark = staticCompositionLocalOf { false }

val MaterialTheme.tones: Tones @Composable get() = LocalTones.current
val MaterialTheme.isDark: Boolean @Composable get() = LocalIsDark.current

val NotesShapes = Shapes(
    extraSmall = RoundedCornerShape(12.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(22.dp),
)

/** The same palette on every phone (Android's wallpaper colours are not used). */
fun notesColors(dark: Boolean): ColorScheme = if (dark) DarkColors else LightColors

@Composable
fun NotesTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val colors = notesColors(dark)
    // The ink for words that don't stand on a Surface: without it they are black, also in the dark
    CompositionLocalProvider(LocalTones provides if (dark) DarkTones else LightTones, LocalIsDark provides dark, LocalContentColor provides colors.onSurface) {
        MaterialTheme(colorScheme = colors, typography = NotesTypography, shapes = NotesShapes, content = content)
    }
}
