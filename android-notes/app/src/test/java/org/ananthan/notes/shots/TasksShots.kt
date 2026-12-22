package org.ananthan.notes.shots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Modifier
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.tasks.Subtask
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.DONE
import org.ananthan.notes.tasks.MyGroup
import org.ananthan.notes.tasks.laneOptions
import org.ananthan.notes.tasks.laneTasks
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.tasks.TasksUi
import org.junit.Test
import java.time.LocalDate

class TasksShots : ScreenShots() {
    private val today = LocalDate.now()
    private val groups = listOf(MyGroup("G1", "Home"), MyGroup("G2", "Side project"))
    private val tasks = listOf(
        TaskEntity("1", "Pay the electricity bill", "High", today.minusDays(2).toString(), taskGroupId = "G1"),
        TaskEntity("2", "Send revised SOW to Sarah", "Medium", today.toString(), subtasks = listOf(Subtask("a", "Draft", true), Subtask("b", "Review", false)),
            vendorId = "V1", vendorName = "Acme Corp"),
        TaskEntity("3", "Call the plumber about the leak", "None", today.toString(), taskGroupId = "G1"),
        TaskEntity("4", "Groceries", "Low", today.plusDays(1).toString(), subtasks = listOf(Subtask("m", "Milk"), Subtask("e", "Eggs"), Subtask("br", "Bread")), taskGroupId = "G1"),
        TaskEntity("5", "Renew passport", "None", null),
        TaskEntity("7", "Review rate card", "None", today.plusDays(4).toString(), vendorId = "V1", vendorName = "Acme Corp"),
        TaskEntity("8", "Sketch landing page", "Low", null, taskGroupId = "G2"),
        TaskEntity("9", "Write launch email", "None", today.plusDays(9).toString(), taskGroupId = "G2"),
        TaskEntity("10", "Book dentist", "None", null),
        TaskEntity("6", "Book train to Kandy", "None", null, done = true, completedAt = "2026-12-21T08:00:00Z", taskGroupId = "G1"),
    )
    private val ui = TasksUi(laneTasks(tasks, groups), laneOptions(tasks, groups), collapsed = setOf(DONE), openToday = 2, overdue = 1,
        session = SessionState.SignedIn, pending = 1, loaded = true, todayKey = today.toString())

    @Test fun tasks() = shot("tasks") {
        Scaffold(bottomBar = { BottomBar(Tab.Tasks) {} }) { p -> Box(Modifier.padding(p)) { TasksScreen(ui, TasksActions(), "ananthan") } }
    }
    @Test fun tasksDark() = shot("tasks-dark", dark = true) {
        Scaffold(bottomBar = { BottomBar(Tab.Tasks) {} }) { p -> Box(Modifier.padding(p)) { TasksScreen(ui, TasksActions(), "ananthan") } }
    }
}
