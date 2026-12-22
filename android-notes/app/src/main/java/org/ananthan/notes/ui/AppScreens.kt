package org.ananthan.notes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import org.ananthan.notes.AppContainer
import org.ananthan.notes.ui.page.PageActions
import org.ananthan.notes.ui.page.PageScreen
import org.ananthan.notes.ui.page.PageViewModel
import org.ananthan.notes.ui.page.shareSessionWithReader

/** Screens for page viewing, editing, new pages and settings. */
class AppScreens(private val c: AppContainer) {
    val extra = ExtraScreens(
        page = { id, nav ->
            val vm = viewModel(key = "page-$id") { PageViewModel(id, c.repo, c.tasks, c.session, c.online, c::requestSync, c.attachments) }
            val ui by vm.state.collectAsStateWithLifecycle()
            LaunchedEffect(Unit) { shareSessionWithReader(c.session.cookie()) }
            val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
            PageScreen(ui, id, dark, PageActions(
                onBack = { nav.popBackStack() },
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onEdit = null,
                onStar = vm::toggleStar,
                onFlag = vm::toggleFlag,
                onRetry = vm::refresh,
                onTaskDone = vm::setTaskDone,
                onAttach = { files -> files.forEach { f -> vm.attach(f.name, f.mime, f.open) } },
                onRemoveFile = vm::removeFile,
                onCancelUpload = vm::cancelUpload,
                onRetryUpload = vm::retryUpload,
                onReloadFiles = vm::loadFiles,
                onNoticeShown = vm::noticeShown,
            ))
        },
        edit = { _, _, _ -> Soon("Editor") },
        newPage = { _, _, _, _ -> Soon("New page") },
        settings = { Soon("Settings") },
        activity = { Soon("Activity") },
    )
}

@Composable
private fun Soon(what: String) = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(what) }
