package org.ananthan.notes.ui.stocks

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.RANGES
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.ui.common.wash

/** Ticker in a soft coloured square (logos would need another download per stock). */
@Composable
fun TickerBadge(symbol: String, size: Int = 40) {
    Box(Modifier.size(size.dp).clip(RoundedCornerShape(12.dp)).background(wash(null, symbol)), contentAlignment = Alignment.Center) {
        Text(symbol.substringBefore('.').take(4), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1)
    }
}

/** Row in the watchlist or holdings: badge, name, then [right] (price/day change or value/gain). */
@Composable
fun StockLine(symbol: String, name: String?, onClick: () -> Unit, middle: @Composable () -> Unit = {}, right: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        TickerBadge(symbol)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(symbol, style = MaterialTheme.typography.titleSmall, maxLines = 1)
            Text(name ?: "Waiting for its first price", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        middle()
        Column(horizontalAlignment = Alignment.End) { right() }
    }
}

@Composable
fun ChangeText(amount: Double?, percent: Double?, currency: String, modifier: Modifier = Modifier) {
    val v = amount ?: percent
    Text(listOfNotNull(amount?.let { money(it, sign = true, currency = currency) }, percent?.let { "(${pct(it)})" }).joinToString(" ").ifEmpty { "—" },
        style = MaterialTheme.typography.labelMedium, color = gainColor(v), modifier = modifier, maxLines = 1)
}

/** All seven ranges in one row of small pills; the chosen one is filled. */
@Composable
fun RangeChips(selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        RANGES.forEach { r ->
            val on = r == selected
            Box(Modifier.weight(1f).height(32.dp).clip(RoundedCornerShape(50))
                .background(if (on) MaterialTheme.colorScheme.primary else Color.Transparent)
                .selectable(on, role = Role.Tab) { onSelect(r) }, contentAlignment = Alignment.Center) {
                Text(r, style = MaterialTheme.typography.labelMedium, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (on) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
fun CurrencySwitch(value: String, onChange: (String) -> Unit) {
    SingleChoiceSegmentedButtonRow {
        listOf("CAD", "USD").forEachIndexed { i, c ->
            SegmentedButton(value == c, { onChange(c) }, SegmentedButtonDefaults.itemShape(i, 2), icon = {}) { Text(c, style = MaterialTheme.typography.labelMedium) }
        }
    }
}

/** Label over value, for stat grids. */
@Composable
fun Stat(label: String, value: String, modifier: Modifier = Modifier, color: Color? = null) {
    Column(modifier.padding(vertical = 6.dp)) {
        Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyLarge, color = color ?: MaterialTheme.colorScheme.onSurface, maxLines = 1)
    }
}

/** Two stats a row. */
@Composable
fun StatGrid(stats: List<Triple<String, String, Color?>>) {
    Column {
        stats.chunked(2).forEach { pair ->
            Row { pair.forEach { (l, v, c) -> Stat(l, v, Modifier.weight(1f), c) }; if (pair.size == 1) Spacer(Modifier.weight(1f)) }
        }
    }
}
