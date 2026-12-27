package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.RANGES
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.common.ListRow
import org.ananthan.notes.ui.common.Segments
import org.ananthan.notes.ui.common.tileColors
import org.ananthan.notes.ui.theme.figures
import org.ananthan.notes.ui.theme.isDark

/** The ticker, on a colour of its own (logos would need another download per stock). */
@Composable
fun TickerBadge(symbol: String, size: Int = 38) {
    val dark = MaterialTheme.isDark
    val short = symbol.substringBefore('.').take(5)
    val c = remember(symbol, dark) { tileColors(symbol, null, dark) }
    Box(Modifier.size(size.dp).clip(RoundedCornerShape((size * 0.3f).dp)).background(c.behind).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        // The letters belong to the picture: they fill it whatever size the phone's text is
        val fit = with(LocalDensity.current) { (size * if (short.length > 4) 0.235f else if (short.length > 3) 0.28f else 0.31f).dp.toSp() }
        Text(short, color = c.ink, fontSize = fit, lineHeight = fit, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelSmall, maxLines = 1, softWrap = false)
    }
}

/** A stock in a list: badge, ticker over name, then [right] (price and change, or value and gain). */
@Composable
fun StockLine(symbol: String, name: String?, onClick: () -> Unit, middle: @Composable () -> Unit = {}, right: @Composable () -> Unit) =
    ListRow(symbol, onClick = onClick, line = name ?: "Waiting for its first price", height = 54.dp, lead = { TickerBadge(symbol) },
        end = {
            middle()
            Column(Modifier.padding(start = 12.dp).widthIn(min = 72.dp), horizontalAlignment = Alignment.End) { right() }
        })

/** An amount in a list, over a quieter line. */
@Composable
fun Amount(text: String, ink: Color = Color.Unspecified) = Text(text, style = MaterialTheme.typography.titleMedium.figures, color = ink, maxLines = 1)

/** How much something went up or down: "+$3.41 (+1.39%)". */
@Composable
fun ChangeText(amount: Double?, percent: Double?, currency: String, modifier: Modifier = Modifier) {
    Text(listOfNotNull(amount?.let { money(it, sign = true, currency = currency) }, percent?.let { "(${pct(it)})" }).joinToString(" ").ifEmpty { "—" },
        style = MaterialTheme.typography.labelMedium.figures, color = gainColor(amount ?: percent), modifier = modifier, maxLines = 1)
}

/** All seven ranges on one line; the chosen one is tinted. */
@Composable
fun RangeChips(selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().selectableGroup()) {
        RANGES.forEach { r ->
            val on = r == selected
            Box(Modifier.weight(1f).height(44.dp).selectable(on, interactionSource = null, indication = null, role = Role.Tab) { onSelect(r) }, contentAlignment = Alignment.Center) {
                Box(Modifier.fillMaxWidth().padding(horizontal = 2.dp).height(30.dp).clip(RoundedCornerShape(9.dp)).background(if (on) c.primaryContainer else Color.Transparent), contentAlignment = Alignment.Center) {
                    Text(r, style = MaterialTheme.typography.labelMedium, color = if (on) c.onPrimaryContainer else c.onSurfaceVariant, maxLines = 1)
                }
            }
        }
    }
}

@Composable
fun CurrencySwitch(value: String, onChange: (String) -> Unit) = Segments(listOf("CAD", "USD"), value, onChange, Modifier.width(116.dp), small = true) { it }

/** Name over number, for figures that stand together. */
@Composable
fun Stat(label: String, value: String, modifier: Modifier = Modifier, color: Color? = null) {
    Column(modifier.padding(vertical = 8.dp)) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.titleMedium.figures, color = color ?: MaterialTheme.colorScheme.onSurface)
    }
}

/** Two figures a line. */
@Composable
fun StatGrid(stats: List<Triple<String, String, Color?>>, modifier: Modifier = Modifier) {
    Column(modifier) {
        stats.chunked(2).forEachIndexed { i, pair ->
            if (i > 0) Line()
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { pair.forEach { (l, v, c) -> Stat(l, v, Modifier.weight(1f), c) }; if (pair.size == 1) Spacer(Modifier.weight(1f)) }
        }
    }
}
