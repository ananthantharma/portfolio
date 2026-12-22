package org.ananthan.notes.ui.common

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.ui.theme.Paper
import kotlin.math.abs
import kotlin.random.Random

/** A notebook/section colour softened into a watercolour wash; a pleasant default when none is set. */
fun wash(color: Color?, key: String): Color {
    val c = color ?: Paper.washes[Math.floorMod(key.hashCode(), Paper.washes.size)]
    val grey = Color(c.luminance(), c.luminance(), c.luminance())
    return lerp(lerp(c, grey, 0.35f), Paper.Cream, 0.14f)
}

/**
 * A soft painted landscape: pale sky, a hazy sun, and layered hills (some with pines),
 * all in shades of [tint]. The same [seed] always paints the same scene.
 */
@Composable
fun PaintedScene(seed: String, tint: Color, modifier: Modifier = Modifier) {
    val rnd = remember(seed) { Scene.from(seed) }
    val dim = MaterialTheme.colorScheme.background.luminance() < 0.3f
    Canvas(modifier) {
        drawScene(rnd, tint)
        if (dim) drawRect(Color.Black.copy(alpha = 0.18f)) // gentler at night
    }
}

private class Scene(
    val sunX: Float, val sunY: Float, val sunR: Float,
    val layers: List<List<Float>>, val pines: Int, val mist: Float,
    val specks: List<Triple<Float, Float, Float>>,
) {
    companion object {
        fun from(seed: String): Scene {
            val r = Random(seed.hashCode())
            val layers = List(4) { List(8) { r.nextFloat() } }
            return Scene(
                sunX = 0.25f + r.nextFloat() * 0.5f, sunY = 0.18f + r.nextFloat() * 0.14f, sunR = 0.09f + r.nextFloat() * 0.06f,
                layers = layers, pines = abs(seed.hashCode()) % 3, mist = 0.18f + r.nextFloat() * 0.15f,
                specks = List(140) { Triple(r.nextFloat(), r.nextFloat(), r.nextFloat()) },
            )
        }
    }
}

private fun DrawScope.drawScene(s: Scene, tint: Color) {
    val w = size.width
    val h = size.height
    val paper = Paper.Cream
    // Sky
    drawRect(Brush.verticalGradient(listOf(lerp(tint, Color.White, 0.78f), lerp(tint, paper, 0.55f)), 0f, h * 0.7f))
    // Hazy sun
    val sun = Offset(w * s.sunX, h * s.sunY)
    val sunR = w * s.sunR * 1.6f
    drawCircle(Brush.radialGradient(listOf(lerp(tint, Color.White, 0.55f).copy(alpha = 0.9f), Color.Transparent), sun, sunR * 1.6f), sunR * 1.6f, sun)
    drawCircle(lerp(tint, Color.White, 0.5f).copy(alpha = 0.32f), sunR * 0.55f, sun)

    s.layers.forEachIndexed { i, pts ->
        val depth = i / 3f // 0 far … 1 near
        val baseY = h * (0.42f + 0.15f * i)
        val amp = h * (0.07f + 0.03f * (3 - i))
        val color = lerp(lerp(tint, Color.White, 0.55f - 0.18f * i), lerp(tint, Paper.Ink, 0.35f), depth * 0.55f)
        val path = ridge(pts, w, h, baseY, amp)
        // Soft "bleed" edge, then the wash itself, lighter at the bottom
        translate(0f, -h * 0.012f) { drawPath(path, color.copy(alpha = 0.25f)) }
        drawPath(path, Brush.verticalGradient(listOf(color.copy(alpha = 0.92f), lerp(color, paper, 0.35f).copy(alpha = 0.9f)), baseY - amp, h))
        if (i == 2 && s.pines > 0) drawPines(pts, w, h, baseY, amp, lerp(color, Paper.Ink, 0.3f), s.pines)
        if (i in 0..1) drawRect(Brush.verticalGradient(listOf(Color.Transparent, Color.White.copy(alpha = s.mist), Color.Transparent), baseY - amp * 0.2f, baseY + h * 0.12f))
    }
    // Paper grain
    s.specks.forEach { (x, y, a) -> drawCircle(Paper.Ink.copy(alpha = 0.025f + a * 0.03f), 0.6f + a * 1.2f, Offset(x * w, y * h)) }
}

private fun ridgeY(pts: List<Float>, w: Float, x: Float, baseY: Float, amp: Float): Float {
    val step = w / (pts.size - 1)
    val i = (x / step).toInt().coerceIn(0, pts.size - 2)
    val t = (x - i * step) / step
    val k = (1 - kotlin.math.cos(t * Math.PI).toFloat()) / 2
    return baseY - amp * (pts[i] * (1 - k) + pts[i + 1] * k)
}

private fun ridge(pts: List<Float>, w: Float, h: Float, baseY: Float, amp: Float): Path = Path().apply {
    moveTo(0f, h)
    var x = 0f
    while (x <= w) { lineTo(x, ridgeY(pts, w, x, baseY, amp)); x += w / 48f }
    lineTo(w, ridgeY(pts, w, w, baseY, amp))
    lineTo(w, h); close()
}

private fun DrawScope.drawPines(pts: List<Float>, w: Float, h: Float, baseY: Float, amp: Float, color: Color, kind: Int) {
    val count = if (kind == 1) 9 else 16
    for (n in 0 until count) {
        val x = w * (n + 0.5f) / count + (if (n % 2 == 0) w * 0.012f else -w * 0.01f)
        val y = ridgeY(pts, w, x, baseY, amp) + h * 0.02f
        val th = h * (0.06f + 0.035f * ((n * 7) % 5) / 4f)
        val tw = th * 0.32f
        drawPath(Path().apply { moveTo(x, y - th); lineTo(x - tw, y); lineTo(x + tw, y); close() }, color.copy(alpha = 0.8f))
    }
}

private inline fun DrawScope.translate(x: Float, y: Float, block: DrawScope.() -> Unit) =
    drawContext.transform.let { it.translate(x, y); block(); it.translate(-x, -y) }

/** A tall painted card with its name in white at the bottom, as on the reference design. */
@Composable
fun PaintedCard(title: String, seed: String, tint: Color, onClick: () -> Unit, modifier: Modifier = Modifier, subtitle: String? = null) {
    Surface(onClick = onClick, shape = RoundedCornerShape(14.dp), modifier = modifier.fillMaxWidth().aspectRatio(0.74f), shadowElevation = 1.dp) {
        Box {
            PaintedScene(seed, tint, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.55f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.32f))))
            Column(Modifier.align(Alignment.BottomStart).padding(10.dp)) {
                Text(title, color = Color.White, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (subtitle != null) Text(subtitle, color = Color.White.copy(alpha = 0.85f), style = MaterialTheme.typography.labelSmall, maxLines = 1)
            }
        }
    }
}

/**
 * A compact list row: a small painted thumbnail, the name and a detail line.
 * Use inside [RowGroup] so rows share one white card.
 */
@Composable
fun PaintedRow(title: String, seed: String, tint: Color, onClick: () -> Unit, subtitle: String? = null) {
    androidx.compose.foundation.layout.Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp))) { PaintedScene(seed, tint, Modifier.fillMaxSize()) }
        androidx.compose.foundation.layout.Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle != null) Text(subtitle.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.outline, maxLines = 1)
        }
        androidx.compose.material3.Icon(androidx.compose.material.icons.Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = MaterialTheme.colorScheme.outline)
    }
}

/** A white rounded card holding rows separated by hairlines. */
@Composable
fun <T> RowGroup(items: List<T>, modifier: Modifier = Modifier, row: @Composable (T) -> Unit) {
    Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)), modifier = modifier.fillMaxWidth()) {
        Column {
            items.forEachIndexed { i, item ->
                if (i > 0) androidx.compose.material3.HorizontalDivider(Modifier.padding(start = 72.dp), color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
                row(item)
            }
        }
    }
}

