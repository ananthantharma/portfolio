package org.ananthan.notes.tasks

import org.junit.Assert.assertEquals
import org.junit.Test

class TaskLanesTest {
    private val groups = listOf(MyGroup("G2", "Side project"), MyGroup("G1", "Home"), MyGroup("G3", "Empty one"))
    private fun t(id: String, group: String? = null, vendor: String? = null, vendorName: String? = null, due: String? = null,
                  done: Boolean = false, order: Double? = null, created: String = "2026-12-01T00:00:00Z") =
        TaskEntity(id, "Task $id", dueDay = due, done = done, taskGroupId = group, vendorId = vendor, vendorName = vendorName,
            sortOrder = order, createdAt = created)

    @Test fun myGroupsFirstThenLinkedThenNoGroupThenDone() {
        val lanes = laneTasks(listOf(
            t("a"), t("b", group = "G2"), t("c", vendor = "V9", vendorName = "Zeta Ltd"), t("d", group = "G1"),
            t("e", vendor = "V1", vendorName = "Acme"), t("f", group = "G1", done = true),
        ), groups)
        assertEquals(listOf("g:G1", "g:G2", "v:V1", "v:V9", "none", "done"), lanes.map { it.key })
        assertEquals(listOf("Home", "Side project", "Acme", "Zeta Ltd", "No group", "Done"), lanes.map { it.title })
        assertEquals(listOf("f"), lanes.last().tasks.map { it.id })
    }

    @Test fun aLinkWinsOverAGroupAndAMissingGroupMeansNoGroup() {
        val lanes = laneTasks(listOf(t("a", group = "G1", vendor = "V1", vendorName = "Acme"), t("b", group = "deleted")), groups)
        assertEquals(listOf("v:V1" to listOf("a"), "none" to listOf("b")), lanes.map { it.key to it.tasks.map { x -> x.id } })
    }

    @Test fun withinAGroupTheWebsiteOrderThenNewestFirstNotDueDate() {
        val lanes = laneTasks(listOf(
            t("late", group = "G1", due = "2026-12-01", created = "2026-12-01T00:00:00Z"),
            t("soon", group = "G1", due = "2026-12-30", created = "2026-12-05T00:00:00Z"),
            t("pinned", group = "G1", order = 1.0, created = "2026-11-01T00:00:00Z"),
            t("first", group = "G1", order = 0.0, created = "2026-10-01T00:00:00Z"),
        ), groups)
        assertEquals(listOf("first", "pinned", "soon", "late"), lanes.single().tasks.map { it.id })
    }

    @Test fun theFilterKeepsOnlyChosenGroupsDoneIncluded() {
        val tasks = listOf(t("a"), t("b", group = "G1"), t("c", group = "G1", done = true), t("d", group = "G2", done = true))
        val lanes = laneTasks(tasks, groups, shown = setOf("g:G1"))
        assertEquals(listOf("g:G1" to listOf("b"), "done" to listOf("c")), lanes.map { it.key to it.tasks.map { x -> x.id } })
        assertEquals(laneTasks(tasks, groups), laneTasks(tasks, groups, shown = emptySet())) // nothing chosen = everything
    }

    @Test fun filterChoicesListEveryGroupEvenEmptyOnes() {
        val options = laneOptions(listOf(t("a"), t("e", vendor = "V1", vendorName = "Acme")), groups)
        assertEquals(listOf("g:G3", "g:G1", "g:G2", "v:V1", "none"), options.map { it.key })
        assertEquals(listOf(0, 0, 0, 1, 1), options.map { it.open })
    }
}
