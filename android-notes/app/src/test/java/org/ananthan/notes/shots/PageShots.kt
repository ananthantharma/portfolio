package org.ananthan.notes.shots

import androidx.compose.material3.MaterialTheme
import org.ananthan.notes.api.PageFileDto
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.page.PageActions
import org.ananthan.notes.ui.page.PageFilesBody
import org.ananthan.notes.ui.page.PageScreen
import org.ananthan.notes.ui.page.PageStatus
import org.ananthan.notes.ui.page.PageUi
import org.ananthan.notes.ui.page.TabView
import org.ananthan.notes.ui.theme.isDark
import org.junit.Test

/** The words of a note are a web page of their own (see ReaderHtmlShots); these are what stands around it. */
class PageShots : ScreenShots() {
    private val a = PageActions({}, {}, {}, {}, {}, {}, { _, _ -> })
    private val ui = PageUi(PageStatus.Ready, "Weekly sync with the vendor team", listOf(
        TabView("t1", "Notes", "#C8664F", "<p>Agenda</p>", true, false),
        TabView("t2", "Budget", null, "<table></table>", false, true),
        TabView("t3", "Follow-ups", "#7E9F92", "<p>x</p>", true, false),
    ), starred = true, updatedAt = "2026-12-20T10:00:00Z", offline = true,
        tasks = listOf(TaskEntity("T1", "Send the agenda to the vendor", dueDay = "2026-12-23"), TaskEntity("T2", "Book the meeting room", done = false), TaskEntity("T3", "Share last week's notes", done = true)))

    @Test fun page() = both("page") { PageScreen(ui, "P1", MaterialTheme.isDark, a) }
    @Test fun pageMissing() = both("page-missing") { PageScreen(PageUi(PageStatus.NotOnPhone), "P1", MaterialTheme.isDark, a) }
    @Test fun pageMenu() = both("page-menu", { press("More") }) { PageScreen(ui, "P1", MaterialTheme.isDark, a) }
    @Test fun pageFiles() = both("page-files") { InSheet { PageFilesBody(PageUi(PageStatus.Ready, files = listOf(PageFileDto("N1", "Vendor proposal.pdf", "application/pdf", 1_400_000, "drive", "F", "https://drive.google.com/file/d/F/view"))), a, {}) } }
}
