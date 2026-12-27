package org.ananthan.notes.ui

import android.net.Uri
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalUriHandler
import androidx.datastore.preferences.core.edit
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.ananthan.notes.AppContainer
import org.ananthan.notes.BuildConfig
import org.ananthan.notes.auth.SessionState
import org.ananthan.notes.data.DEFAULT_TAB
import org.ananthan.notes.ui.editor.EditorActions
import org.ananthan.notes.ui.editor.EditorScreen
import org.ananthan.notes.ui.editor.EditorViewModel
import org.ananthan.notes.ui.newpage.NewPageScreen
import org.ananthan.notes.ui.newpage.NewPageViewModel
import org.ananthan.notes.ui.page.PageActions
import org.ananthan.notes.ui.page.PageScreen
import org.ananthan.notes.ui.page.PageViewModel
import org.ananthan.notes.ui.page.shareSessionWithReader
import org.ananthan.notes.ui.settings.SettingsActions
import org.ananthan.notes.ui.settings.SettingsScreen
import org.ananthan.notes.ui.settings.SettingsUi
import org.ananthan.notes.ui.settings.cameOfSync
import org.ananthan.notes.ui.theme.isDark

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
            val appearance by c.appearance.collectAsStateWithLifecycle()
            PageScreen(ui, id, MaterialTheme.isDark, PageActions(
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
                onTaskEdit = { task, f -> vm.editTask(task, f.title, f.notes, f.priority, f.dueDay) },
                onTaskItem = vm::tickTaskItem,
                onTaskNewItem = vm::addTaskItem,
                onAddTask = vm::addTask,
            ), appearance.size.zoom)
        },
        edit = { pageId, key, nav ->
            val vm = viewModel(key = "edit-$pageId-$key") { EditorViewModel(pageId, key, c.repo, c::requestSync, c.appScope) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val uri = LocalUriHandler.current
            EditorScreen(ui, EditorActions(vm::baseline, vm::changed, { nav.popBackStack() },
                { uri.openUri("https://www.ananthan.org/notes?pageId=" + Uri.encode(pageId)) }), zoom = c.appearance.collectAsStateWithLifecycle().value.size.zoom)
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
        settings = { nav -> Settings(c, nav) },
    )
}

@Composable
private fun Settings(c: AppContainer, nav: NavHostController) {
    val uri = LocalUriHandler.current
    val scope = rememberCoroutineScope()
    val account by c.session.account.collectAsStateWithLifecycle()
    val session by c.session.state.collectAsStateWithLifecycle()
    val online by c.online.collectAsStateWithLifecycle()
    val changes by remember { c.waiting() }.collectAsStateWithLifecycle(0)
    val files by remember { c.attachments.allPending() }.collectAsStateWithLifecycle(emptyList())
    val problems by remember { c.repo.syncProblems() }.collectAsStateWithLifecycle(emptyList())
    val appearance by c.appearance.collectAsStateWithLifecycle()
    var syncing by remember { mutableStateOf(false) }
    /** Whether the last sync you asked for got through to the website. */
    var reached by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(Unit) {
        c.syncEvents.collect { r ->
            syncing = false
            reached = !r.offline
        }
    }
    val signIn = LocalSignIn.current
    SettingsScreen(
        SettingsUi(account, session == SessionState.SignedIn, changes, files.size, online, syncing, reached?.let { cameOfSync(it, changes + files.size) }, problems, appearance, BuildConfig.VERSION_NAME),
        SettingsActions(
            onBack = { nav.popBackStack() },
            onSignIn = signIn,
            onSync = { syncing = true; reached = null; c.requestSync(); scope.launch { delay(30_000); syncing = false } },
            onOpenPage = { nav.navigate(Routes.page(it)) },
            onLook = { scope.launch { c.appearancePrefs.setLook(it) } },
            onSize = { scope.launch { c.appearancePrefs.setSize(it) } },
            onWebsite = { uri.openUri(BuildConfig.BASE_URL) },
            onSignOut = c::clearPhone,
        ),
    )
}

/** Starts Google sign-in in the browser. */
val LocalSignIn = staticCompositionLocalOf<() -> Unit> { {} }
