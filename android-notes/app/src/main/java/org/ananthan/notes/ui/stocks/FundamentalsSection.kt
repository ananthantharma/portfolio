package org.ananthan.notes.ui.stocks

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.floor
import org.ananthan.notes.stocks.FinancialYear
import org.ananthan.notes.stocks.FundKind
import org.ananthan.notes.stocks.PriceTarget
import org.ananthan.notes.stocks.TargetView
import org.ananthan.notes.stocks.currencyInWords
import org.ananthan.notes.stocks.financialsTable
import org.ananthan.notes.stocks.fundGroups
import org.ananthan.notes.stocks.fundValue
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.stocks.tableAmount
import org.ananthan.notes.stocks.targetView
import org.ananthan.notes.ui.common.Line
import org.ananthan.notes.ui.theme.figures

/**
 * The website's Fundamentals section: analyst price target, valuation, profitability, growth,
 * financial health, per-share, dividends, ownership, and yearly financials.
 * Each group folds, so the page stays short; the first two start open.
 */
@Composable
fun Fundamentals(fund: Map<String, Double>, financials: List<FinancialYear>, target: PriceTarget?, price: Double?, currency: String, fundCurrency: String) {
    val groups = fundGroups(fund)
    val t = targetView(target, price)
    val c = MaterialTheme.colorScheme
    if (groups.isEmpty() && financials.isEmpty() && t == null) {
        Text("No fundamentals yet. They’re fetched once a day, so check back after the next update.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
        return
    }
    if (fundCurrency != currency) Text("Company figures are reported in $fundCurrency.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, modifier = Modifier.padding(bottom = 8.dp))
    t?.let { Target(it, price!!, currency) }
    groups.forEachIndexed { i, g ->
        var open by rememberSaveable(g.title) { mutableStateOf(i < 2) }
        val turn by animateFloatAsState(if (open) 180f else 0f, label = "fold")
        if (i > 0 || t != null) Line()
        Column(Modifier.fillMaxWidth().animateContentSize()) {
            Row(Modifier.fillMaxWidth().clickable(onClickLabel = if (open) "Fold" else "Show") { open = !open }.heightIn(min = 52.dp).padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(g.title, style = MaterialTheme.typography.titleMedium)
                    Text(if (open) g.about else g.rows.take(2).joinToString(" · ") { "${it.label} ${fundValue(fund.getValue(it.key), it, currency, fundCurrency)}" },
                        style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, maxLines = if (open) 3 else 1, overflow = TextOverflow.Ellipsis)
                }
                Icon(Icons.Outlined.ExpandMore, null, Modifier.padding(start = 8.dp).size(20.dp).rotate(turn), tint = c.onSurfaceVariant)
            }
            if (open) Column(Modifier.padding(bottom = 6.dp)) {
                g.rows.forEach { r ->
                    val v = fund.getValue(r.key)
                    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                        Text(r.label, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.weight(1f).padding(end = 12.dp))
                        Text(fundValue(v, r, currency, fundCurrency), style = MaterialTheme.typography.bodyMedium.figures, color = if (r.kind == FundKind.Growth) gainColor(v) else c.onSurface)
                    }
                }
            }
        }
    }
    if (financials.isNotEmpty()) { if (groups.isNotEmpty() || t != null) Line(); YearlyFinancials(financials, fundCurrency) }
}

/** Where the price stands between the lowest and the highest target, and the average of them. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Target(t: TargetView, price: Double, currency: String) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().padding(bottom = 14.dp)) {
        Text(t.heading, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(money(t.mean, currency = currency), style = MaterialTheme.typography.titleLarge.figures, modifier = Modifier.alignByBaseline())
            Text("${pct(t.upside)} from now", style = MaterialTheme.typography.labelLarge.figures, color = gainColor(t.upside), modifier = Modifier.alignByBaseline())
        }
        BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp).height(16.dp).clearAndSetSemantics {}) {
            val w = maxWidth
            Box(Modifier.align(Alignment.CenterStart).fillMaxWidth().height(5.dp).clip(CircleShape).background(c.surfaceContainerHighest))
            Box(Modifier.align(Alignment.CenterStart).offset(x = (w * t.meanAt - 2.dp).coerceIn(0.dp, w - 4.dp)).size(4.dp, 16.dp).clip(CircleShape).background(c.primary))
            Box(Modifier.align(Alignment.CenterStart).offset(x = (w * t.priceAt - 7.dp).coerceIn(0.dp, w - 14.dp)).size(14.dp).clip(CircleShape).background(c.surface).padding(2.dp).clip(CircleShape).background(c.onSurface))
        }
        Row(Modifier.fillMaxWidth()) {
            Text("Low ${money(t.low, currency = currency)}", style = MaterialTheme.typography.labelMedium.figures, color = c.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text("High ${money(t.high, currency = currency)}", style = MaterialTheme.typography.labelMedium.figures, color = c.onSurfaceVariant)
        }
        FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(9.dp).clip(CircleShape).background(c.onSurface))
                Text("Price now ${money(price, currency = currency)}", style = MaterialTheme.typography.labelMedium.figures, color = c.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(4.dp, 12.dp).clip(CircleShape).background(c.primary))
                Text("Average target", style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp))
            }
        }
    }
}

@Composable
private fun YearlyFinancials(years: List<FinancialYear>, currency: String) {
    val t = financialsTable(years)
    val c = MaterialTheme.colorScheme
    Text("Yearly financials", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 10.dp))
    Text("Fiscal years, newest first, in ${currencyInWords(currency)}.", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
    // Columns grow with the size of the phone's text
    val grow = LocalDensity.current.fontScale.coerceIn(1f, 1.6f)
    val label = 126.dp * grow
    BoxWithConstraints(Modifier.padding(top = 4.dp)) {
        val room = maxWidth - label
        val least = 62.dp * grow
        // The years share the row. When they don't fit, one is cut in the middle: that shows there is more to the side
        val col = if (least * t.years.size <= room) room / t.years.size.coerceAtLeast(1) else room / (floor(room / least - 0.6f).coerceAtLeast(1f) + 0.6f)
        Row {
            // Labels stay put; the year columns scroll sideways when they don't fit
            Column(Modifier.width(label)) {
                Cell("", label, grow, header = true)
                t.lines.forEach { (name, _) -> Cell(name, label, grow, muted = true) }
                Cell("Revenue growth", label, grow, muted = true)
                Cell("Net margin", label, grow, muted = true)
            }
            Column(Modifier.horizontalScroll(rememberScrollState())) {
                Row { t.years.forEach { Cell(it, col, grow, header = true, end = true) } }
                t.lines.forEach { (_, values) -> Row { values.forEach { Cell(tableAmount(it), col, grow, end = true) } } }
                Row { t.growth.forEach { g -> Cell(g?.let { pct(it) } ?: "—", col, grow, end = true, color = if (g == null) c.onSurfaceVariant else gainColor(g)) } }
                Row { t.margin.forEach { m -> Cell(m?.let { pct(it, sign = false) } ?: "—", col, grow, end = true) } }
            }
        }
    }
}

@Composable
private fun Cell(text: String, width: Dp, grow: Float, header: Boolean = false, muted: Boolean = false, end: Boolean = false, color: Color? = null) {
    val c = MaterialTheme.colorScheme
    Box(Modifier.width(width).height(32.dp * grow), contentAlignment = if (end) Alignment.CenterEnd else Alignment.CenterStart) {
        Text(text, style = (if (header) MaterialTheme.typography.labelMedium else MaterialTheme.typography.bodySmall).figures, maxLines = 1, overflow = TextOverflow.Ellipsis,
            textAlign = if (end) TextAlign.End else TextAlign.Start, color = color ?: if (header || muted) c.onSurfaceVariant else c.onSurface)
    }
}
