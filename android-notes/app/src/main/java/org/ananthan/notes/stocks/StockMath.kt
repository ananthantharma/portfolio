package org.ananthan.notes.stocks

import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min

/**
 * Portfolio maths, ported from the website's src/lib/stocks/calc.ts so the phone shows the same numbers.
 * Average-cost method (as Canadian ACB): a sale realises (price − average cost) on the shares sold and
 * leaves the average cost of the rest unchanged.
 */

data class Position(
    val shares: Double, val cost: Double, val avgCost: Double, val value: Double, val dayChange: Double,
    val gain: Double, val gainPct: Double, val realized: Double, val dividends: Double, val totalReturn: Double,
    val firstBought: String?,
) {
    /** Money amounts converted by [f] (shares and percentages unchanged). */
    fun scaled(f: Double) = if (f == 1.0) this else copy(cost = cost * f, avgCost = avgCost * f, value = value * f, dayChange = dayChange * f,
        gain = gain * f, realized = realized * f, dividends = dividends * f, totalReturn = totalReturn * f)
}

data class Totals(val value: Double, val cost: Double, val dayChange: Double, val dayChangePct: Double, val gain: Double,
                  val gainPct: Double, val realized: Double, val dividends: Double, val totalReturn: Double)

/** One day of the portfolio: what it was worth, what the shares held cost, and the total gain so far (held + sold + dividends). */
data class HistoryPoint(val date: String, val value: Double, val cost: Double, val gain: Double = 0.0)

private const val EPS = 1e-9
private val byDate = compareBy<Txn> { it.date }.thenBy { if (it.type == "buy") 0 else 1 }

fun position(txns: List<Txn>, quote: Quote?, upTo: String? = null): Position {
    var shares = 0.0; var cost = 0.0; var realized = 0.0; var dividends = 0.0
    var first: String? = null
    for (t in txns.sortedWith(byDate)) {
        if (upTo != null && t.date > upTo) break
        when (t.type) {
            "buy" -> { shares += t.quantity; cost += t.quantity * t.price + t.fees; if (first == null) first = t.date }
            "sell" -> {
                val q = min(t.quantity, shares)
                val avg = if (shares > EPS) cost / shares else 0.0
                realized += q * t.price - t.fees - avg * q
                cost -= avg * q; shares -= q
                if (shares < EPS) { shares = 0.0; cost = 0.0 }
            }
            "dividend" -> dividends += t.price - t.fees
            "split" -> if (t.quantity > 0) shares *= t.quantity
        }
    }
    val price = quote?.c ?: 0.0
    val value = shares * price
    val gain = if (shares > 0 && price != 0.0) value - cost else 0.0
    return Position(shares, cost, if (shares > EPS) cost / shares else 0.0, value, shares * (quote?.d ?: 0.0), gain,
        if (cost > EPS) gain / cost * 100 else 0.0, realized, dividends, gain + realized + dividends, first)
}

fun totals(positions: List<Position>): Totals {
    val value = positions.sumOf { it.value }; val cost = positions.sumOf { it.cost }
    val day = positions.sumOf { it.dayChange }; val gain = positions.sumOf { it.gain }
    val realized = positions.sumOf { it.realized }; val dividends = positions.sumOf { it.dividends }
    val prev = value - day
    return Totals(value, cost, day, if (prev > EPS) day / prev * 100 else 0.0, gain, if (cost > EPS) gain / cost * 100 else 0.0,
        realized, dividends, gain + realized + dividends)
}

/** Value held on each trading day we have closes for, from the first purchase on. [convert] turns a symbol's money into the display currency. */
fun portfolioHistory(txns: List<Txn>, closes: Map<String, List<Close>>, convert: (String) -> Double = { 1.0 }): List<HistoryPoint> {
    val bySymbol = txns.groupBy { it.symbol }
    if (bySymbol.isEmpty()) return emptyList()
    val first = txns.filter { it.type == "buy" }.minOfOrNull { it.date } ?: return emptyList()
    val dates = bySymbol.keys.flatMap { s -> closes[s].orEmpty().map { it.date } }.toSortedSet()
    return dates.filter { it >= first }.map { date ->
        var value = 0.0; var cost = 0.0; var gain = 0.0
        for ((sym, list) in bySymbol) {
            val close = closes[sym].orEmpty().lastOrNull { it.date <= date }?.c ?: 0.0
            val p = position(list, Quote(c = close, d = 0.0), date)
            val f = convert(sym)
            value += p.value * f; cost += p.cost * f; gain += p.totalReturn * f
        }
        HistoryPoint(date, value, cost, gain)
    }
}

/** Trades with no portfolio named. */
const val NO_PORTFOLIO = ""

/** The portfolios (a trade's account) in use, the one with most trades first; trades with none come last. */
fun portfolioNames(txns: List<Txn>): List<String> {
    val counts = txns.groupingBy { it.account.trim() }.eachCount()
    return counts.keys.filter { it != NO_PORTFOLIO }.sortedWith(compareByDescending<String> { counts[it] }.thenBy { it.lowercase() }) +
        (if (NO_PORTFOLIO in counts) listOf(NO_PORTFOLIO) else emptyList())
}

/** Trades in one portfolio; null is all of them. */
fun inPortfolio(txns: List<Txn>, portfolio: String?): List<Txn> = if (portfolio == null) txns else txns.filter { it.account.trim() == portfolio }

/**
 * What one trade meant, worked out in its own portfolio. [amount]: paid for a buy (fees in), received for a
 * sale or dividend (fees out). For a sale, the average cost just before and what it realised. For a buy,
 * what those shares are worth at [quote] and the difference.
 */
data class TradeInfo(val amount: Double, val avgCostBefore: Double?, val realized: Double?, val worthNow: Double?, val sinceBought: Double?,
                     val sharesAfter: Double)

fun tradeInfo(t: Txn, all: List<Txn>, quote: Quote?): TradeInfo {
    val mine = all.filter { it.symbol == t.symbol && it.account.trim() == t.account.trim() }.sortedWith(byDate)
    val idx = mine.indexOfFirst { it.id == t.id }.takeIf { it >= 0 } ?: mine.size
    val before = position(mine.take(idx), null)
    val after = position(mine.take(idx) + t, null)
    return when (t.type) {
        "buy" -> {
            val paid = t.quantity * t.price + t.fees
            val worth = quote?.c?.takeIf { it > 0 }?.let { it * t.quantity }
            TradeInfo(paid, null, null, worth, worth?.minus(paid), after.shares)
        }
        "sell" -> {
            val got = t.quantity * t.price - t.fees
            TradeInfo(got, before.avgCost, after.realized - before.realized, null, null, after.shares)
        }
        "dividend" -> TradeInfo(t.price - t.fees, null, null, null, null, after.shares)
        else -> TradeInfo(0.0, null, null, null, null, after.shares)
    }
}

val RANGES = listOf("1W", "1M", "3M", "6M", "YTD", "1Y", "All")

/** First day a chart range shows, or null for everything. */
fun rangeStart(range: String, now: LocalDate = LocalDate.now()): String? = when (range) {
    "1W" -> now.minusDays(7); "1M" -> now.minusMonths(1); "3M" -> now.minusMonths(3); "6M" -> now.minusMonths(6)
    "YTD" -> now.withDayOfYear(1); "1Y" -> now.minusYears(1); "5Y" -> now.minusYears(5)
    else -> null
}?.toString()

/** Toronto, TSX Venture, Cboe Canada and CSE listings trade in Canadian dollars. */
fun currencyOf(symbol: String) = if (Regex("\\.(TO|V|NE|CN)$", RegexOption.IGNORE_CASE).containsMatchIn(symbol)) "CAD" else "USD"

/** Multiply an amount in [from] by this to get [to]. usdcad is Canadian dollars per US dollar. */
fun fxFactor(from: String, to: String, usdcad: Double) = when {
    from == to || usdcad == 0.0 -> 1.0
    from == "USD" -> usdcad
    else -> 1 / usdcad
}

private val symbols = DecimalFormatSymbols(Locale.US)
private val two = DecimalFormat("#,##0.00", symbols).apply { roundingMode = RoundingMode.HALF_UP }
private val upToTwo = DecimalFormat("#,##0.##", symbols).apply { roundingMode = RoundingMode.HALF_UP }

/** 416.16B, from a million on. */
fun inShort(n: Double): String? {
    val a = abs(n)
    val (div, unit) = when { a >= 1e12 -> 1e12 to "T"; a >= 1e9 -> 1e9 to "B"; a >= 1e6 -> 1e6 to "M"; else -> return null }
    return (if (n < 0) "−" else "") + upToTwo.format(a / div) + unit
}

fun money(n: Double, sign: Boolean = false, compact: Boolean = false, currency: String = "USD"): String {
    if (!n.isFinite()) return "—"
    val a = abs(n)
    val body = (if (compact) inShort(a) else null) ?: two.format(a)
    val s = if (n < 0) "−" else if (sign && n > 0) "+" else ""
    return s + (if (currency == "CAD") "C$" else "$") + body
}

fun pct(n: Double?, sign: Boolean = true): String =
    if (n == null || !n.isFinite()) "—" else (if (n < 0) "−" else if (sign && n > 0) "+" else "") + String.format(Locale.US, "%.2f", abs(n)) + "%"

fun num(n: Double, digits: Int = 2): String =
    if (!n.isFinite()) "—" else DecimalFormat("#,##0." + "#".repeat(digits), symbols).format(n)
