package org.ananthan.notes.shots

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import com.mohamedrejeb.richeditor.model.rememberRichTextState
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.editor.EditorActions
import org.ananthan.notes.ui.editor.EditorScreen
import org.ananthan.notes.ui.editor.EditorUi
import org.ananthan.notes.ui.editor.SaveState
import org.ananthan.notes.ui.invoices.InvoiceDraft
import org.ananthan.notes.ui.invoices.InvoicesScreen
import org.ananthan.notes.ui.newpage.NewPageScreen
import org.ananthan.notes.ui.notebook.NotebookScreen
import org.ananthan.notes.ui.notebook.NotebookUi
import org.ananthan.notes.ui.phoneCovers
import org.ananthan.notes.ui.records.BookmarkActions
import org.ananthan.notes.ui.records.BookmarksScreen
import org.ananthan.notes.ui.records.ContactActions
import org.ananthan.notes.ui.records.ContactsScreen
import org.ananthan.notes.ui.records.RecordsUi
import org.ananthan.notes.ui.remember.RememberActions
import org.ananthan.notes.ui.remember.RememberScreen
import org.ananthan.notes.ui.remember.RememberUi
import org.ananthan.notes.ui.signin.SignInScreen
import org.ananthan.notes.ui.stocks.StockDetailActions
import org.ananthan.notes.ui.stocks.StockDetailScreen
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.junit.Test

/** With what the phone itself puts over the app: its own bars, and its keyboard. */
class PhoneShots : ScreenShots() {
    private fun bars() { compose.phoneCovers(top = 32.dp, bottom = 48.dp); settle() }

    private fun type(field: String, text: String) {
        val it = compose.onAllNodes(hasSetTextAction() and (hasText(field, substring = true) or hasContentDescription(field)))[0]
        runCatching { it.performScrollTo() }
        it.performClick(); it.performTextInput(text); settle()
        compose.phoneCovers(top = 32.dp, bottom = 48.dp, keyboard = 300.dp); settle()
    }

    @Test fun task() = shot("typing-task", act = { type("Add a task", "Order paper for the printer") }) { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun taskNotes() = shot("typing-task-notes", act = { tap("Send revised SOW to Sarah"); settle(); type("She needs", "Call first. ") }) { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun capture() = shot("typing-capture", act = { press("Make a task from text or a screenshot"); settle(); type("Paste", "Hi, could you send the signed form by Friday?") }) { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun parked() = shot("typing-remember", act = { type("Something to remember", "Parking spot 14, second row") }) { Tabbed(Tab.Remember) { RememberScreen(RememberUi(Sample.parked), RememberActions()) } }
    @Test fun contact() = shot("typing-contact", act = { press("New contact"); settle(); type("Notes", "Met at the spring fair") }) { Tabbed(Tab.Contacts) { ContactsScreen(RecordsUi(Sample.people, Sample.people), ContactActions()) } }
    @Test fun invoice() = shot("typing-invoice", act = { type("What it’s for", "Printer paper") }) { Tabbed(Tab.Invoices) { InvoicesScreen(Sample.invoices.copy(draft = InvoiceDraft()), Sample.invoiceActions) } }
    @Test fun bookmarks() = shot("typing-search", act = { type("Search titles", "review") }) { Tabbed(Tab.Bookmarks) { BookmarksScreen(RecordsUi(Sample.links, Sample.links), BookmarkActions()) } }
    @Test fun editor() = shot("typing-editor", act = { type("Agenda", "Prices. ") }) { EditorScreen(EditorUi(false, "Weekly sync", "Notes", "<p>Agenda</p>", true, save = SaveState.Saved), EditorActions({}, {}, {}, {}), rememberRichTextState()) }
    @Test fun newPage() = shot("typing-new-page", act = { type("Title", "Vendor review") }) { NewPageScreen("", null, { _, _ -> }, {}) }

    @Test fun tasksBars() = both("bars-tasks", { bars() }) { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun contactsBars() = shot("bars-contacts", act = { bars() }) { Tabbed(Tab.Contacts) { ContactsScreen(RecordsUi(Sample.people, Sample.people), ContactActions()) } }
    @Test fun notebookBars() = shot("bars-notebook", act = { bars() }) { NotebookScreen(NotebookUi(Sample.notebooks[0], emptyList(), Sample.pages, loaded = true), {}, {}, {}, {}, {}) }
    @Test fun stockBars() = shot("bars-stock", act = { bars() }) { StockDetailScreen(Sample.apple, StockDetailActions()) }
    @Test fun editorBars() = shot("bars-editor", act = { bars() }) { EditorScreen(EditorUi(false, "Weekly sync", "Notes", "<p>Agenda</p>", true, save = SaveState.Saved), EditorActions({}, {}, {}, {}), rememberRichTextState()) }
    @Test fun signInBars() = shot("bars-sign-in", act = { bars() }) { SignInScreen(onSignIn = {}) }
    @Test fun taskSheetBars() = both("bars-task-sheet", { tap("Send revised SOW to Sarah"); settle(); bars() }) { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun contactSheetBars() = shot("bars-contact-sheet", act = { bars() }) { Tabbed(Tab.Contacts) { ContactsScreen(RecordsUi(Sample.people, Sample.people), ContactActions(), startWith = "1") } }
}
