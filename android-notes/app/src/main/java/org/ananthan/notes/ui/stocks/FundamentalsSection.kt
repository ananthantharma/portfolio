package org.ananthan.notes.ui.stocks

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.ananthan.notes.stocks.FinancialYear
import org.ananthan.notes.stocks.FundKind
import org.ananthan.notes.stocks.PriceTarget
import org.ananthan.notes.stocks.TargetView
import org.ananthan.notes.stocks.financialsTable
import org.ananthan.notes.stocks.fundGroups
import org.ananthan.notes.stocks.fundValue
import org.ananthan.notes.stocks.money
import org.ananthan.notes.stocks.pct
import org.ananthan.notes.stocks.targetView

/**
 * The website's Fundamentals section: analyst price target, valuation, profitability, growth,
 * financial health, per-share, dividends, ownership, and yearly financials.
 * Each group folds, so the page stays short; the first two start open.
 */
@Composable
fun Fundamentals(fund: Map<String, Double>, financials: List<FinancialYear>, target: PriceTarget?, price: Double?, currency: String, fundCurrency: String) {
    val groups = fundGroups(fund)
    val t = targetView(target, price)
    if (groups.isEmpty() && financials.isEmpty() && t == null) {
        Text("No fundamentals yet. They’re fetched once a day, so check back after the next update.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        return
    }
    if (fundCurrency != currency) Text("Company figures are reported in $fundCurrency", style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 8.dp))
    t?.let { Target(it, price!!, currency) }
    groups.forEachIndexed { i, g ->
        var open by rememberSaveable(g.title) { mutableStateOf(i < 2) }
        Column(Modifier.fillMaxWidth().animateContentSize().padding(top = if (i == 0 && t == null) 0.dp else 10.dp)) {
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { open = !open }.padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(g.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    if (open) Text(g.about, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    else Text(g.rows.take(2).joinToString(" · ") { "${it.label} ${fundValue(fund.getValue(it.key), it, currency, fundCurrency)}" },
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                }
                Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, if (open) "Fold ${g.title}" else "Show ${g.title}",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (open) g.rows.forEachIndexed { j, r ->
                if (j > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f))
                val v = fund.getValue(r.key)
                Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(r.label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                    Text(fundValue(v, r, currency, fundCurrency), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
                        color = if (r.kind == FundKind.Growth) gainColor(v) else MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
    if (financials.isNotEmpty()) YearlyFinancials(financials, fundCurrency)
}

@Composable
private fun Target(t: TargetView, price: Double, currency: String) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerLow)
        .border(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f), RoundedCornerShape(16.dp)).padding(14.dp)) {
        Text(t.heading, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.padding(top = 2.dp)) {
            Text(money(t.mean, currency = currency), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text("  ${pct(t.upside)} from now", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium, color = gainColor(t.upside),
                modifier = Modifier.padding(bottom = 2.dp))
        }
        val dot = MaterialTheme.colorScheme.onSurface
        val mark = MaterialTheme.colorScheme.primary
        BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 4.dp).height(16.dp)) {
            val w = maxWidth
            Box(Modifier.align(Alignment.CenterStart).fillMaxWidth().height(6.dp).clip(CircleShape).background(MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)))
            Box(Modifier.align(Alignment.CenterStart).offset(x = w * t.meanAt - 2.dp).size(4.dp, 14.dp).clip(CircleShape).background(mark))
            Box(Modifier.align(Alignment.CenterStart).offset(x = w * t.priceAt - 7.dp).size(14.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surface)
                .padding(2.dp).clip(CircleShape).background(dot))
        }
        Row(Modifier.fillMaxWidth()) {
            Text("Low ${money(t.low, currency = currency)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text("High ${money(t.high, currency = currency)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
            Text("  Price now ${money(price, currency = currency)}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.width(16.dp))
            Box(Modifier.size(4.dp, 10.dp).clip(CircleShape).background(mark))
            Text("  Average target", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun YearlyFinancials(years: List<FinancialYear>, currency: String) {
    val t = financialsTable(years)
    val amount = { v: Double? -> if (v == null) "—" else if (currency == "USD" || currency == "CAD") money(v, compact = true, currency = currency) else "${org.ananthan.notes.stocks.num(v)} $currency" }
    Text("Yearly financials", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 18.dp))
    Text("Fiscal years, newest first.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    val label = 132.dp
    val col = 76.dp
    Row(Modifier.padding(top = 6.dp)) {
        // Labels stay put; the year columns scroll sideways when they don't fit
        Column(Modifier.width(label)) {
            Cell("", label, header = true)
            t.lines.forEach { (name, _) -> Cell(name, label, muted = true) }
            Cell("Revenue growth", label, muted = true)
            Cell("Net margin", label, muted = true)
        }
        Column(Modifier.horizontalScroll(rememberScrollState())) {
            Row { t.years.forEach { Cell(it, col, header = true, end = true) } }
            t.lines.forEach { (_, values) -> Row { values.forEach { Cell(amount(it), col, end = true) } } }
            Row { t.growth.forEach { g -> Cell(g?.let { pct(it) } ?: "—", col, end = true, color = if (g == null) MaterialTheme.colorScheme.onSurfaceVariant else gainColor(g)) } }
            Row { t.margin.forEach { m -> Cell(m?.let { pct(it, sign = false) } ?: "—", col, end = true) } }
        }
    }
}

@Composable
private fun Cell(text: String, width: androidx.compose.ui.unit.Dp, header: Boolean = false, muted: Boolean = false, end: Boolean = false,
                 color: androidx.compose.ui.graphics.Color? = null) {
    Box(Modifier.width(width).height(34.dp), contentAlignment = if (end) Alignment.CenterEnd else Alignment.CenterStart) {
        Text(text, style = if (header) MaterialTheme.typography.labelMedium else MaterialTheme.typography.bodySmall, maxLines = 1,
            textAlign = if (end) TextAlign.End else TextAlign.Start,
            fontWeight = if (header) FontWeight.Medium else FontWeight.Normal,
            color = color ?: if (header || muted) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
    }
}
