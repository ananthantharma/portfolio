package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.num
import org.ananthan.notes.ui.common.dayText
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.tones

/** Green for a gain, red for a loss; the sign beside it says the same. */
@Composable
fun gainColor(v: Double?): Color = when {
    v == null || v == 0.0 -> MaterialTheme.colorScheme.onSurfaceVariant
    v > 0 -> MaterialTheme.tones.up
    else -> MaterialTheme.colorScheme.error
}

/** A tiny trend line for a list row. */
@Composable
fun Sparkline(values: List<Double>, modifier: Modifier = Modifier) {
    if (values.size < 2) { Box(modifier); return }
    val color = gainColor(values.last() - values.first())
    Canvas(modifier.semantics { contentDescription = "Last month's trend" }) {
        val lo = values.min(); val span = (values.max() - lo).takeIf { it > 0 } ?: 1.0
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = size.width * i / (values.size - 1)
            val y = size.height * (1 - ((v - lo) / span)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, color, style = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** One to four clean numbers from [lo] to [hi], for the lines behind a chart. */
internal fun chartTicks(lo: Double, hi: Double): List<Double> {
    val span = hi - lo
    if (!(span > 0)) return listOf(lo)
    val size = 10.0.pow(floor(log10(span)) - 1)
    // The closest lines that are still no more than four
    return listOf(1.0, 2.0, 2.5, 5.0, 10.0, 20.0, 25.0, 50.0, 100.0).firstNotNullOf { m ->
        val step = m * size
        (ceil(lo / step - 1e-9).toLong()..floor(hi / step + 1e-9).toLong()).takeIf { it.count() <= 4 }?.map { it * step }
    }
}

/** An amount beside a chart whose largest is [top]: "$2,500", or in thousands once the chart reaches ten of them. */
internal fun axisMoney(v: Double, top: Double, currency: String): String {
    val a = abs(v)
    val body = when {
        top >= 1e6 -> num(a / 1e6) + if (a == 0.0) "" else "M"
        top >= 10_000 -> num(a / 1000, 1) + if (a == 0.0) "" else "K"
        a % 1.0 == 0.0 -> String.format(Locale.US, "%,.0f", a)
        else -> String.format(Locale.US, "%,.2f", a)
    }
    return (if (v < 0) "−" else "") + (if (currency == "CAD") "C$" else "$") + body
}

/** What something was worth, day by day. [second] is a dashed line to compare with, called [secondLabel]. */
@Composable
fun LineChart(points: List<Pair<String, Double>>, currency: String, modifier: Modifier = Modifier, second: List<Double>? = null, secondLabel: String = "", height: Dp = 180.dp) {
    val ink = gainColor(if (points.size > 1) points.last().second - points.first().second else 0.0)
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val other = second?.takeIf { it.size == points.size }
    DayChart(points, other, currency, height, modifier, dot = { ink },
        reading = { i ->
            Reading(money(points[i].second, currency = currency), ink.takeIf { other != null })
            if (other != null) Reading("$secondLabel ${money(other[i], currency = currency)}", muted, dashed = true)
        }) { x, y ->
        drawPath(pathOf(points.map { it.second }, x, y, size.height), Brush.verticalGradient(listOf(ink.copy(alpha = 0.16f), ink.copy(alpha = 0.02f))))
        if (other != null) drawPath(pathOf(other, x, y), muted, style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))))
        drawPath(pathOf(points.map { it.second }, x, y), ink, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** "up C$12.30", "down C$4.00", "no change". */
internal fun gainWords(v: Double, currency: String) = if (abs(v) < 0.005) "no change" else (if (v > 0) "up " else "down ") + money(abs(v), currency = currency)

/** Total gain day by day around a line at zero: above it you are up, below it down. */
@Composable
fun GainChart(points: List<Pair<String, Double>>, currency: String, modifier: Modifier = Modifier, height: Dp = 180.dp) {
    val up = gainColor(1.0); val down = gainColor(-1.0)
    val rule = MaterialTheme.colorScheme.onSurfaceVariant
    val values = points.map { it.second }
    DayChart(points, listOf(0.0), currency, height, modifier, dot = { if (values[it] >= 0) up else down },
        reading = { i -> Reading(gainWords(values[i], currency)) }) { x, y ->
        val zero = y(0.0)
        val area = pathOf(values, x, y, zero); val line = pathOf(values, x, y)
        val stroke = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        clipRect(bottom = zero) { drawPath(area, up.copy(alpha = 0.14f)); drawPath(line, up, style = stroke) }
        clipRect(top = zero) { drawPath(area, down.copy(alpha = 0.14f)); drawPath(line, down, style = stroke) }
        drawLine(rule, Offset(0f, zero), Offset(size.width, zero), 1.dp.toPx())
    }
}

/** The line through [values]; with a [floor] it is closed down to there, to be filled. */
private fun pathOf(values: List<Double>, x: (Int) -> Float, y: (Double) -> Float, floor: Float? = null) = Path().apply {
    if (floor != null) moveTo(x(0), floor)
    values.forEachIndexed { i, v -> if (i == 0 && floor == null) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) }
    if (floor != null) { lineTo(x(values.lastIndex), floor); close() }
}

/**
 * The frame both charts stand in: amounts at the side, the first and last day under it, and over it the
 * day you point at (drag sideways or press), or the last one. [also] are values that must fit too.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayChart(points: List<Pair<String, Double>>, also: List<Double>?, currency: String, height: Dp, modifier: Modifier, dot: (Int) -> Color,
    reading: @Composable (Int) -> Unit, draw: DrawScope.(x: (Int) -> Float, y: (Double) -> Float) -> Unit) {
    val c = MaterialTheme.colorScheme
    if (points.size < 2) {
        Box(modifier.fillMaxWidth().height(height + 40.dp), contentAlignment = Alignment.Center) { Text("Not enough history for this range yet.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant) }
        return
    }
    var pick by remember(points) { mutableStateOf<Int?>(null) }
    val all = remember(points, also) { points.map { it.second } + also.orEmpty() }
    val lo = all.min(); val hi = all.max()
    val ticks = remember(lo, hi) { chartTicks(lo, hi) }
    val measure = rememberTextMeasurer()
    val small = MaterialTheme.typography.labelSmall.figures.copy(color = c.outline)
    val texts = remember(ticks, currency, small, measure) { ticks.map { measure.measure(axisMoney(it, maxOf(abs(lo), abs(hi)), currency), small) } }
    val grid = c.outlineVariant; val ring = c.surface; val rule = c.outline
    Column(modifier.fillMaxWidth()) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            val i = pick ?: points.lastIndex
            Text(dayText(points[i].first), style = MaterialTheme.typography.labelMedium.figures, color = c.onSurfaceVariant)
            reading(i)
        }
        val words = "From ${dayText(points.first().first)}, ${money(points.first().second, currency = currency)}, to ${dayText(points.last().first)}, ${money(points.last().second, currency = currency)}"
        val gutter = with(LocalDensity.current) { texts.maxOf { it.size.width }.toDp() } + 8.dp
        Box(Modifier.fillMaxWidth().height(height).padding(top = 10.dp).semantics { contentDescription = words }) {
            Canvas(Modifier.fillMaxSize()) {
                val room = size.height * 0.92f
                ticks.forEachIndexed { k, v ->
                    val at = levelOf(v, lo, hi, size.height)
                    drawLine(grid, Offset(0f, at), Offset(size.width - gutter.toPx(), at), 1.dp.toPx())
                    val t = texts[k]
                    drawText(t, topLeft = Offset(size.width - t.size.width, (at - t.size.height / 2f).coerceIn(0f, maxOf(room, size.height - t.size.height))))
                }
            }
            Canvas(Modifier.fillMaxSize().padding(end = gutter)
                .pointerInput(points) {
                    val at = { x: Float -> ((x / size.width) * (points.size - 1)).roundToInt().coerceIn(0, points.size - 1) }
                    // Only sideways: up and down still scrolls the page
                    detectHorizontalDragGestures(onDragStart = { pick = at(it.x) }, onDragEnd = { pick = null }, onDragCancel = { pick = null }) { change, _ -> pick = at(change.position.x) }
                }
                .pointerInput(points) {
                    detectTapGestures(onPress = { o -> pick = ((o.x / size.width) * (points.size - 1)).roundToInt().coerceIn(0, points.size - 1); tryAwaitRelease(); pick = null })
                }) {
                val x = { i: Int -> size.width * i / (points.size - 1) }
                val y = { v: Double -> levelOf(v, lo, hi, size.height) }
                draw(x, y)
                val i = pick ?: points.lastIndex
                val here = Offset(x(i), y(points[i].second))
                if (pick != null) drawLine(rule, Offset(here.x, 0f), Offset(here.x, size.height), 1.dp.toPx())
                drawCircle(ring, 6.dp.toPx(), here)
                drawCircle(dot(i), 4.dp.toPx(), here)
            }
        }
        Row(Modifier.fillMaxWidth().padding(end = gutter, top = 4.dp)) {
            Text(dayText(points.first().first), style = small, modifier = Modifier.weight(1f))
            Text(dayText(points.last().first), style = small)
        }
    }
}

/** How far down [v] stands, with a little air above the highest and under the lowest; in the middle when nothing ever changed. */
internal fun levelOf(v: Double, lo: Double, hi: Double, height: Float): Float =
    if (hi > lo) height * (0.04f + 0.92f * (1 - ((v - lo) / (hi - lo))).toFloat()) else height / 2

/** A value of the day you point at, with the line it belongs to when there are two. */
@Composable
private fun Reading(text: String, line: Color? = null, dashed: Boolean = false) = Row(verticalAlignment = Alignment.CenterVertically) {
    if (line != null) Canvas(Modifier.padding(end = 5.dp).size(width = 14.dp, height = 2.dp)) {
        drawLine(line, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), 2.dp.toPx(), pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx())) else null)
    }
    Text(text, style = MaterialTheme.typography.labelMedium.figures, color = MaterialTheme.colorScheme.onSurface)
}
