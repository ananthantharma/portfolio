package org.ananthan.notes.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

/** Indigo + teal fallback palette, used when Material You colours are unavailable (Android < 12). */
val FallbackLight = lightColorScheme(
    primary = Color(0xFF4F46E5),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE0E7FF),
    onPrimaryContainer = Color(0xFF1E1B4B),
    secondary = Color(0xFF0D9488),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFCCFBF1),
    onSecondaryContainer = Color(0xFF042F2E),
    tertiary = Color(0xFFDB2777),
    background = Color(0xFFF7F7FB),
    surface = Color(0xFFF7F7FB),
    surfaceContainerLow = Color(0xFFF1F1F8),
    surfaceContainer = Color(0xFFEBEBF4),
    surfaceContainerHigh = Color(0xFFE4E4EF),
)

val FallbackDark = darkColorScheme(
    primary = Color(0xFFA5B4FC),
    onPrimary = Color(0xFF1E1B4B),
    primaryContainer = Color(0xFF3730A3),
    onPrimaryContainer = Color(0xFFE0E7FF),
    secondary = Color(0xFF5EEAD4),
    onSecondary = Color(0xFF042F2E),
    secondaryContainer = Color(0xFF115E59),
    onSecondaryContainer = Color(0xFFCCFBF1),
    tertiary = Color(0xFFF9A8D4),
    background = Color(0xFF121218),
    surface = Color(0xFF121218),
    surfaceContainerLow = Color(0xFF1A1A22),
    surfaceContainer = Color(0xFF1F1F28),
    surfaceContainerHigh = Color(0xFF282833),
)

/** Material You on Android 12+, the fixed palette before that. */
@Composable
fun notesColorScheme(dark: Boolean, sdk: Int = Build.VERSION.SDK_INT): ColorScheme {
    val context = LocalContext.current
    return when {
        sdk >= Build.VERSION_CODES.S && dark -> dynamicDarkColorScheme(context)
        sdk >= Build.VERSION_CODES.S -> dynamicLightColorScheme(context)
        dark -> FallbackDark
        else -> FallbackLight
    }
}

@Composable
fun NotesTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = notesColorScheme(dark), typography = NotesTypography, content = content)
}
