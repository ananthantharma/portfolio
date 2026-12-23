package org.ananthan.notes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import org.ananthan.notes.ui.newpage.NewPageViewModel
import org.ananthan.notes.ui.newpage.NewPageScreen
import org.ananthan.notes.ui.editor.EditorViewModel
import org.ananthan.notes.ui.editor.EditorScreen
import org.ananthan.notes.ui.editor.EditorActions
import org.ananthan.notes.data.DEFAULT_TAB
import android.net.Uri
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.runtime.remember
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
            // A page made on the phone just reached the website under a new id: show that one
            LaunchedEffect(ui.movedTo) {
                val to = ui.movedTo ?: return@LaunchedEffect
                val here = nav.currentBackStackEntry?.destination?.id
                if (nav.currentBackStackEntry?.arguments?.getString("id") == id) nav.navigate(Routes.page(to)) { if (here != null) popUpTo(here) { inclusive = true } }
            }
            val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
            PageScreen(ui, id, dark, PageActions(
                onBack = { nav.popBackStack() },
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onEdit = { key -> nav.navigate(Routes.edit(id, key)) },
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
        edit = { pageId, key, nav ->
            val vm = viewModel(key = "edit-$pageId-$key") { EditorViewModel(pageId, key, c.repo, c::requestSync, c.appScope) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val uri = LocalUriHandler.current
            EditorScreen(ui, EditorActions(vm::baseline, vm::changed, { nav.popBackStack() },
                { uri.openUri("https://www.ananthan.org/notes?pageId=" + Uri.encode(pageId)) }))
        },
        newPage = { sectionId, notebookId, quick, nav ->
            val vm = viewModel(key = "new-$sectionId-$notebookId-$quick") { NewPageViewModel(c.repo, sectionId, notebookId, c::requestSync) }
            val notebooks by remember { c.repo.notebooks() }.collectAsStateWithLifecycle(emptyList())
            val stamp = remember { java.text.SimpleDateFormat("d MMM yyyy, HH:mm", java.util.Locale.getDefault()).format(java.util.Date()) }
            NewPageScreen(if (quick) "Quick note – $stamp" else "", if (quick) notebooks else null,
                onCreate = { title, pickedNotebook ->
                    val made: (String) -> Unit = { id ->
                        val here = nav.currentBackStackEntry?.destination?.id
                        nav.navigate(Routes.page(id)) { if (here != null) popUpTo(here) { inclusive = true } }
                        nav.navigate(Routes.edit(id, DEFAULT_TAB))
                    }
                    vm.create(title, pickedNotebook, made)
                },
                onBack = { nav.popBackStack() })
        },
        settings = { Soon("Settings") },
        activity = { Soon("Activity") },
    )
}

@Composable
private fun Soon(what: String) = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(what) }
