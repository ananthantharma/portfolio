package org.ananthan.notes.shots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.ananthan.notes.invoices.CategoryTotal
import org.ananthan.notes.invoices.InvoiceDto
import org.ananthan.notes.invoices.InvoiceFields
import org.ananthan.notes.invoices.InvoiceSummary
import org.ananthan.notes.invoices.InvoiceTotals
import org.ananthan.notes.invoices.YearTotal
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.invoices.AddInvoiceContent
import org.ananthan.notes.ui.invoices.InvoiceDraft
import org.ananthan.notes.ui.invoices.InvoicesActions
import org.ananthan.notes.ui.invoices.InvoicesScreen
import org.ananthan.notes.ui.invoices.InvoicesUi
import org.ananthan.notes.ui.invoices.Upload
import org.ananthan.notes.api.DriveFile
import org.junit.Test
import java.io.ByteArrayOutputStream

/** Made-up bills only. */
class InvoicesShots : ScreenShots() {
    private fun receipt(hue: Int): ByteArray {
        val b = Bitmap.createBitmap(120, 160, Bitmap.Config.ARGB_8888)
        val c = Canvas(b); c.drawColor(0xFFFBFAF7.toInt())
        val p = Paint().apply { color = android.graphics.Color.HSVToColor(floatArrayOf(hue.toFloat(), 0.55f, 0.65f)) }
        c.drawRect(0f, 0f, 120f, 26f, p)
        p.color = 0xFF888888.toInt()
        for (i in 0 until 8) { c.drawRect(10f, 40f + i * 12, 60f + (i * 13) % 40, 44f + i * 12, p); c.drawRect(92f, 40f + i * 12, 110f, 44f + i * 12, p) }
        return ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
    }
    private val bills = listOf(
        Triple("Maple Hydro", "Utilities", 142.18), Triple("Riverside Hardware", "Housing", 48.60), Triple("Cedar Dental", "Medical", 210.00),
        Triple("Brightwave Internet", "Utilities", 79.99), Triple("Lakeside Grocer", "Groceries", 86.40), Triple("Harbour Bistro", "Dining", 64.75),
        Triple("Northline Transit", "Transportation", 156.00), Triple("City Water", "Utilities", 58.20),
    ).mapIndexed { i, (v, cat, amt) ->
        InvoiceDto("i$i", vendorName = v, category = cat, amount = amt, tax = amt * 0.13, status = listOf("Pending", "Paid", "Overdue", "Paid")[i % 4],
            date = "2026-12-%02dT00:00:00.000Z".format(24 - i * 3), description = listOf("Electricity, Nov", "Paint", "Cleaning", "Internet, Nov", "Weekly shop", "Dinner", "Monthly pass", "Water, Q3")[i],
            hasThumb = i != 6, hasPicture = true, updatedAt = "u$i")
    }
    private val thumbs = bills.associate { it.id to receipt(it.id.drop(1).toInt() * 45) }
    private val ui = InvoicesUi(
        items = bills, total = 41, next = 30, loading = false,
        summary = InvoiceSummary(years = listOf(YearTotal("2026", 27, 4210.0, 180.0), YearTotal("2025", 14, 1850.85, 39.52)),
            total = InvoiceTotals(41, 6060.85, 219.52), categories = listOf(CategoryTotal("Transportation", 9, 1721.99), CategoryTotal("Utilities", 15, 1513.66), CategoryTotal("Medical", 6, 1155.0)),
            statuses = mapOf("Pending" to 13, "Overdue" to 6, "Paid" to 22)),
    )
    private val actions = InvoicesActions(thumb = { thumbs[it.id] })

    @Test fun invoices() = shot("invoices") {
        Scaffold(bottomBar = { BottomBar(Tab.Invoices) {} }) { p -> Box(Modifier.padding(p)) { InvoicesScreen(ui, actions) } }
    }

    @Test fun invoiceAdd() = shot("invoice-add") {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surfaceContainerLow) {
            Box(Modifier.padding(top = 24.dp)) {
                AddInvoiceContent(InvoiceDraft(
                    fields = InvoiceFields(vendorName = "Riverside Hardware", amount = "48.60", tax = "6.32", date = "2026-12-20", category = "Housing", description = "Paint and brushes"),
                    picture = receipt(30), upload = Upload.Done(DriveFile("d1", "Invoice 2026-12-25 14.05.jpg", "image/jpeg", null)),
                ), actions)
            }
        }
    }
}
