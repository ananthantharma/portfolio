package org.ananthan.notes.ui

import android.net.Uri
import androidx.compose.animation.AnimatedContentTransitionScope.SlideDirection
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.compose.currentBackStackEntryAsState
import org.ananthan.notes.ui.common.BottomBar
import org.ananthan.notes.ui.common.Tab
import org.ananthan.notes.stocks.StockPrefs
import org.ananthan.notes.ui.stocks.StockDetailActions
import org.ananthan.notes.ui.stocks.StockDetailScreen
import org.ananthan.notes.ui.stocks.StockDetailViewModel
import org.ananthan.notes.ui.stocks.StocksActions
import org.ananthan.notes.ui.stocks.StocksScreen
import org.ananthan.notes.ui.stocks.StocksViewModel
import org.ananthan.notes.ui.tasks.TaskViewPrefs
import org.ananthan.notes.ui.tasks.TasksActions
import org.ananthan.notes.ui.tasks.TasksScreen
import org.ananthan.notes.ui.tasks.TasksViewModel
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kotlinx.coroutines.launch
import androidx.compose.ui.graphics.asImageBitmap
import org.ananthan.notes.AppContainer
import org.ananthan.notes.ui.common.guarded
import org.ananthan.notes.ui.home.HomeActions
import org.ananthan.notes.ui.home.HomeScreen
import org.ananthan.notes.ui.home.HomeViewModel
import org.ananthan.notes.ui.lists.PageList
import org.ananthan.notes.ui.lists.PageListScreen
import org.ananthan.notes.ui.notebook.NotebookScreen
import org.ananthan.notes.ui.notebook.NotebookViewModel
import org.ananthan.notes.ui.search.SearchScreen
import org.ananthan.notes.ui.search.SearchViewModel
import org.ananthan.notes.ui.section.SectionScreen
import org.ananthan.notes.ui.section.SectionViewModel

object Routes {
    const val STOCKS = "stocks"
    const val STOCK = "stock/{symbol}"
    const val TRADES = "stocks/trades"
    fun stock(symbol: String) = "stock/" + android.net.Uri.encode(symbol)
    const val HOME = "home"
    const val SEARCH = "search"
    const val SETTINGS = "settings"
    const val QUICK = "quick"
    const val TASKS = "tasks"
    const val ACTIVITY = "activity"
    const val REMEMBER = "remember"
    const val CONTACTS = "contacts"
    const val BOOKMARKS = "bookmarks"
    const val INVOICES = "invoices"
    const val GREETINGS = "greetings"
    fun notebook(id: String) = "notebook/${Uri.encode(id)}"
    fun section(id: String) = "section/${Uri.encode(id)}"
    fun page(id: String) = "page/${Uri.encode(id)}"
    fun list(list: PageList) = "list/${list.route}"
    fun newPage(sectionId: String?, notebookId: String?) =
        "new?section=${Uri.encode(sectionId.orEmpty())}&notebook=${Uri.encode(notebookId.orEmpty())}"
    fun edit(pageId: String, key: String) = "edit/${Uri.encode(pageId)}/${Uri.encode(key)}"
}

/** Screens shown by [NotesNav] for routes added in later tasks. */
data class ExtraScreens(
    val page: @Composable (id: String, nav: NavHostController) -> Unit,
    val edit: @Composable (pageId: String, key: String, nav: NavHostController) -> Unit,
    val newPage: @Composable (sectionId: String?, notebookId: String?, quick: Boolean, nav: NavHostController) -> Unit,
    val settings: @Composable (nav: NavHostController) -> Unit,
    val activity: @Composable (nav: NavHostController) -> Unit,
)

@Composable
fun NotesNav(c: AppContainer, onSignIn: () -> Unit, extra: ExtraScreens, nav: NavHostController = rememberNavController(), start: String = Routes.TASKS) {
    val dur = 280
    val entry by nav.currentBackStackEntryAsState()
    val currentTab = Tab.entries.firstOrNull { it.route == entry?.destination?.route }
    // Something shared into the app opens Tasks, where it becomes a task
    val sharedIn by c.shared.collectAsStateWithLifecycle()
    androidx.compose.runtime.LaunchedEffect(sharedIn) {
        if (sharedIn != null && entry?.destination?.route != Routes.TASKS) nav.navigate(Routes.TASKS) { popUpTo(Routes.TASKS) { inclusive = false }; launchSingleTop = true }
    }
    val parkedCount by c.remember.count().collectAsStateWithLifecycle(0)
    Scaffold(
        bottomBar = {
            if (currentTab != null) BottomBar(currentTab, mapOf(Tab.Remember to parkedCount)) { tab ->
                nav.navigate(tab.route) {
                    popUpTo(Routes.TASKS) { saveState = true }
                    launchSingleTop = true
                    restoreState = true
                }
            }
        },
        contentWindowInsets = WindowInsets(0),
    ) { padding ->
    NavHost(
        navController = nav,
        startDestination = start,
        modifier = Modifier.padding(padding).consumeWindowInsets(padding),
        enterTransition = { slideIntoContainer(SlideDirection.Start, tween(dur)) + fadeIn(tween(dur)) },
        exitTransition = { fadeOut(tween(dur / 2)) },
        popEnterTransition = { fadeIn(tween(dur)) },
        popExitTransition = { slideOutOfContainer(SlideDirection.End, tween(dur)) + fadeOut(tween(dur)) },
    ) {
        composable(Routes.HOME) {
            val vm = viewModel { HomeViewModel(c.repo, c.session, c.online, c::requestSync) }
            val ui by vm.state.collectAsStateWithLifecycle()
            HomeScreen(ui, HomeActions(
                onSearch = { nav.navigate(Routes.SEARCH) },
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onOpenNotebook = { nav.navigate(Routes.notebook(it)) },
                onQuickNote = { nav.navigate(Routes.QUICK) },
                onSettings = { nav.navigate(Routes.SETTINGS) },
                onSignIn = onSignIn,
                onRefresh = { vm.refresh(); c.requestSync() },
                onStarred = { nav.navigate(Routes.list(PageList.Starred)) },
                onFlagged = { nav.navigate(Routes.list(PageList.Flagged)) },
                onGreetings = { nav.navigate(Routes.GREETINGS) },
            ))
        }
        composable("notebook/{id}", listOf(navArgument("id") { type = NavType.StringType })) { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val vm = viewModel { NotebookViewModel(id, c.repo, c.session, c.online) }
            val ui by vm.state.collectAsStateWithLifecycle()
            NotebookScreen(ui, onBack = { nav.popBackStack() }, onRefresh = vm::refresh,
                onOpenSection = { nav.navigate(Routes.section(it)) },
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onNewPage = { nav.navigate(Routes.newPage(null, id)) })
        }
        composable("section/{id}", listOf(navArgument("id") { type = NavType.StringType })) { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val vm = viewModel { SectionViewModel(id, c.repo, c.session, c.online) }
            val ui by vm.state.collectAsStateWithLifecycle()
            SectionScreen(ui, onBack = { nav.popBackStack() }, onRefresh = vm::refresh,
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onNewPage = { nav.navigate(Routes.newPage(id, null)) })
        }
        composable(Routes.SEARCH) {
            val vm = viewModel { SearchViewModel(c.repo, c.online) }
            val ui by vm.state.collectAsStateWithLifecycle()
            SearchScreen(ui, vm::onQuery, onBack = { nav.popBackStack() }, onOpenPage = { nav.navigate(Routes.page(it)) })
        }
        composable("list/{kind}") { entry ->
            val list = PageList.entries.firstOrNull { it.route == entry.arguments?.getString("kind") } ?: PageList.Starred
            val flow = when (list) {
                PageList.Starred -> c.repo.starred()
                PageList.Flagged -> c.repo.flagged()
                PageList.Recent -> c.repo.recent(20)
            }
            val pages by flow.collectAsStateWithLifecycle(emptyList())
            val scope = rememberCoroutineScope()
            val refresh: () -> Unit = {
                scope.launch { guarded(c.session) { if (list == PageList.Flagged) c.repo.refreshFlagged() else c.repo.refreshNotebooks() } }
            }
            androidx.compose.runtime.LaunchedEffect(list) { refresh() }
            PageListScreen(list, pages, onBack = { nav.popBackStack() }, onRefresh = refresh, refreshing = false,
                onOpenPage = { nav.navigate(Routes.page(it)) })
        }
        composable("page/{id}") { entry -> extra.page(entry.arguments?.getString("id").orEmpty(), nav) }
        composable("edit/{pageId}/{key}") { entry ->
            extra.edit(entry.arguments?.getString("pageId").orEmpty(), entry.arguments?.getString("key").orEmpty(), nav)
        }
        composable("new?section={section}&notebook={notebook}", listOf(
            navArgument("section") { type = NavType.StringType; defaultValue = "" },
            navArgument("notebook") { type = NavType.StringType; defaultValue = "" },
        )) { entry ->
            extra.newPage(entry.arguments?.getString("section")?.ifEmpty { null }, entry.arguments?.getString("notebook")?.ifEmpty { null }, false, nav)
        }
        composable(Routes.QUICK) { extra.newPage(null, null, true, nav) }
        composable(Routes.SETTINGS) { extra.settings(nav) }
        composable(Routes.TASKS) {
            val vm = viewModel { TasksViewModel(c.tasks, c.session, c.online, c::requestSync, TaskViewPrefs(c.prefs), c.attachments) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val account by c.session.account.collectAsStateWithLifecycle()
            val uploads by vm.uploads.collectAsStateWithLifecycle()
            val shared by c.shared.collectAsStateWithLifecycle()
            TasksScreen(ui, TasksActions(
                onRefresh = { vm.refresh(); c.requestSync() },
                onToggle = vm::setDone,
                onToggleItem = vm::toggleSubtask,
                onAddItem = vm::addSubtask,
                onEdit = { id, f -> vm.edit(id, f.title, f.notes, f.priority, f.dueDay) },
                onAdd = { vm.add(it) },
                onHeard = { vm.heard(it) },
                onEditDraft = vm::updateDraft,
                onRemoveDraft = vm::removeDraft,
                onSaveDrafts = vm::saveDrafts,
                onDismissReview = vm::dismissReview,
                onOpenPage = { nav.navigate(Routes.page(it)) },
                onSignIn = onSignIn,
                onSettings = { nav.navigate(Routes.SETTINGS) },
                onToggleLane = vm::toggleCollapsed,
                onAllLanes = vm::setAllCollapsed,
                onShown = vm::setShown,
                onAddWithFiles = { d, files -> vm.add(d, picked = files) },
                onCapture = { text, image -> vm.capture(text, image) },
                onAttachImage = vm::setAttachImage,
                onNoticeShown = vm::noticeShown,
                onAttach = { id, files -> files.forEach { f -> vm.attach(id, f.name, f.mime, f.open) } },
                onRemoveFile = vm::removeFile,
                onCancelUpload = vm::cancelUpload,
                onRetryUpload = vm::retryUpload,
                onSharedUsed = { c.shared.value = null },
            ), account, uploads, shared)
        }
        composable(Routes.ACTIVITY) { extra.activity(nav) }
        composable(Routes.REMEMBER) {
            val vm = viewModel { org.ananthan.notes.ui.remember.RememberViewModel(c.remember, c::requestSync) }
            val tasksVm = viewModel(key = "remember-tasks") { TasksViewModel(c.tasks, c.session, c.online, c::requestSync, TaskViewPrefs(c.prefs), c.attachments) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val tasksUi by tasksVm.state.collectAsStateWithLifecycle()
            val ctx = androidx.compose.ui.platform.LocalContext.current
            val scope = androidx.compose.runtime.rememberCoroutineScope()
            org.ananthan.notes.ui.remember.RememberScreen(ui, org.ananthan.notes.ui.remember.RememberActions(
                onAddNote = vm::addNote,
                onAddPicture = { vm.addPicture(it) },
                onEdit = vm::setText,
                onDelete = vm::delete,
                onUndo = vm::undo,
                onUndoShown = vm::undoShown,
                onNoticeShown = vm::noticeShown,
                onRefresh = vm::refresh,
                picture = vm::picture,
                onMakeTask = { item -> vm.startTask(item.id); scope.launch { tasksVm.capture(org.ananthan.notes.ui.remember.taskText(item), org.ananthan.notes.ui.remember.taskPicture(item, vm.picture(item)),
                    fallbackTitle = org.ananthan.notes.ui.remember.fallbackTitle(item)) } },
                onOpenFile = { item, f -> scope.launch { org.ananthan.notes.ui.remember.openFile(ctx, vm.download(item, f, java.io.File(ctx.cacheDir, "remember-open")), f.mime) } },
            )) {
                if (ui.sorting != null) org.ananthan.notes.ui.remember.MakeTaskSheet(tasksUi.thinking, tasksUi.review,
                    onAttachImage = tasksVm::setAttachImage, onEditDraft = tasksVm::updateDraft, onRemoveDraft = tasksVm::removeDraft,
                    onSave = { tasksVm.saveDrafts(); vm.taskSaved() },
                    onDismiss = { tasksVm.dismissReview(); vm.taskCancelled() })
            }
        }
        composable(Routes.CONTACTS) {
            val vm = viewModel(key = "contacts") {
                org.ananthan.notes.ui.records.RecordsViewModel(org.ananthan.notes.records.RecordKind.Contact, c.records, c.api.contacts, c::requestSync,
                    { org.ananthan.notes.ui.records.contactSort(it) }, { org.ananthan.notes.ui.records.contactSearch(it) })
            }
            val ui by vm.state.collectAsStateWithLifecycle()
            androidx.compose.runtime.LaunchedEffect(Unit) { vm.refresh() }
            org.ananthan.notes.ui.records.ContactsScreen(ui, org.ananthan.notes.ui.records.ContactActions(
                onSearch = vm::search, onCreate = { vm.create(it) }, onUpdate = { id, ch -> vm.update(id, ch) }, onDelete = { vm.delete(it) },
                onUndo = { vm.undo() }, onUndoShown = vm::undoShown, onNoticeShown = vm::noticeShown, onRefresh = { vm.refresh() },
                onRead = { text, image -> c.api.readContact(text, image?.bytes, image?.mime) },
                onGreetings = { nav.navigate(Routes.GREETINGS) },
            ))
        }
        composable(Routes.BOOKMARKS) {
            val vm = viewModel(key = "bookmarks") {
                org.ananthan.notes.ui.records.RecordsViewModel(org.ananthan.notes.records.RecordKind.Bookmark, c.records, c.api.bookmarks, c::requestSync,
                    { org.ananthan.notes.ui.records.bookmarkSort(it) }, { org.ananthan.notes.ui.records.bookmarkSearch(it) })
            }
            val ui by vm.state.collectAsStateWithLifecycle()
            val scope = androidx.compose.runtime.rememberCoroutineScope()
            androidx.compose.runtime.LaunchedEffect(Unit) { vm.refresh() }
            org.ananthan.notes.ui.records.BookmarksScreen(ui, org.ananthan.notes.ui.records.BookmarkActions(
                onSearch = vm::search, onCreate = { vm.create(it) }, onUpdate = { id, ch -> vm.update(id, ch) }, onDelete = { vm.delete(it) },
                onUndo = { vm.undo() }, onUndoShown = vm::undoShown, onNoticeShown = vm::noticeShown, onRefresh = { vm.refresh() },
                onOpened = { rec -> rec.serverId?.let { id -> scope.launch { c.api.bookmarkOpened(id) } } },
                preview = { c.api.linkPreview(it) },
                icon = { c.webIcons.icon(it) },
                thumb = { rec -> rec.serverId?.let { id -> c.api.bookmarkThumb(id) }?.let { b ->
                    android.graphics.BitmapFactory.decodeByteArray(b, 0, b.size)?.asImageBitmap() } },
            ))
        }
        composable(Routes.STOCKS) {
            val vm = viewModel { StocksViewModel(c.stocks, c.session, c.online, StockPrefs(c.prefs)) }
            val ui by vm.state.collectAsStateWithLifecycle()
            StocksScreen(ui, StocksActions(
                onRefresh = vm::refresh, onUpdatePrices = vm::updatePrices, onDisplay = vm::setDisplay, onRange = vm::setRange,
                onDismissAlert = vm::dismissAlert, onOpen = { nav.navigate(Routes.stock(it)) }, onSearch = vm::search, onAdd = vm::add,
                onMessageShown = vm::messageShown, onPortfolio = vm::setPortfolio, onChart = vm::setChart,
                onAllTrades = { nav.navigate(Routes.TRADES) }, onEditTrade = vm::editTrade, onDeleteTrade = vm::deleteTrade,
            ))
        }
        composable(Routes.INVOICES) {
            val vm = viewModel { org.ananthan.notes.ui.invoices.InvoicesViewModel(c.invoices) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val uri = androidx.compose.ui.platform.LocalUriHandler.current
            org.ananthan.notes.ui.invoices.InvoicesScreen(ui, org.ananthan.notes.ui.invoices.InvoicesActions(
                onYear = vm::setYear, onQuery = vm::setQuery, onMore = vm::loadMore, onRefresh = vm::refresh,
                onPicture = vm::addPicture, onManual = vm::startManual, onEditDraft = vm::editDraft, onSaveDraft = vm::saveDraft,
                onRetryUpload = vm::retryUpload, onCloseDraft = vm::closeDraft, onSave = vm::save, onDelete = vm::delete,
                onMessageShown = vm::dismissMessage, thumb = vm::thumb, picture = vm::picture,
                onOpenLink = { runCatching { uri.openUri(it) } },
            ))
        }
        composable(Routes.GREETINGS) {
            val vm = viewModel { org.ananthan.notes.ui.greetings.GreetingsViewModel(c.greetings) }
            val ui by vm.state.collectAsStateWithLifecycle()
            org.ananthan.notes.ui.greetings.GreetingsScreen(ui, org.ananthan.notes.ui.greetings.GreetingsActions(
                onBack = { nav.popBackStack() }, onRefresh = vm::refresh, onPause = vm::setPaused, onSavePerson = vm::savePerson,
                onRemove = vm::setRemoved, onTick = vm::tick, onTickAll = vm::tickAll, onSaveHoliday = vm::saveHoliday,
                onDeleteHoliday = vm::deleteHoliday, onImport = vm::import, onMessageShown = vm::messageShown,
            ))
        }
        composable(Routes.TRADES) {
            val vm = viewModel(key = "trades") { StocksViewModel(c.stocks, c.session, c.online, StockPrefs(c.prefs)) }
            val ui by vm.state.collectAsStateWithLifecycle()
            val ctx = androidx.compose.ui.platform.LocalContext.current
            val scope = androidx.compose.runtime.rememberCoroutineScope()
            // A CSV exported from another app: read it here, then the website previews what it would add
            val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
                if (uri != null) scope.launch {
                    val text = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                        runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } }.getOrNull()
                    }
                    if (text != null) vm.previewImport(text)
                }
            }
            org.ananthan.notes.ui.stocks.TradesScreen(ui, org.ananthan.notes.ui.stocks.TradesActions(
                onBack = { nav.popBackStack() }, onPortfolio = vm::setPortfolio, onAdd = vm::addTrade, onEdit = vm::editTrade, onDelete = vm::deleteTrade,
                onPickFile = { runCatching { pick.launch(arrayOf("text/csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel", "application/octet-stream")) } },
                onConfirmImport = vm::confirmImport, onCancelImport = vm::cancelImport, onOpenStock = { nav.navigate(Routes.stock(it)) },
                onMessageShown = vm::messageShown, onRename = vm::renameSymbol,
            ))
        }
        composable(Routes.STOCK, arguments = listOf(navArgument("symbol") { type = NavType.StringType })) { entry ->
            val symbol = entry.arguments?.getString("symbol").orEmpty()
            val vm = viewModel(key = "stock-$symbol") { StockDetailViewModel(symbol, c.stocks, c.session) }
            val ui by vm.state.collectAsStateWithLifecycle()
            // Every trade moved to a new ticker: show that stock instead
            androidx.compose.runtime.LaunchedEffect(ui.renamedTo) {
                ui.renamedTo?.let { to -> nav.navigate(Routes.stock(to)) { popUpTo(Routes.STOCK) { inclusive = true } } }
            }
            StockDetailScreen(ui, StockDetailActions(
                onBack = { nav.popBackStack() }, onRange = vm::setRange, onAddTrade = vm::addTrade, onDeleteTrade = vm::deleteTrade, onEditTrade = vm::editTrade,
                onAddAlert = vm::addAlert, onDeleteAlert = vm::deleteAlert, onFollow = vm::follow, onUnfollow = vm::unfollow,
                onMessageShown = vm::messageShown, onRename = vm::renameSymbol,
            ), portfolios = org.ananthan.notes.stocks.portfolioNames(c.stocks.overview.collectAsStateWithLifecycle().value?.transactions.orEmpty()))
        }
    }
    }
}
