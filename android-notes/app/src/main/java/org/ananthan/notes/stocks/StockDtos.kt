package org.ananthan.notes.stocks

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull

/** The website's stock tracker (`/api/stocks…`), as the phone reads it. Shapes follow src/lib/stocks. */

@Serializable
data class Quote(val c: Double = 0.0, val d: Double? = null, val dp: Double? = null, val h: Double = 0.0, val l: Double = 0.0,
                 val o: Double = 0.0, val pc: Double = 0.0, val t: Long = 0)

@Serializable
data class Txn(val id: String, val symbol: String, val type: String, val quantity: Double = 0.0, val price: Double = 0.0,
               val fees: Double = 0.0, val date: String, val account: String = "", val notes: String = "")

/** What the phone sends to record a trade (the website checks it again). */
@Serializable
data class TxnInput(val symbol: String, val type: String, val quantity: Double, val price: Double, val fees: Double,
                    val date: String, val account: String = "", val notes: String = "")

/** What /api/stocks/import found in a file (preview) or added. */
@Serializable
data class ImportResult(val toAdd: Int = 0, val alreadyImported: Int = 0, val portfolios: Map<String, Int> = emptyMap(),
                        val problems: List<String> = emptyList(), val added: Int = 0, val trades: List<ImportedTrade> = emptyList())

@Serializable
data class ImportedTrade(val symbol: String, val type: String, val quantity: Double = 0.0, val price: Double = 0.0, val fees: Double = 0.0,
                         val date: String, val account: String = "")

@Serializable
data class StockAlert(val id: String, val direction: String, val price: Double, val createdAt: String = "",
                      val triggeredAt: String? = null, val triggeredPrice: Double? = null, val seen: Boolean? = null) {
    val waitingToBeSeen get() = triggeredAt != null && seen != true
}

@Serializable
data class Rating(val period: String = "", val strongBuy: Int = 0, val buy: Int = 0, val hold: Int = 0, val sell: Int = 0, val strongSell: Int = 0) {
    val total get() = strongBuy + buy + hold + sell + strongSell
}

@Serializable
data class OverviewItem(val symbol: String, val name: String? = null, val logo: String? = null, val industry: String? = null,
                        val quote: Quote? = null, val quoteAt: String? = null, val notes: String = "",
                        val alerts: List<StockAlert> = emptyList(), val addedAt: String = "", val order: Int? = null,
                        val rating: Rating? = null)

@Serializable data class Fx(val usdcad: Double, val at: String = "")
@Serializable data class LastRefresh(val ok: Boolean = false, val at: String = "", val message: String = "", val updated: Int = 0)
@Serializable data class Market(val isOpen: Boolean = false, val session: String? = null, val holiday: String? = null)

/** One day's close; `adjusted` is the split-adjusted close where it differs (before a split). */
data class Close(val date: String, val c: Double, val adjusted: Double? = null)

/** `{"AAPL": [["2026-01-02", 9.1], ["2026-01-03", 11, 5.5]]}` */
object ClosesSerializer : KSerializer<Map<String, List<Close>>> {
    private val raw = MapSerializer(String.serializer(), JsonElement.serializer())
    override val descriptor: SerialDescriptor = raw.descriptor
    override fun deserialize(decoder: Decoder): Map<String, List<Close>> {
        val obj = (decoder as JsonDecoder).decodeJsonElement() as? JsonObject ?: return emptyMap()
        return obj.mapValues { (_, v) ->
            (v as? JsonArray).orEmpty().mapNotNull { row ->
                val a = row as? JsonArray ?: return@mapNotNull null
                val date = (a.getOrNull(0) as? JsonPrimitive)?.content ?: return@mapNotNull null
                val c = (a.getOrNull(1) as? JsonPrimitive)?.doubleOrNull ?: return@mapNotNull null
                Close(date, c, (a.getOrNull(2) as? JsonPrimitive)?.doubleOrNull)
            }
        }
    }
    override fun serialize(encoder: Encoder, value: Map<String, List<Close>>) {
        (encoder as JsonEncoder).encodeJsonElement(buildJsonObject {
            value.forEach { (k, list) ->
                put(k, buildJsonArray { list.forEach { c -> add(buildJsonArray { add(JsonPrimitive(c.date)); add(JsonPrimitive(c.c)); c.adjusted?.let { add(JsonPrimitive(it)) } }) } })
            }
        })
    }
}

/** `GET /api/stocks`: everything the main stocks screen shows. */
@Serializable
data class Overview(
    val items: List<OverviewItem> = emptyList(),
    val transactions: List<Txn> = emptyList(),
    @Serializable(with = ClosesSerializer::class) val closes: Map<String, List<Close>> = emptyMap(),
    val lastRefresh: LastRefresh? = null,
    val market: Market? = null,
    val fx: Fx? = null,
    val configured: Boolean = true,
)

@Serializable
data class Profile(val name: String? = null, val logo: String? = null, val exchange: String? = null, val industry: String? = null,
                   val weburl: String? = null, val ipo: String? = null, val country: String? = null, val currency: String = "USD",
                   val marketCap: Double? = null)

@Serializable
data class DailyBar(val date: String, val o: Double? = null, val h: Double? = null, val l: Double? = null, val c: Double = 0.0, val ac: Double? = null)

/** `GET /api/stocks/symbol/{symbol}`: one stock's page. */
@Serializable
data class StockDetail(
    val symbol: String,
    val following: Boolean = false,
    val profile: Profile = Profile(),
    val quote: Quote? = null,
    val quoteAt: String? = null,
    val currency: String = "USD",
    val metrics: Map<String, JsonElement> = emptyMap(),
    val recommendations: List<Rating> = emptyList(),
    val daily: List<DailyBar> = emptyList(),
    val peers: List<String> = emptyList(),
    val notes: String = "",
    val alerts: List<StockAlert> = emptyList(),
    val transactions: List<Txn> = emptyList(),
    /** Ratios and totals for the Fundamentals section (numbers, sometimes as text). */
    val fund: Map<String, JsonElement> = emptyMap(),
    val financials: List<FinancialYear> = emptyList(),
    val target: PriceTarget? = null,
    /** The currency the company reports in; may differ from the trading currency. */
    val fundCurrency: String? = null,
) {
    /** A number from Finnhub's metrics (they arrive as numbers or strings). */
    fun metric(key: String): Double? = metrics[key].number()

    /** The fundamentals that are real numbers. */
    fun fundNumbers(): Map<String, Double> = fund.mapNotNull { (k, v) -> v.number()?.takeIf { it.isFinite() }?.let { k to it } }.toMap()
}

private fun JsonElement?.number(): Double? = (this as? JsonPrimitive)?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.let { it.doubleOrNull ?: it.content.toDoubleOrNull() }

@Serializable data class SearchResult(val symbol: String, val name: String = "", val type: String = "", val exchange: String? = null)
@Serializable data class SearchReply(val results: List<SearchResult> = emptyList())

@Serializable data class FollowBody(val symbol: String, val name: String? = null)
@Serializable data class AlertBody(val symbol: String, val direction: String, val price: Double)
@Serializable data class AlertChange(val symbol: String, val id: String, val action: String)
@Serializable data class RefreshBody(val auto: Boolean)
@Serializable data class RefreshReply(val result: LastRefresh? = null, val skipped: Boolean = false)


/** What a ticker change moved (POST /api/stocks/rename). */
@Serializable
data class RenameResult(val moved: Int = 0, val symbol: String = "")
