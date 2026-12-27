package org.ananthan.notes.shots

import org.ananthan.notes.invoices.InvoiceTotals
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.invoices.InvoiceDraft
import org.ananthan.notes.ui.invoices.InvoicesScreen
import org.ananthan.notes.ui.invoices.InvoicesUi
import org.ananthan.notes.ui.invoices.Upload
import org.junit.Test

/** Made-up bills only. */
class InvoicesShots : ScreenShots() {
    private val ui = Sample.invoices
    private val a = Sample.invoiceActions
    private val bill = Sample.bill

    @Test fun add() = both("invoice-add") { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(draft = bill), a) } }
    @Test fun reading() = both("invoice-reading") { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(draft = InvoiceDraft(picture = bill.picture, reading = true, upload = Upload.Sending(0.42f))), a) } }
    @Test fun failed() = both("invoice-failed") { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(draft = bill.copy(readError = "Gemini couldn’t read this one.", upload = Upload.Failed("Google Drive isn’t connected. Sign out and in again to connect it."))), a) } }
    @Test fun manual() = both("invoice-manual", { tap("More details") }) { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(draft = InvoiceDraft()), a) } }
    @Test fun parked() = both("invoice-parked") { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(draft = bill, year = "2026", total = 27, summary = ui.summary!!.copy(total = InvoiceTotals(27, 4210.0, 180.0), statuses = mapOf("Pending" to 9, "Overdue" to 4, "Paid" to 14))), a, startParked = true) } }
    @Test fun open() = both("invoice-open") { Tabbed(Tab.Invoices) { InvoicesScreen(ui, a, startWith = "i1") } }
    @Test fun delete() = both("invoice-delete", { press("Delete this invoice") }) { Tabbed(Tab.Invoices) { InvoicesScreen(ui, a, startWith = "i1") } }
    @Test fun empty() = both("invoices-empty") { Tabbed(Tab.Invoices) { InvoicesScreen(InvoicesUi(loading = false), a) } }
    @Test fun none() = both("invoices-none") { Tabbed(Tab.Invoices) { InvoicesScreen(ui.copy(items = emptyList(), total = 0, next = null, query = "zebra"), a) } }
}
