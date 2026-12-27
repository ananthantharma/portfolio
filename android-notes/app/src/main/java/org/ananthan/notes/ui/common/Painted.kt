package org.ananthan.notes.ui.common

import androidx.compose.foundation.Canvas
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.lerp
import org.ananthan.notes.ui.theme.isDark
import kotlin.math.abs
import kotlin.random.Random

/** The painted scenes' own colours: morning green, and the paper and ink they are washed with. */
private val Meadow = Color(0xFF5F9A78)
private val Paper = Color(0xFFF1F5F0)
private val Ink = Color(0xFF1F3A2B)

/**
 * A soft painted landscape: pale sky, a hazy sun, and layered hills (some with pines),
 * all in shades of [tint]. The same [seed] always paints the same scene. Kept for the calm moments:
 * the sign-in page, an empty list, the voice sheet.
 */
@Composable
fun PaintedScene(seed: String, modifier: Modifier = Modifier, tint: Color = Meadow) {
    val rnd = remember(seed) { Scene.from(seed) }
    val dim = MaterialTheme.isDark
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
    val paper = Paper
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
        val color = lerp(lerp(tint, Color.White, 0.55f - 0.18f * i), lerp(tint, Ink, 0.35f), depth * 0.55f)
        val path = ridge(pts, w, h, baseY, amp)
        // Soft "bleed" edge, then the wash itself, lighter at the bottom
        translate(0f, -h * 0.012f) { drawPath(path, color.copy(alpha = 0.25f)) }
        drawPath(path, Brush.verticalGradient(listOf(color.copy(alpha = 0.92f), lerp(color, paper, 0.35f).copy(alpha = 0.9f)), baseY - amp, h))
        if (i == 2 && s.pines > 0) drawPines(pts, w, h, baseY, amp, lerp(color, Ink, 0.3f), s.pines)
        if (i in 0..1) drawRect(Brush.verticalGradient(listOf(Color.Transparent, Color.White.copy(alpha = s.mist), Color.Transparent), baseY - amp * 0.2f, baseY + h * 0.12f))
    }
    // Paper grain
    s.specks.forEach { (x, y, a) -> drawCircle(Ink.copy(alpha = 0.025f + a * 0.03f), 0.6f + a * 1.2f, Offset(x * w, y * h)) }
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
