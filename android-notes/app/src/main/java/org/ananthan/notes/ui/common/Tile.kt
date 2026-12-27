package org.ananthan.notes.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.colorspace.ColorSpaces
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.ananthan.notes.ui.theme.DarkColors
import org.ananthan.notes.ui.theme.LightColors
import org.ananthan.notes.ui.theme.isDark
import kotlin.math.hypot

private val HUES = listOf(148f, 212f, 28f, 262f, 340f, 186f, 48f, 236f, 168f, 300f, 96f, 200f)

/** A steady hue for something without a colour of its own, picked from its name exactly as the website does. */
fun hueOf(name: String): Float = HUES[name.sumOf { it.code } % HUES.size]

/** "Ann Lee" is AL, "Projects" is PR. */
fun initials(name: String): String {
    val words = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    return (if (words.size > 1) "${words[0].first()}${words[1].first()}" else name.trim().take(2)).ifEmpty { "?" }.uppercase()
}

@Immutable
data class TileColors(val behind: Color, val ink: Color)

/** A soft wash of [color] (or the name's own hue) with letters that can be read on it, however light the colour is. */
fun tileColors(name: String, color: Color?, dark: Boolean): TileColors {
    val tint = color ?: Color.hsl(hueOf(name), 0.38f, 0.36f)
    val page = if (dark) DarkColors.surface else LightColors.surface
    val behind = tint.copy(alpha = if (dark) 0.26f else 0.15f).compositeOver(page)
    val lab = tint.convert(ColorSpaces.Oklab)
    val chroma = hypot(lab.component2(), lab.component3())
    val most = if (dark) 0.10f else 0.15f
    val less = if (chroma > most) most / chroma else 1f
    val light = if (dark) maxOf(lab.component1(), 0.83f) else minOf(lab.component1(), 0.46f)
    return TileColors(behind, Color(light, lab.component2() * less, lab.component3() * less, 1f, ColorSpaces.Oklab).convert(ColorSpaces.Srgb))
}

/**
 * The square in front of a notebook or a link: its icon, or its letters, tinted with its colour.
 * People are [round].
 */
@Composable
fun Tile(name: String, modifier: Modifier = Modifier, size: Dp = 30.dp, color: Color? = null, icon: ImageVector? = null, round: Boolean = false) {
    val dark = MaterialTheme.isDark
    val c = remember(name, color, dark) { tileColors(name, color, dark) }
    Box(
        modifier.size(size).clip(if (round) CircleShape else RoundedCornerShape(size * 0.3f)).background(c.behind).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(size * 0.6f), tint = c.ink)
        else Text(initials(name), color = c.ink, fontSize = (size.value * 0.38f).sp, lineHeight = (size.value * 0.5f).sp, fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.labelMedium, maxLines = 1, softWrap = false)
    }
}
