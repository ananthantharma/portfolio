package org.ananthan.notes.stocks

import java.util.Locale
import kotlinx.serialization.Serializable

/** One fiscal year of company totals (website: FinancialYear). */
@Serializable
data class FinancialYear(
    val year: String,
    val revenue: Double? = null,
    val grossProfit: Double? = null,
    val operatingIncome: Double? = null,
    val netIncome: Double? = null,
    val ebitda: Double? = null,
    val freeCashFlow: Double? = null,
    val operatingCashFlow: Double? = null,
    val totalDebt: Double? = null,
    val cash: Double? = null,
    val equity: Double? = null,
)

@Serializable
data class PriceTarget(val mean: Double? = null, val high: Double? = null, val low: Double? = null, val analysts: Int? = null, val rating: String? = null)

enum class FundKind { X, Pct, Growth, Money, Big, Num, Days }

/** [trade]: shown in the trading currency (otherwise the currency the company reports in). */
data class FundRow(val key: String, val label: String, val kind: FundKind, val trade: Boolean = false)
data class FundGroup(val title: String, val about: String, val rows: List<FundRow>)

private fun r(key: String, label: String, kind: FundKind, trade: Boolean = false) = FundRow(key, label, kind, trade)

/** The same groups, labels and order as the website's Fundamentals section. */
val FUND_GROUPS = listOf(
    FundGroup("Valuation", "What you pay for each dollar of earnings, sales and assets. Lower usually means cheaper.", listOf(
        r("marketCap", "Market cap", FundKind.Big, true), r("enterpriseValue", "Enterprise value", FundKind.Big, true),
        r("peTTM", "P/E, last 12 months", FundKind.X), r("forwardPE", "Forward P/E", FundKind.X), r("peg", "PEG ratio", FundKind.X),
        r("ps", "Price to sales", FundKind.X), r("pb", "Price to book", FundKind.X), r("pfcf", "Price to free cash flow", FundKind.X),
        r("evRevenue", "EV to revenue", FundKind.X), r("evEbitda", "EV to EBITDA", FundKind.X))),
    FundGroup("Profitability", "How much of each sales dollar the company keeps, and what it earns on the money invested in it.", listOf(
        r("grossMargin", "Gross margin", FundKind.Pct), r("operatingMargin", "Operating margin", FundKind.Pct), r("netMargin", "Net margin", FundKind.Pct),
        r("roe", "Return on equity", FundKind.Pct), r("roa", "Return on assets", FundKind.Pct), r("roi", "Return on investment", FundKind.Pct))),
    FundGroup("Growth", "How fast sales and earnings per share are rising.", listOf(
        r("revenueGrowthYoy", "Revenue, year over year", FundKind.Growth), r("revenueGrowth3Y", "Revenue, 3-year average", FundKind.Growth),
        r("revenueGrowth5Y", "Revenue, 5-year average", FundKind.Growth), r("epsGrowthYoy", "EPS, year over year", FundKind.Growth),
        r("epsGrowth3Y", "EPS, 3-year average", FundKind.Growth), r("epsGrowth5Y", "EPS, 5-year average", FundKind.Growth))),
    FundGroup("Financial health", "Whether the company can pay its bills and carry its debt. A current ratio above 1 covers a year of bills.", listOf(
        r("currentRatio", "Current ratio", FundKind.Num), r("quickRatio", "Quick ratio", FundKind.Num), r("debtToEquity", "Debt to equity", FundKind.Num),
        r("interestCoverage", "Interest coverage", FundKind.X), r("totalCash", "Cash", FundKind.Big), r("totalDebt", "Total debt", FundKind.Big),
        r("freeCashFlow", "Free cash flow, 12 months", FundKind.Big), r("operatingCashFlow", "Operating cash flow, 12 months", FundKind.Big))),
    FundGroup("Per share", "Company figures divided by the number of shares.", listOf(
        r("eps", "Earnings (EPS), 12 months", FundKind.Money), r("forwardEps", "Forward EPS", FundKind.Money), r("revenuePerShare", "Revenue", FundKind.Money),
        r("bookValuePerShare", "Book value", FundKind.Money), r("cashPerShare", "Cash", FundKind.Money), r("fcfPerShare", "Free cash flow", FundKind.Money))),
    FundGroup("Dividends", "Cash paid out to shareholders.", listOf(
        r("dividendYield", "Yield", FundKind.Pct), r("dividendPerShare", "Per share, yearly", FundKind.Money, true), r("payoutRatio", "Payout ratio", FundKind.Pct),
        r("dividendGrowth5Y", "Growth, 5-year average", FundKind.Growth), r("fiveYearAvgYield", "5-year average yield", FundKind.Pct))),
    FundGroup("Ownership and risk", "Who holds the shares, and how much the price moves compared with the market (beta 1 = same as the market).", listOf(
        r("beta", "Beta", FundKind.Num), r("institutions", "Held by institutions", FundKind.Pct), r("insiders", "Held by insiders", FundKind.Pct),
        r("shortFloat", "Shorted, % of float", FundKind.Pct), r("shortRatio", "Days to cover shorts", FundKind.Days))),
)

/** Groups that have at least one number, each with only the rows that have one. */
fun fundGroups(fund: Map<String, Double>): List<FundGroup> =
    FUND_GROUPS.map { g -> g.copy(rows = g.rows.filter { fund[it.key]?.isFinite() == true }) }.filter { it.rows.isNotEmpty() }

private fun known(c: String) = c == "USD" || c == "CAD"
private fun amount(v: Double, currency: String, compact: Boolean) =
    if (known(currency)) money(v, compact = compact, currency = currency) else "${(if (compact) inShort(v) else null) ?: num(v)} $currency"

/** One amount in the table of years, which names its currency only once. */
fun tableAmount(v: Double?): String =
    if (v == null || !v.isFinite()) "—" else inShort(v) ?: String.format(Locale.US, "%,.0f", v).replace('-', '−')

fun currencyInWords(currency: String) = when (currency) { "USD" -> "US dollars"; "CAD" -> "Canadian dollars"; else -> currency }

fun fundValue(v: Double, row: FundRow, tradeCur: String, fundCur: String): String {
    val cur = if (row.trade) tradeCur else fundCur
    return when (row.kind) {
        FundKind.X -> "${num(v, 1)}×"
        FundKind.Pct -> pct(v, sign = false)
        FundKind.Growth -> pct(v)
        FundKind.Money -> amount(v, cur, false)
        FundKind.Big -> amount(v, cur, true)
        FundKind.Days -> "${num(v, 1)} days"
        FundKind.Num -> num(v)
    }
}

private val RATING = mapOf("strong_buy" to "Strong buy", "buy" to "Buy", "hold" to "Hold", "underperform" to "Underperform", "sell" to "Sell", "strong_sell" to "Strong sell")

/** The analyst-target bar: where the price and the average target sit between low and high (0..1). */
data class TargetView(val heading: String, val mean: Double, val low: Double, val high: Double, val upside: Double, val priceAt: Float, val meanAt: Float)

fun targetView(t: PriceTarget?, price: Double?): TargetView? {
    val mean = t?.mean ?: return null
    if (price == null || price == 0.0 || mean == 0.0) return null
    val low = minOf(t.low ?: mean, price, mean)
    val high = maxOf(t.high ?: mean, price, mean)
    val span = (high - low).takeIf { it != 0.0 } ?: 1.0
    val heading = "Analyst price target" + (t.analysts?.takeIf { it > 0 }?.let { ", $it analysts" } ?: "") +
        (t.rating?.let { ": " + (RATING[it] ?: it) } ?: "")
    return TargetView(heading, mean, t.low ?: low, t.high ?: high, (mean - price) / price * 100,
        ((price - low) / span).toFloat(), ((mean - low) / span).toFloat())
}

/** Yearly financials as the website shows them: the last four years, newest first. */
class FinancialsTable(val years: List<String>, val lines: List<Pair<String, List<Double?>>>, val growth: List<Double?>, val margin: List<Double?>)

private val LINES: List<Pair<String, (FinancialYear) -> Double?>> = listOf(
    "Revenue" to { it.revenue }, "Gross profit" to { it.grossProfit }, "Operating income" to { it.operatingIncome },
    "Net income" to { it.netIncome }, "EBITDA" to { it.ebitda }, "Operating cash flow" to { it.operatingCashFlow },
    "Free cash flow" to { it.freeCashFlow }, "Cash" to { it.cash }, "Total debt" to { it.totalDebt }, "Shareholders’ equity" to { it.equity },
)

fun financialsTable(all: List<FinancialYear>): FinancialsTable {
    val cols = all.takeLast(4)
    val growth = cols.mapIndexed { i, y ->
        val prev = cols.getOrNull(i - 1)?.revenue
        if (prev != null && prev != 0.0 && y.revenue != null && y.revenue != 0.0) (y.revenue - prev) / kotlin.math.abs(prev) * 100 else null
    }
    val margin = cols.map { y -> if (y.revenue != null && y.revenue != 0.0 && y.netIncome != null) y.netIncome / y.revenue * 100 else null }
    val lines = LINES.filter { (_, get) -> cols.any { get(it) != null } }.map { (label, get) -> label to cols.map(get).reversed() }
    return FinancialsTable(cols.map { it.year }.reversed(), lines, growth.reversed(), margin.reversed())
}
