package org.ananthan.notes.shots

import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.ui.page.PageActions
import org.ananthan.notes.ui.page.PageScreen
import org.ananthan.notes.ui.page.PageStatus
import org.ananthan.notes.ui.page.PageUi
import org.ananthan.notes.ui.page.TabView
import org.junit.Test

class PageShots : ScreenShots() {
    private val a = PageActions({}, {}, {}, {}, {}, {}, { _, _ -> })
    private val ui = PageUi(PageStatus.Ready, "Weekly sync with the vendor team", listOf(
        TabView("t1", "Notes", "#C8664F", "<p>Agenda</p>", true, false),
        TabView("t2", "Budget", null, "<table></table>", false, true),
        TabView("t3", "Follow-ups", "#7E9F92", "<p>x</p>", true, false),
    ), starred = true, updatedAt = "2026-12-20T10:00:00Z", offline = true,
        tasks = listOf(TaskEntity("T1", "Send the agenda to the vendor", dueDay = "2026-12-23"), TaskEntity("T2", "Book the meeting room", done = false),
            TaskEntity("T3", "Share last week's notes", done = true)))

    @Test fun page() = shot("page") { PageScreen(ui, "P1", false, a) }
    @Test fun pageDark() = shot("page-dark", dark = true) { PageScreen(ui, "P1", true, a) }
    @Test fun pageMissing() = shot("page-missing") { PageScreen(PageUi(PageStatus.NotOnPhone), "P1", false, a) }
}
