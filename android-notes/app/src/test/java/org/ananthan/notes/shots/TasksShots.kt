package org.ananthan.notes.shots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Modifier
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.tasks.Subtask
import org.ananthan.notes.tasks.TaskEntity
import org.ananthan.notes.tasks.groupTasks
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.tasks.TasksUi
import org.junit.Test
import java.time.LocalDate

class TasksShots : ScreenShots() {
    private val today = LocalDate.now()
    private val tasks = listOf(
        TaskEntity("1", "Pay the electricity bill", "High", today.minusDays(2).toString()),
        TaskEntity("2", "Send revised SOW to Sarah", "Medium", today.toString(), subtasks = listOf(Subtask("a", "Draft", true), Subtask("b", "Review", false)),
            sourcePageId = "P1", sourcePageTitle = "Weekly sync"),
        TaskEntity("3", "Call the plumber about the leak", "None", today.toString()),
        TaskEntity("4", "Groceries", "Low", today.plusDays(1).toString(), subtasks = listOf(Subtask("m", "Milk"), Subtask("e", "Eggs"), Subtask("br", "Bread"))),
        TaskEntity("5", "Renew passport", "None", null),
        TaskEntity("6", "Book train to Kandy", "None", null, done = true, completedAt = "2026-12-21T08:00:00Z"),
    )
    private val ui = groupTasks(tasks, today).let { g ->
        TasksUi(g, openToday = 2, overdue = 1, session = SessionState.SignedIn, pending = 1, loaded = true)
    }

    @Test fun tasks() = shot("tasks") {
        Scaffold(bottomBar = { BottomBar(Tab.Tasks) {} }) { p -> Box(Modifier.padding(p)) { TasksScreen(ui, TasksActions(), "ananthan") } }
    }
    @Test fun tasksDark() = shot("tasks-dark", dark = true) {
        Scaffold(bottomBar = { BottomBar(Tab.Tasks) {} }) { p -> Box(Modifier.padding(p)) { TasksScreen(ui, TasksActions(), "ananthan") } }
    }
}
