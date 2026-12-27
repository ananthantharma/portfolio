package org.ananthan.notes.shots

import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performTouchInput
import kotlinx.coroutines.flow.first
import org.ananthan.notes.api.DraftTask
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.files.PendingUpload
import org.ananthan.notes.tasks.Focus
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.files.FileItem
import org.ananthan.notes.ui.files.FilesList
import org.ananthan.notes.ui.tasks.CaptureBody
import org.ananthan.notes.ui.tasks.Listening
import org.ananthan.notes.ui.tasks.Pasted
import org.ananthan.notes.ui.tasks.Review
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.tasks.TasksUi
import org.junit.Test

class TasksShots : ScreenShots() {
    private val ui = Sample.tasks
    private val noop: (Int, DraftTask) -> Unit = { _, _ -> }
    private val review = Review("", listOf(DraftTask("Follow Up: Sarah to send the revised SOW", "Sarah promised the revised SOW by Thursday. Check pricing matches the quote.", "High", "2026-12-24", listOf("Receive revised SOW", "Check pricing"))), true)

    @Test fun waiting() = both("tasks-waiting") { Tabbed(Tab.Tasks) { TasksScreen(ui.copy(pending = 3, session = SessionState.Expired, offline = true), TasksActions(), "ananthan") } }
    @Test fun empty() = both("tasks-empty") { Tabbed(Tab.Tasks) { TasksScreen(TasksUi(loaded = true, session = SessionState.SignedIn), TasksActions(), "ananthan") } }
    @Test fun search() = both("tasks-search") { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan", startSearching = true, startQuery = "re") } }
    @Test fun late() = both("tasks-late") { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan", startFocus = Focus.entries.first()) } }
    @Test fun filter() = both("tasks-filter", { tap("All groups") }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun open() = both("task-sheet", { tap("Send revised SOW to Sarah") }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun day() = both("task-day", { tap("Send revised SOW to Sarah"); settle(); tap("Pick a day") }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun swipeDone() = both("task-swipe-done", { drag("Review rate card", 120f) }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun swipeWhen() = both("task-swipe-when", { drag("Review rate card", -120f) }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun new() = both("task-new", { press("Add with details") }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun whenSheet() = both("task-when", { compose.onAllNodesWithText("Groceries")[0].performTouchInput { longClick() } }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }

    @Test fun capture() = both("capture-input", { press("Make a task from text or a screenshot") }) { Tabbed(Tab.Tasks) { TasksScreen(ui, TasksActions(), "ananthan") } }
    @Test fun captureFilled() = both("capture-filled") { InSheet(scrolls = false) {
        CaptureBody(false, null, Pasted("Hi Ananthan,\nCould you review the Q3 vendor invoice and approve it by Friday?\nThanks, Priya", Sample.picture()), { _, _ -> }, {}, noop, {}, {}, {}) } }
    @Test fun captureReading() = both("capture-reading") { InSheet(scrolls = false) { CaptureBody(true, null, Pasted("x", null), { _, _ -> }, {}, noop, {}, {}, {}) } }
    @Test fun captureReview() = both("capture-review") { InSheet(scrolls = false) { CaptureBody(false, review.copy(image = Sample.picture(), attachImage = true), Pasted("", null), { _, _ -> }, {}, noop, {}, {}, {}) } }
    @Test fun voice() = both("voice") { InSheet(scrolls = false) { Listening(true, "Buy milk, eggs and bread tomorrow", 0.6f, null, {}, {}) } }

    @Test fun files() = both("files") { InSheet("Files") {
        FilesList(listOf(
            FileItem("A1", "Signed contract.pdf", "application/pdf", 482_000, "https://drive.google.com/file/d/x/view"),
            FileItem("A2", "Budget 2027.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 61_000, "https://drive.google.com/file/d/y/view"),
        ), listOf(
            PendingUpload("U1", "task", "T1", "/x", "Screenshot.jpg", "image/jpeg", 310_000, 1),
            PendingUpload("U2", "task", "T1", "/y", "Meeting notes.docx", "application/msword", 22_000, 2, failed = true, error = "Google Drive isn't connected. Sign out, sign in with Google again, then retry."),
        ), {}, {}, {}) } }
}
