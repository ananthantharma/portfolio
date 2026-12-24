package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/** Gains in a calm green, losses in the theme's red. */
@Composable
fun gainColor(v: Double?): Color = when {
    v == null || v == 0.0 -> MaterialTheme.colorScheme.onSurfaceVariant
    v > 0 -> if (MaterialTheme.colorScheme.background.luminanceIsDark()) Color(0xFF8CC7A3) else Color(0xFF2F7D55)
    else -> MaterialTheme.colorScheme.error
}

private fun Color.luminanceIsDark() = (0.299 * red + 0.587 * green + 0.114 * blue) < 0.5

/** A tiny trend line for a list row. */
@Composable
fun Sparkline(values: List<Double>, modifier: Modifier = Modifier) {
    if (values.size < 2) { Box(modifier); return }
    val color = gainColor(values.last() - values.first())
    Canvas(modifier.semantics { contentDescription = "Last month's trend" }) {
        val lo = values.min(); val hi = values.max(); val span = (hi - lo).takeIf { it > 0 } ?: 1.0
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = size.width * i / (values.size - 1)
            val y = size.height * (1 - ((v - lo) / span)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, color, style = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/**
 * Line chart with a soft fill. Drag (or tap) to read a day's value; [second] draws a dashed line
 * (what you put in, on the portfolio chart). [format] writes a value.
 */
@Composable
fun LineChart(
    points: List<Pair<String, Double>>,
    format: (Double) -> String,
    modifier: Modifier = Modifier,
    second: List<Double>? = null,
    secondLabel: String? = null,
    height: Dp = 180.dp,
) {
    var pick by remember(points) { mutableStateOf<Int?>(null) }
    val color = gainColor(if (points.size > 1) points.last().second - points.first().second else 0.0)
    val muted = MaterialTheme.colorScheme.outline
    val grid = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
    Column(modifier.fillMaxWidth()) {
        val shown = pick?.let { points.getOrNull(it) } ?: points.lastOrNull()
        Text(
            shown?.let { (d, v) -> "${day(d)} · ${format(v)}" + (if (second != null && pick != null) "  ·  $secondLabel ${format(second[pick!!])}" else "") } ?: " ",
            style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (points.size < 2) {
            Box(Modifier.fillMaxWidth().height(height)) {
                Text("Not enough history for this range yet.", style = MaterialTheme.typography.bodySmall, color = muted, modifier = Modifier.padding(top = 40.dp))
            }
            return@Column
        }
        Canvas(Modifier.fillMaxWidth().height(height).padding(top = 8.dp)
            .semantics { contentDescription = "Chart from ${day(points.first().first)} to ${day(points.last().first)}" }
            .pointerInput(points) {
                fun at(x: Float) = ((x / size.width) * (points.size - 1)).toInt().coerceIn(0, points.size - 1)
                detectDragGestures(onDragEnd = { pick = null }, onDragCancel = { pick = null }) { change, _ -> pick = at(change.position.x) }
            }
            .pointerInput(points) { detectTapGestures(onPress = { o -> pick = ((o.x / size.width) * (points.size - 1)).toInt().coerceIn(0, points.size - 1); tryAwaitRelease(); pick = null }) },
        ) {
            val all = points.map { it.second } + second.orEmpty()
            val lo = all.min(); val hi = all.max(); val span = (hi - lo).takeIf { it > 0 } ?: 1.0
            fun x(i: Int) = size.width * i / (points.size - 1)
            fun y(v: Double) = size.height * (1 - ((v - lo) / span)).toFloat() * 0.92f + size.height * 0.04f
            for (k in 0..3) { val gy = size.height * k / 3; drawLine(grid, Offset(0f, gy), Offset(size.width, gy), 1f) }
            val line = Path(); val fill = Path()
            points.forEachIndexed { i, (_, v) -> if (i == 0) { line.moveTo(x(i), y(v)); fill.moveTo(x(i), size.height); fill.lineTo(x(i), y(v)) } else { line.lineTo(x(i), y(v)); fill.lineTo(x(i), y(v)) } }
            fill.lineTo(size.width, size.height); fill.close()
            drawPath(fill, Brush.verticalGradient(listOf(color.copy(alpha = 0.22f), color.copy(alpha = 0f))))
            if (second != null && second.size == points.size) {
                val s = Path(); second.forEachIndexed { i, v -> if (i == 0) s.moveTo(x(i), y(v)) else s.lineTo(x(i), y(v)) }
                drawPath(s, muted, style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f))))
            }
            drawPath(line, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            pick?.let { i ->
                drawLine(muted, Offset(x(i), 0f), Offset(x(i), size.height), 1.dp.toPx())
                drawCircle(color, 5.dp.toPx(), Offset(x(i), y(points[i].second)))
            }
        }
    }
}

/**
 * Total gain over time, around a zero line: above it is shaded green (up overall), below it red. Drag or
 * tap to read a day. [format] writes an amount.
 */
@Composable
fun GainChart(points: List<Pair<String, Double>>, format: (Double) -> String, modifier: Modifier = Modifier, height: Dp = 170.dp) {
    var pick by remember(points) { mutableStateOf<Int?>(null) }
    val up = gainColor(1.0); val down = gainColor(-1.0)
    val muted = MaterialTheme.colorScheme.outline
    val grid = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
    Column(modifier.fillMaxWidth()) {
        val shown = pick?.let { points.getOrNull(it) } ?: points.lastOrNull()
        Text(shown?.let { (d, v) -> "${day(d)} · ${if (v >= 0) "up" else "down"} ${format(kotlin.math.abs(v))}" } ?: " ",
            style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (points.size < 2) {
            Box(Modifier.fillMaxWidth().height(height)) {
                Text("Not enough history for this range yet.", style = MaterialTheme.typography.bodySmall, color = muted, modifier = Modifier.padding(top = 40.dp))
            }
            return@Column
        }
        Canvas(Modifier.fillMaxWidth().height(height).padding(top = 8.dp)
            .semantics { contentDescription = "Gain and loss from ${day(points.first().first)} to ${day(points.last().first)}" }
            .pointerInput(points) {
                fun at(x: Float) = ((x / size.width) * (points.size - 1)).toInt().coerceIn(0, points.size - 1)
                detectDragGestures(onDragEnd = { pick = null }, onDragCancel = { pick = null }) { change, _ -> pick = at(change.position.x) }
            }
            .pointerInput(points) { detectTapGestures(onPress = { o -> pick = ((o.x / size.width) * (points.size - 1)).toInt().coerceIn(0, points.size - 1); tryAwaitRelease(); pick = null }) },
        ) {
            val values = points.map { it.second }
            val lo = minOf(values.min(), 0.0); val hi = maxOf(values.max(), 0.0); val span = (hi - lo).takeIf { it > 0 } ?: 1.0
            fun x(i: Int) = size.width * i / (points.size - 1)
            fun y(v: Double) = size.height * (1 - ((v - lo) / span)).toFloat() * 0.92f + size.height * 0.04f
            val zero = y(0.0)
            for (k in 0..3) { val gy = size.height * k / 3; drawLine(grid, Offset(0f, gy), Offset(size.width, gy), 1f) }
            val line = Path(); val area = Path()
            values.forEachIndexed { i, v -> if (i == 0) { line.moveTo(x(i), y(v)); area.moveTo(x(i), zero); area.lineTo(x(i), y(v)) } else { line.lineTo(x(i), y(v)); area.lineTo(x(i), y(v)) } }
            area.lineTo(size.width, zero); area.close()
            // Green above the zero line, red below it
            clipRect(bottom = zero) { drawPath(area, up.copy(alpha = 0.22f)); drawPath(line, up, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)) }
            clipRect(top = zero) { drawPath(area, down.copy(alpha = 0.22f)); drawPath(line, down, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)) }
            drawLine(muted, Offset(0f, zero), Offset(size.width, zero), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 6f)))
            pick?.let { i ->
                drawLine(muted, Offset(x(i), 0f), Offset(x(i), size.height), 1.dp.toPx())
                drawCircle(if (values[i] >= 0) up else down, 5.dp.toPx(), Offset(x(i), y(values[i])))
            }
        }
    }
}

