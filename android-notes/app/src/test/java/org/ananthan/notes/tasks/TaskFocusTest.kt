package org.ananthan.notes.tasks

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class TaskFocusTest {
    private val today = LocalDate.of(2026, 12, 27)
    private fun t(id: String, title: String = "Task $id", due: Int? = null, priority: String = "None", done: Boolean = false, notes: String = "",
                  items: List<String> = emptyList(), vendor: String? = null) =
        TaskEntity(id, title, priority, due?.let { today.plusDays(it.toLong()).toString() }, notes, done, subtasks = items.map { Subtask(it, it) },
            vendorId = vendor?.let { "V" }, vendorName = vendor)

    private val lanes = listOf(
        Lane("g:1", "Home", Lane.Kind.Mine, listOf(t("late", due = -2, priority = "High"), t("now", due = 0), t("soon", due = 7), t("far", due = 8))),
        Lane("none", "No group", Lane.Kind.None, listOf(t("plain"), t("high", priority = "High"))),
        Lane(DONE, "Done", Lane.Kind.Done, listOf(t("old", due = -5, priority = "High", done = true))),
    )

    @Test fun countsOnlyOpenTasksAndLeavesOutEmptyOnes() {
        assertEquals(listOf(Focus.Overdue to 1, Focus.Today to 1, Focus.Week to 1, Focus.High to 2), focusCounts(lanes, today))
        assertEquals(listOf(Focus.High to 1), focusCounts(lanes.drop(1), today))
    }

    @Test fun aFocusKeepsMatchingOpenTasksAndDropsEmptyHeadings() {
        assertEquals(listOf("g:1" to listOf("late"), "none" to listOf("high")), narrow(lanes, Focus.High, "", today).map { it.key to it.tasks.map { x -> x.id } })
        assertEquals(listOf("g:1" to listOf("soon")), narrow(lanes, Focus.Week, "", today).map { it.key to it.tasks.map { x -> x.id } })
    }

    @Test fun nothingChosenIsTheWholeList() = assertEquals(lanes, narrow(lanes, null, "  ", today))

    @Test fun searchLooksInTitleNotesChecklistAndNamesAndNeedsEveryWord() {
        val list = listOf(
            Lane("v:V", "Acme Corp", Lane.Kind.Linked, listOf(t("a", "Send the SOW", notes = "ask Priya about pricing", vendor = "Acme Corp"), t("b", "Review", items = listOf("Pricing sheet"), vendor = "Acme Corp"))),
            Lane(DONE, "Done", Lane.Kind.Done, listOf(t("c", "Old pricing", done = true))),
        )
        assertEquals(listOf("a", "b", "c"), narrow(list, null, "PRICING", today).flatMap { it.tasks }.map { it.id })
        assertEquals(listOf("a"), narrow(list, null, "sow pricing", today).flatMap { it.tasks }.map { it.id })
        assertEquals(listOf("a", "b"), narrow(list, null, "acme", today).flatMap { it.tasks }.map { it.id })
        assertEquals(emptyList<Lane>(), narrow(list, null, "zebra", today))
    }
}
