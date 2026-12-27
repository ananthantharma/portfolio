package org.ananthan.notes.shots

import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.home.HomeActions
import org.ananthan.notes.ui.home.HomeScreen
import org.ananthan.notes.ui.invoices.InvoicesScreen
import org.ananthan.notes.ui.records.BookmarkActions
import org.ananthan.notes.ui.records.BookmarksScreen
import org.ananthan.notes.ui.records.ContactActions
import org.ananthan.notes.ui.records.ContactsScreen
import org.ananthan.notes.ui.records.RecordsUi
import org.ananthan.notes.ui.remember.RememberActions
import org.ananthan.notes.ui.remember.RememberScreen
import org.ananthan.notes.ui.remember.RememberUi
import org.ananthan.notes.ui.stocks.StocksActions
import org.ananthan.notes.ui.stocks.StocksScreen
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.junit.Test
import org.robolectric.annotation.Config

/** The seven tabs, on an ordinary phone, a small one, and with large letters. */
abstract class TabsShots(private val end: String) : ScreenShots() {
    @Test fun tasks() = both("tasks$end") { Tabbed(Tab.Tasks) { TasksScreen(Sample.tasks, TasksActions(), "ananthan") } }
    @Test fun remember() = both("remember$end") { Tabbed(Tab.Remember) { RememberScreen(RememberUi(Sample.parked), RememberActions()) } }
    @Test fun home() = both("home$end") { Tabbed(Tab.Home) { HomeScreen(Sample.home, HomeActions()) } }
    @Test fun contacts() = both("contacts$end") { Tabbed(Tab.Contacts) { ContactsScreen(RecordsUi(Sample.people, Sample.people), ContactActions()) } }
    @Test fun bookmarks() = both("bookmarks$end") { Tabbed(Tab.Bookmarks) { BookmarksScreen(RecordsUi(Sample.links, Sample.links), BookmarkActions()) } }
    @Test fun invoices() = both("invoices$end") { Tabbed(Tab.Invoices) { InvoicesScreen(Sample.invoices, Sample.invoiceActions) } }
    @Test fun stocks() = both("stocks$end") { Tabbed(Tab.Stocks) { StocksScreen(Sample.stocks, StocksActions()) } }
}

class OrdinaryTabsShots : TabsShots("")

@Config(qualifiers = "w360dp-h760dp-xxhdpi", sdk = [35])
class NarrowTabsShots : TabsShots("-360")

@Config(qualifiers = "w411dp-h891dp-xxhdpi", sdk = [35], fontScale = 1.3f)
class LargeTextTabsShots : TabsShots("-large")
