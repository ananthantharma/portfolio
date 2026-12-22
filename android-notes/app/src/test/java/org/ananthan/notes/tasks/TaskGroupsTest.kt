package org.ananthan.notes.tasks

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class TaskGroupsTest {
    private val today = LocalDate.parse("2026-12-22")
    private fun t(id: String, due: String? = null, done: Boolean = false, priority: String = "None", completedAt: String? = null) =
        TaskEntity(id, id, priority, due, done = done, completedAt = completedAt)

    @Test
    fun groupsByWhenTheyAreDue() {
        val groups = groupTasks(listOf(
            t("later", "2026-12-30"), t("over", "2026-12-20"), t("today", "2026-12-22"), t("none"),
            t("tomorrow", "2026-12-23"), t("done", "2026-12-01", done = true, completedAt = "2026-12-21T08:00:00Z"),
        ), today)
        assertEquals(listOf(TaskGroup.Overdue, TaskGroup.Today, TaskGroup.Upcoming, TaskGroup.NoDate, TaskGroup.Done), groups.map { it.first })
        assertEquals(listOf("tomorrow", "later"), groups.first { it.first == TaskGroup.Upcoming }.second.map { it.id })
    }

    @Test
    fun higherPriorityFirstWithinADay() {
        val today = groupTasks(listOf(t("a", "2026-12-22", priority = "Low"), t("b", "2026-12-22", priority = "High"), t("c", "2026-12-22")), today)
        assertEquals(listOf("b", "a", "c"), today.single().second.map { it.id })
    }

    @Test
    fun latestFinishedFirstInDone() {
        val done = groupTasks(listOf(t("old", done = true, completedAt = "2026-12-01T00:00:00Z"), t("new", done = true, completedAt = "2026-12-21T00:00:00Z")), today)
        assertEquals(listOf("new", "old"), done.single().second.map { it.id })
    }

    @Test
    fun emptyGroupsAreLeftOut() = assertEquals(emptyList<Any>(), groupTasks(emptyList(), today))
}
