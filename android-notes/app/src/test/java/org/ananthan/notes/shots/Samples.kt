package org.ananthan.notes.shots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.time.LocalDate
import kotlin.math.sin
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.ananthan.notes.api.DriveFile
import org.ananthan.notes.invoices.InvoiceDrive
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.NotebookEntity
import org.ananthan.notes.data.PageEntity
import org.ananthan.notes.invoices.CategoryTotal
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoiceSummary
import org.ananthan.notes.invoices.InvoiceTotals
import org.ananthan.notes.invoices.YearTotal
import org.ananthan.notes.records.Rec
import org.ananthan.notes.remember.ParkedItem
import org.ananthan.notes.stocks.FinancialYear
import org.ananthan.notes.stocks.HistoryPoint
import org.ananthan.notes.stocks.Profile
import org.ananthan.notes.stocks.Quote
import org.ananthan.notes.stocks.Rating
import org.ananthan.notes.stocks.StockAlert
import org.ananthan.notes.stocks.StockDetail
import org.ananthan.notes.stocks.Txn
import org.ananthan.notes.stocks.position
import org.ananthan.notes.stocks.totals
import org.ananthan.notes.tasks.DONE
import org.ananthan.notes.tasks.MyGroup
import org.ananthan.notes.tasks.Subtask
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.laneOptions
import org.ananthan.notes.tasks.laneTasks
import org.ananthan.notes.ui.home.HomeUi
import org.ananthan.notes.ui.invoices.InvoiceDraft
import org.ananthan.notes.ui.invoices.InvoicesActions
import org.ananthan.notes.ui.invoices.InvoicesUi
import org.ananthan.notes.ui.invoices.Upload
import org.ananthan.notes.ui.stocks.StockDetailUi
import org.ananthan.notes.ui.stocks.StockRow
import org.ananthan.notes.ui.stocks.StocksStatus
import org.ananthan.notes.ui.stocks.StocksUi
import org.ananthan.notes.ui.stocks.TriggeredAlert
import org.ananthan.notes.ui.tasks.CapturedImage
import org.ananthan.notes.ui.tasks.TasksUi

/** Everything the pictures show is made up. */
object Sample {
    // ── Notes ──
    val notebooks = listOf(
        NotebookEntity("N1", "Work", "#4f46e5", "briefcase", flaggedCount = 2),
        NotebookEntity("N2", "Personal", "#ec4899", "heart"),
        NotebookEntity("N3", "Vendors", "#0ea5e9", "store", kind = "vendor"),
        NotebookEntity("N4", "Ideas", "#f59e0b", "lightbulb", importantCount = 3),
        NotebookEntity("N5", "House", "#10b981", null),
    )
    val pages = listOf(
        PageEntity("P1", "Weekly sync", sectionId = "S1", preview = "Agenda: hiring plan, Q1 budget, launch checklist and owners.", updatedAt = "2026-12-22T09:00:00Z", isStarred = true, hasLocalCopy = true),
        PageEntity("P2", "Budget ideas for 2027", notebookId = "N4", preview = "Move hosting to yearly billing; cut unused SaaS seats.", updatedAt = "2026-12-21T09:00:00Z", isFlagged = true),
        PageEntity("P3", "Trip to Kandy", sectionId = "S2", preview = "Train tickets, hotel near the lake, tea estate visit.", updatedAt = "2026-12-15T09:00:00Z", isLocalOnly = true),
        PageEntity("P4", "Kitchen measurements", notebookId = "N5", preview = "Counter 244 × 64, window 91 wide, sink 80.", updatedAt = "2026-12-11T09:00:00Z"),
        PageEntity("P5", "Questions for the accountant", notebookId = "N2", preview = "Home office, RRSP room, moving costs.", updatedAt = "2026-12-04T09:00:00Z"),
    )
    val home = HomeUi(notebooks, pages, pages.take(1), pages.drop(1).take(1), SessionState.SignedIn, "ananthan", pending = 0, loaded = true)

    // ── Tasks ──
    val today: LocalDate = LocalDate.now()
    private val groups = listOf(MyGroup("G1", "Home"), MyGroup("G2", "Side project"))
    val taskList = listOf(
        TaskEntity("1", "Pay the electricity bill", "High", today.minusDays(2).toString(), taskGroupId = "G1"),
        TaskEntity("2", "Send revised SOW to Sarah", "Medium", today.toString(), subtasks = listOf(Subtask("a", "Draft", true), Subtask("b", "Review", false)),
            vendorId = "V1", vendorName = "Acme Corp", notes = "She needs the new start date and the rate card before the call."),
        TaskEntity("3", "Call the plumber about the leak", "None", today.toString(), taskGroupId = "G1"),
        TaskEntity("4", "Groceries", "Low", today.plusDays(1).toString(), subtasks = listOf(Subtask("m", "Milk"), Subtask("e", "Eggs"), Subtask("br", "Bread")), taskGroupId = "G1"),
        TaskEntity("5", "Renew passport", "None", null),
        TaskEntity("7", "Review rate card", "None", today.plusDays(4).toString(), vendorId = "V1", vendorName = "Acme Corp"),
        TaskEntity("8", "Sketch landing page", "Low", null, taskGroupId = "G2"),
        TaskEntity("9", "Write launch email", "None", today.plusDays(9).toString(), taskGroupId = "G2"),
        TaskEntity("10", "Book dentist", "None", null),
        TaskEntity("6", "Book train to Kandy", "None", null, done = true, completedAt = "2026-12-21T08:00:00Z", taskGroupId = "G1"),
    )
    val tasks = TasksUi(laneTasks(taskList, groups), laneOptions(taskList, groups), collapsed = setOf(DONE), openToday = 2, overdue = 1,
        session = SessionState.SignedIn, pending = 0, loaded = true, todayKey = today.toString())

    fun picture(w: Int = 540, h: Int = 700): CapturedImage {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp); c.drawColor(0xFFFFFFFF.toInt())
        val p = Paint().apply { textSize = 34f; color = 0xFF333333.toInt() }
        listOf("From: Sarah Lee", "Subject: Revised SOW", "", "Hi there,", "I'll send the revised", "SOW by Thursday.").forEachIndexed { i, t -> c.drawText(t, 30f, 80f + i * 54, p) }
        return CapturedImage(jpeg(bmp), "image/jpeg", "Screenshot.jpg")
    }
    private fun jpeg(b: Bitmap) = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()

    // ── Remember ──
    private fun photo(c1: Int, c2: Int): String {
        val bmp = Bitmap.createBitmap(600, 450, Bitmap.Config.ARGB_8888)
        Canvas(bmp).drawPaint(Paint().apply { shader = LinearGradient(0f, 0f, 600f, 450f, c1, c2, Shader.TileMode.CLAMP) })
        val f = Files.createTempFile("shot", ".jpg").toFile()
        f.writeBytes(jpeg(bmp))
        return f.path
    }
    private val now = System.currentTimeMillis()
    val parked by lazy {
        listOf(
            ParkedItem("1", "Parking ticket — pay by Friday", photo(0xFF7D9B70.toInt(), 0xFFE8D9C4.toInt()), now - 4 * 60_000),
            ParkedItem("2", "Ask Priya about the vendor shortlist", null, now - 2 * 3_600_000, serverId = "s2"),
            ParkedItem("3", "", photo(0xFFB4552D.toInt(), 0xFFF3E3D6.toInt()), now - 26 * 3_600_000, serverId = "s3"),
            ParkedItem("4", "Contract to read before Monday", null, now - 3 * 86_400_000L, serverId = "s4",
                files = """[{"id":"f1","name":"MSA-draft-v3.pdf","mime":"application/pdf","size":120400}]"""),
            ParkedItem("5", "Idea: weekly review on Sunday evenings — 20 minutes, inbox to zero, plan the week", null, now - 5 * 86_400_000L, serverId = "s5"),
        )
    }

    // ── Contacts and bookmarks ──
    private fun rec(id: String, synced: Boolean = true, vararg f: Pair<String, Any>) = Rec(id, if (synced) "s$id" else null,
        JsonObject(f.associate { (k, v) -> k to when (v) { is Boolean -> JsonPrimitive(v); is List<*> -> JsonArray(v.map { JsonPrimitive(it as String) }); else -> JsonPrimitive(v.toString()) } }), synced)
    val people = listOf(
        rec("1", true, "name" to "Amara Okafor", "company" to "Northwind", "position" to "Director", "phone" to "+1 416 555 0101", "type" to "External", "email" to "amara@example.com"),
        rec("8", true, "name" to "Anders Holm", "company" to "Fabrikam", "position" to "Manager", "phone" to "+1 416 555 0177", "type" to "External"),
        rec("2", true, "name" to "Ben Carter", "company" to "Contoso", "position" to "Manager", "type" to "Internal"),
        rec("3", true, "name" to "Chen Wei", "company" to "Fabrikam", "position" to "Senior / Lead", "phone" to "+1 647 555 0144", "department" to "Strategic Sourcing / Procurement"),
        rec("4", false, "name" to "Diego Santos", "company" to "Tailspin", "position" to "Consultant / Freelance", "phone" to "+1 905 555 0190"),
        rec("5", true, "name" to "Elena Rossi", "company" to "Litware", "position" to "Vice President (VP)", "type" to "External", "email" to "elena@example.com"),
        rec("6", true, "name" to "Farah Haddad", "company" to "Northwind", "position" to "Individual Contributor / Specialist", "phone" to "+1 416 555 0122"),
        rec("7", true, "name" to "Grace Kim", "company" to "Contoso", "position" to "C-Suite / Executive", "type" to "Internal"),
    )
    val links = listOf(
        rec("1", true, "title" to "Kotlin coroutines guide", "url" to "https://kotlinlang.org/docs/coroutines-guide.html", "category" to "Dev", "favorite" to true, "tags" to listOf("kotlin", "reading")),
        rec("2", true, "title" to "Compose layouts basics", "url" to "https://developer.android.com/develop/ui/compose/layouts/basics", "category" to "Dev"),
        rec("3", true, "title" to "Quarterly vendor review template", "url" to "https://docs.example.com/vendor-review", "category" to "Work", "siteName" to "Docs"),
        rec("4", false, "title" to "Best hiking trails near Toronto", "url" to "https://www.example.org/trails", "category" to "Unsorted"),
        rec("5", true, "title" to "TFSA contribution room explained", "url" to "https://www.canada.ca/tfsa", "category" to "Money", "favorite" to true),
        rec("6", true, "title" to "Supplier risk scoring model", "url" to "https://intranet.example.com/risk", "category" to "Work"),
    )

    // ── Invoices ──
    fun receipt(hue: Int): ByteArray {
        val b = Bitmap.createBitmap(360, 480, Bitmap.Config.ARGB_8888)
        val c = Canvas(b); c.scale(3f, 3f); c.drawColor(0xFFFBFAF7.toInt())
        val p = Paint().apply { color = android.graphics.Color.HSVToColor(floatArrayOf(hue.toFloat(), 0.55f, 0.65f)) }
        c.drawRect(0f, 0f, 120f, 26f, p)
        p.color = 0xFF888888.toInt()
        for (i in 0 until 8) { c.drawRect(10f, 40f + i * 12, 60f + (i * 13) % 40, 44f + i * 12, p); c.drawRect(92f, 40f + i * 12, 110f, 44f + i * 12, p) }
        return jpeg(b)
    }
    val bills = listOf(
        Triple("Maple Hydro", "Utilities", 142.18), Triple("Riverside Hardware", "Housing", 48.60), Triple("Cedar Dental", "Medical", 210.00),
        Triple("Brightwave Internet", "Utilities", 79.99), Triple("Lakeside Grocer", "Groceries", 86.40), Triple("Harbour Bistro", "Dining", 64.75),
        Triple("Northline Transit", "Transportation", 156.00), Triple("City Water", "Utilities", 1058.20),
    ).mapIndexed { i, (v, cat, amt) ->
        InvoiceDto("i$i", vendorName = v, category = cat, amount = amt, tax = amt * 0.13, status = listOf("Pending", "Paid", "Overdue", "Paid")[i % 4],
            date = "2026-12-%02dT00:00:00.000Z".format(24 - i * 3), description = listOf("Electricity, Nov", "Paint", "Cleaning", "Internet, Nov", "Weekly shop", "Dinner", "Monthly pass", "Water, Q3")[i],
            hasThumb = i != 6, hasPicture = true, updatedAt = "u$i", drive = if (i == 1) InvoiceDrive("d1", "Invoice.jpg", "image/jpeg", "https://drive.google.com/file/d/x/view") else null)
    }
    val invoices = InvoicesUi(
        items = bills, total = 41, next = 30, loading = false,
        summary = InvoiceSummary(years = listOf(YearTotal("2026", 27, 4210.0, 180.0), YearTotal("2025", 14, 1850.85, 39.52)),
            total = InvoiceTotals(41, 6060.85, 219.52), categories = listOf(CategoryTotal("Transportation", 9, 1721.99), CategoryTotal("Utilities", 15, 1513.66), CategoryTotal("Medical", 6, 1155.0)),
            statuses = mapOf("Pending" to 13, "Overdue" to 6, "Paid" to 22)),
    )
    val invoiceActions by lazy {
        val thumbs = bills.associate { it.id to receipt(it.id.drop(1).toInt() * 45) }
        InvoicesActions(thumb = { thumbs[it.id] }, picture = { thumbs[it] })
    }
    val bill by lazy { InvoiceDraft(fields = InvoiceFields(vendorName = "Riverside Hardware", amount = "48.60", tax = "6.32", date = "2026-12-20", category = "Housing", description = "Paint and brushes"),
        picture = receipt(30), upload = Upload.Done(DriveFile("d1", "Invoice 2026-12-25 14.05.jpg", "image/jpeg", null))) }

    // ── Stocks ──
    private fun wave(n: Int, base: Double, amp: Double, drift: Double, seed: Double) = (0 until n).map { base + amp * sin(it / 4.0 + seed) + drift * it }
    private fun row(sym: String, name: String, c: Double, d: Double, shares: Double, cost: Double, cur: String = "USD", f: Double = 1.0, seed: Double = 0.0): StockRow {
        val q = Quote(c = c, d = d, dp = d / (c - d) * 100, pc = c - d)
        val p = position(if (shares > 0) listOf(Txn("t", sym, "buy", shares, cost, date = "2026-01-02")) else emptyList(), q).scaled(f)
        return StockRow(sym, name, q, cur, p, wave(22, c * 0.95, c * 0.03, c * 0.003 * (if (d > 0) 1 else -1), seed))
    }
    private val rows = listOf(
        row("AAPL", "Apple Inc", 248.12, 3.41, 40.0, 180.0, f = 1.37, seed = 1.0),
        row("SHOP.TO", "Shopify Inc", 151.30, -2.95, 60.0, 98.0, cur = "CAD", seed = 2.0),
        row("NVDA", "NVIDIA Corp", 137.80, 2.12, 25.0, 61.0, f = 1.37, seed = 3.0),
        row("MSFT", "Microsoft Corp", 436.60, -1.10, 0.0, 0.0, seed = 4.0),
        row("ORCL", "Oracle Corp", 171.40, 0.85, 0.0, 0.0, seed = 5.0),
    )
    private val start = LocalDate.parse("2026-01-02")
    private val history = (0 until 240).map { i ->
        val invested = 21_000.0 + if (i > 120) 1200 else 0
        val value = invested - 900 + i * 27.0 + 1300 * sin(i / 19.0) + 260 * sin(i / 4.0)
        HistoryPoint(start.plusDays(i.toLong() * 3 / 2).toString(), value, invested, value - invested)
    }
    val stocks = StocksUi(StocksStatus.Ready, display = "CAD", range = "1Y", totals = totals(rows.map { it.position }), history = history,
        holdings = rows.filter { it.position.shares > 0 }.sortedByDescending { it.position.value }, watchlist = rows,
        alerts = listOf(TriggeredAlert("NVDA", "NVIDIA Corp", StockAlert("A1", "above", 135.0, triggeredAt = "2026-12-22T15:00:00Z", triggeredPrice = 137.8))),
        updatedAt = "2026-12-22T15:00:00Z", marketOpen = true, usdcad = 1.3712)
    val trades = listOf(
        Txn("p1", "COST.NE", "buy", 100.0, 12.10, 4.50, "2023-03-01", "RRSP"),
        Txn("p2", "COST.NE", "sell", 50.0, 19.40, 4.50, "2023-10-02", "RRSP"),
        Txn("p3", "DIS.NE", "buy", 150.0, 21.00, 4.50, "2023-10-02", "RRSP"),
        Txn("p4", "DIS.NE", "sell", 150.0, 17.20, 4.50, "2024-04-01", "RRSP"),
        Txn("p5", "BCE.TO", "buy", 150.0, 28.10, 5.00, "2024-05-01", "TFSA"),
        Txn("p6", "CNR.TO", "buy", 220.0, 24.80, 5.00, "2024-08-05", "TFSA"),
        Txn("p7", "BCE.TO", "sell", 50.0, 37.00, 5.00, "2026-11-02", "TFSA"),
        Txn("p8", "IBM", "buy", 4.0, 450.00, 5.00, "2023-07-03", "RRSP"),
        Txn("p9", "IBM", "sell", 4.0, 462.00, 5.00, "2023-07-17", "RRSP"),
    )
    private val gainHistory = (0 until 300).map { i ->
        val g = -900 + i * 14.0 + 1600 * sin(i / 17.0) - (if (i in 90..150) 2200 else 0)
        HistoryPoint(LocalDate.parse("2023-03-01").plusDays(i * 4L).toString(), 9000 + g, 9000.0, g)
    }
    val portfolio = stocks.copy(portfolios = listOf("TFSA", "RRSP"), portfolio = null, chart = "gain", history = gainHistory, alerts = emptyList(),
        trades = trades.sortedByDescending { it.date }, allTrades = trades,
        quotes = mapOf("BCE.TO" to Quote(c = 38.2), "CNR.TO" to Quote(c = 41.5), "COST.NE" to Quote(c = 47.1)),
        names = mapOf("BCE.TO" to "BCE Inc", "CNR.TO" to "Canadian National", "COST.NE" to "Costco CDR"))
    val apple: StockDetailUi = run {
        val txns = listOf(Txn("t1", "AAPL", "buy", 30.0, 170.0, 4.95, "2026-01-02", "TFSA"), Txn("t2", "AAPL", "buy", 10.0, 210.0, 4.95, "2026-06-10", "TFSA"))
        val q = Quote(c = 248.12, d = 3.41, dp = 1.39, h = 249.9, l = 244.1, o = 245.0, pc = 244.71)
        val d = StockDetail("AAPL", following = true, profile = Profile("Apple Inc", exchange = "NASDAQ", industry = "Technology", country = "US", ipo = "1980-12-12", marketCap = 3_760_000.0),
            quote = q, recommendations = listOf(Rating("2026-12-01", 14, 22, 9, 2, 0)), alerts = listOf(StockAlert("A2", "below", 220.0)), transactions = txns,
            peers = listOf("MSFT", "GOOG", "DELL"))
        val chart = (0 until 120).map { i -> start.plusDays(60L + i).toString() to (205 + i * 0.35 + 9 * sin(i / 7.0)) }
        StockDetailUi("AAPL", d, position(txns, q), "6M", chart, loading = false)
    }
    val ratios = mapOf("marketCap" to 3.42e12, "enterpriseValue" to 3.47e12, "peTTM" to 34.6, "forwardPE" to 29.8, "peg" to 2.4, "ps" to 8.9,
        "pb" to 52.1, "pfcf" to 31.2, "evRevenue" to 9.0, "evEbitda" to 25.7, "grossMargin" to 46.2, "operatingMargin" to 31.5, "netMargin" to 24.3,
        "roe" to 157.4, "roa" to 28.1, "roi" to 60.2, "revenueGrowthYoy" to 6.1, "revenueGrowth3Y" to 2.3, "epsGrowthYoy" to -2.1,
        "currentRatio" to 0.87, "debtToEquity" to 1.45, "totalCash" to 6.5e10, "totalDebt" to 1.01e11, "eps" to 6.42, "forwardEps" to 7.45,
        "dividendYield" to 0.44, "dividendPerShare" to 1.0, "payoutRatio" to 15.5, "beta" to 1.21, "institutions" to 61.8, "shortRatio" to 2.3)
    val years = listOf(FinancialYear("2022", 3.9421e11, 1.7034e11, 1.1912e11, 9.986e10), FinancialYear("2023", 3.8316e11, 1.6927e11, 1.1435e11, 9.713e10),
        FinancialYear("2024", 3.9148e11, 1.8132e11, 1.2364e11, 9.387e10), FinancialYear("2025", 4.1652e11, 1.9543e11, 1.3318e11, 1.1239e11, 1.4456e11, 1.0921e11, 1.2247e11))
}
