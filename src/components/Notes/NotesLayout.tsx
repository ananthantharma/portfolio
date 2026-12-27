'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the page's one frame; every part of it is memoized */
import {CheckCircleIcon, DocumentPlusIcon, FolderPlusIcon, LightBulbIcon, PlusIcon} from '@heroicons/react/24/outline';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {NOWHERE, Place, placeFromHash, placeToHash} from '@/lib/notes/place';
import type {Arrived, NotesPreload} from '@/lib/notes/preload';
import type {INotePage} from '@/models/NotePage';

import {PageBones} from '../Tasks/bones';
import TaskWorkspace from '../Tasks/TaskWorkspace';
import {OpenVendorContext, OpenWorkspaceNoteContext} from '../Tasks/WorkspaceNavigation';
import CategoryList from './CategoryList';
import NotebookOverview from './NotebookOverview';
import NotesHome from './NotesHome';
import SectionDashboard from './SectionDashboard';
import SectionPageList, {capital, nounOf} from './SectionPageList';
import Account from './shell/Account';
import {useBackCloses, useLayer} from './shell/backCloses';
import {Feedback} from './shell/feedback';
import styles from './shell/frame.module.css';
import ItemEditor from './shell/ItemEditor';
import lazyPart from './shell/lazyPart';
import {Anchor, MenuEntry, useMenu} from './shell/Menu';
import PhoneBar from './shell/PhoneBar';
import Resizer from './shell/Resizer';
import Sidebar from './shell/Sidebar';
import {NoteBones} from './shell/Skeleton';
import {readPinnedTools, savePinnedTools, ToolId} from './shell/tools';
import ToolsLauncher from './shell/ToolsLauncher';
import Tooltips from './shell/Tooltips';
import ToolWindows, {preloadTool, ToolWindowsHandle} from './shell/ToolWindows';
import TopBar, {Crumb} from './shell/TopBar';
import ui from './shell/ui.module.css';
import {LIST_WIDTH, useFrame} from './shell/useFrame';
import {PageEntry, storedPlace, useNotes} from './useNotes';

// The editor and the vendor, project and person pages are big: each downloads when first needed
const NoteEditor = lazyPart(() => import('./NoteEditor'), NoteBones);
const ProjectPage = lazyPart(() => import('./Vendor/ProjectPage'), NoteBones);
const PersonPage = lazyPart(() => import('./Vendor/PersonPage'), NoteBones);
const TasksView = lazyPart(
  () => import('../Tasks/TasksWindow'),
  () => <PageBones />,
);
const TasksWindow = lazyPart(() => import('../Tasks/TasksWindow'));
const LegacyTasksApp = lazyPart(() => import('../Tasks/TasksApp'), NoteBones);
const NewTaskWindow = lazyPart(() => import('../Tasks/TaskPage').then(m => m.NewTaskWindow));
const MovePageModal = lazyPart(() => import('./MovePageModal'));
const NotesSearch = lazyPart(() => import('./NotesSearch'));
const NO_PAGES: PageEntry[] = [];

/** With a note to show, its editor is needed at once: it starts loading before anything is drawn. */
if (typeof window !== 'undefined' && (placeFromHash(window.location.hash) || storedPlace()).pageId) NoteEditor.preload();

/** The whole notes page: what is open, and the parts of the frame around it. */
const NotesLayout = React.memo(function NotesLayout({arrived, isAdmin, preload, user}: {arrived: Arrived; isAdmin: boolean; preload?: NotesPreload; user: {email: string; name: string}}) {
  const {actions, at, failed, lists, note, notebook, noteFailed, recents, section} = useNotes(preload, arrived);
  const frame = useFrame();
  const {closeLayers, isFocus, isPhone, setBrowse, toggleFocus} = frame;
  const {place, view} = at;
  const {categoryId, pageId, sectionId} = place;
  const root = useRef<HTMLDivElement>(null);
  const windows = useRef<ToolWindowsHandle>(null);
  const openTool = useCallback((id: ToolId) => windows.current?.open(id), []);
  const openSettings = useCallback(() => windows.current?.open('settings'), []);

  // ─── Windows of this page itself ───────────────────────────────────────────
  const [search, setSearch] = useState<{query: string} | null>(null);
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [isTasksWindowOpen, setIsTasksWindowOpen] = useState(false);
  const [moving, setMoving] = useState<{id: string; title: string} | null>(null);
  const [making, setMaking] = useState<{anchor: Anchor; what: 'notebook' | 'section'} | null>(null);
  const openSearch = useCallback((query = '') => setSearch({query}), []);
  const openLauncher = useCallback(() => setIsLauncherOpen(true), []);
  const onMovePage = useCallback((page: PageEntry | INotePage) => setMoving({id: String(page._id), title: page.title || 'Untitled'}), []);
  const newNotebook = useCallback((event: React.MouseEvent) => setMaking({anchor: event.currentTarget as HTMLElement, what: 'notebook'}), []);
  const newSection = useCallback((event: React.MouseEvent) => setMaking({anchor: event.currentTarget as HTMLElement, what: 'section'}), []);

  const [pinned, setPinned] = useState(readPinnedTools);
  const togglePin = useCallback((id: ToolId) => {
    setPinned(prev => {
      const next = prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id];
      savePinnedTools(next);
      return next;
    });
  }, []);

  // The tasks tab stays as they left it once it has been opened
  const [isTasksOpened, setIsTasksOpened] = useState(view === 'tasks');
  const [isAdvanced, setIsAdvanced] = useState(false);
  useEffect(() => {
    if (view === 'tasks') setIsTasksOpened(true);
  }, [view]);

  // ─── What is open ──────────────────────────────────────────────────────────
  const kind = notebook?.kind || 'standard';
  const noun = nounOf(kind);
  /** The list the open page is in */
  const around = (sectionId ? lists.pages[sectionId] : categoryId ? lists.root[categoryId] : undefined) || NO_PAGES;
  const listed = pageId ? around.find(page => page._id === pageId) : undefined;
  const pageTitle = pageId ? note?.title || listed?.title || '' : '';
  const taskNote = useMemo(() => (pageId ? {id: pageId, title: pageTitle || 'Current note'} : null), [pageId, pageTitle]);
  const project = useMemo(
    () => (section && (kind === 'vendor' || kind === 'project') ? {_id: String(section._id), categoryId: String(section.categoryId), name: section.name} : null),
    [kind, section],
  );
  const crumbs = useMemo(() => {
    const steps: Crumb[] = [];
    if (notebook) steps.push({label: notebook.name, place: {...NOWHERE, categoryId}});
    if (section) steps.push({label: section.name, place: {categoryId, pageId: null, sectionId}});
    if (pageTitle) steps.push({label: pageTitle, place});
    return steps;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names decide, not the objects
  }, [notebook?.name, pageTitle, place, section?.name]);
  const title = view === 'tasks' ? 'Tasks' : pageTitle || section?.name || notebook?.name || 'Notes';
  /** Phones: an open note has its name on it, so the bar says where it is */
  const whereabouts = view === 'notes' && pageId ? section?.name || notebook?.name : undefined;
  useEffect(() => {
    document.title = title;
  }, [title]);

  /** Everything opens through here, so whatever lay over the page goes away. */
  const go = useCallback(
    (to: Place) => {
      closeLayers();
      actions.go(to);
    },
    [actions, closeLayers],
  );
  const openNoteById = useCallback(
    (id: string) => {
      closeLayers();
      setIsTasksWindowOpen(false);
      void actions.openById(id);
    },
    [actions, closeLayers],
  );
  const openResult = useCallback(
    (item: INotePage, tabId?: string) => {
      closeLayers();
      actions.openResult(item, tabId);
    },
    [actions, closeLayers],
  );
  const openVendor = useCallback(
    (id: string, notebookId?: string) => {
      setIsTasksWindowOpen(false);
      go({categoryId: notebookId || categoryId, pageId: null, sectionId: id});
    },
    [categoryId, go],
  );
  const showNotes = useCallback(() => {
    closeLayers();
    if (view === 'tasks') actions.showNotes();
    else actions.go(NOWHERE);
  }, [actions, closeLayers, view]);
  const showTasks = useCallback(() => {
    closeLayers();
    actions.showTasks();
  }, [actions, closeLayers]);
  const newNote = useCallback(() => {
    closeLayers();
    void actions.newNote();
  }, [actions, closeLayers]);

  // ─── Adding things ─────────────────────────────────────────────────────────
  const newMenu = useMenu();
  const {open: openMenu} = newMenu;
  const openNewMenu = useCallback(
    (event: React.MouseEvent) => {
      const anchor = event.currentTarget as HTMLElement;
      const entries: MenuEntry[] = [
        !!section && !!categoryId && {label: `Page in ${section.name}`, Icon: DocumentPlusIcon, onSelect: newNote},
        !!notebook && {label: `Page in ${notebook.name}`, Icon: DocumentPlusIcon, hint: 'No section', onSelect: () => void actions.addPage({categoryId: String(notebook._id), sectionId: null}, {title: 'New Page'}).then(closeLayers)},
        {label: 'Quick note', Icon: DocumentPlusIcon, hint: 'Other Notes', onSelect: () => void actions.quickNote().then(closeLayers)},
        {label: 'Remember something', Icon: LightBulbIcon, onSelect: () => openTool('remember')},
        {kind: 'separator'},
        !!notebook && {label: `${capital(noun.one)} in ${notebook.name}`, Icon: FolderPlusIcon, onSelect: () => setMaking({anchor, what: 'section'})},
        {label: 'Notebook', Icon: PlusIcon, onSelect: () => setMaking({anchor, what: 'notebook'})},
        {label: 'Task', Icon: CheckCircleIcon, onSelect: () => setIsNewTaskOpen(true)},
      ];
      openMenu(event, entries, 'New', 'end');
    },
    [actions, categoryId, closeLayers, newNote, notebook, noun.one, openMenu, openTool, section],
  );

  // ─── Keys and pointer ──────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The editor and open windows answer first (Ctrl+K in a note makes a link)
      if (e.defaultPrevented || e.isComposing) return;
      const isMod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      const key = e.key.toLowerCase();
      if (isMod && key === 'k') setSearch(open => open || {query: ''});
      else if (isMod && key === '\\') toggleFocus();
      else if (isMod && key === 'n') newNote();
      else if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') windows.current?.toggle('prompts');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newNote, toggleFocus]);

  // A note the pointer rests on starts loading before the click
  const warming = useRef<{id: string; timer: ReturnType<typeof setTimeout>} | null>(null);
  const warm = useCallback(
    (event: React.PointerEvent) => {
      // The same for a window, whose button carries its name
      const tool = (event.target as HTMLElement).closest<HTMLElement>('[data-tool]')?.dataset.tool;
      if (tool === 'search') NotesSearch.preload();
      else if (tool === 'tasks') TasksView.preload();
      else if (tool) preloadTool(tool);
      if (event.pointerType !== 'mouse') return;
      const id = (event.target as HTMLElement).closest<HTMLElement>('[data-page-id]')?.dataset.pageId;
      if (id === warming.current?.id) return;
      if (warming.current) clearTimeout(warming.current.timer);
      warming.current = id ? {id, timer: setTimeout(() => actions.warmNote(id), 120)} : null;
    },
    [actions],
  );
  useEffect(() => {
    // What is used most is there before it's asked for: once the first screen is done and nothing else is going on
    const later = () => {
      NoteEditor.preload();
      NotesSearch.preload();
      TasksView.preload();
      preloadTool('remember');
      preloadTool('bookmarks');
    };
    if (!window.requestIdleCallback) {
      const timer = setTimeout(later, 3000);
      return () => clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(later, {timeout: 6000});
    return () => window.cancelIdleCallback(idle);
  }, []);

  // ─── The page itself ───────────────────────────────────────────────────────
  const vendorHandlers = useMemo(
    () => ({
      onAddPage: (name: string, extra?: Partial<INotePage>) => {
        if (categoryId) void actions.addPage({categoryId, sectionId}, {...extra, title: name}, {fresh: name === 'New note', last: true});
      },
      onOpenPage: (id: string, tabId?: string) => actions.go({categoryId, pageId: id, sectionId}, {tabId}),
      onReorderPages: (items: INotePage[]) => {
        if (sectionId) void actions.reorderPages(sectionId, items);
      },
      onUpdateNotebook: actions.updateNotebook,
    }),
    [actions, categoryId, sectionId],
  );

  const message = (text: string, retry: () => void) => (
    <div className={styles.message} role="alert">
      <p>{text}</p>
      <button className={`${ui.btn} ${ui.outline}`} onClick={retry} type="button">
        Try again
      </button>
    </div>
  );
  const areTasksShown = frame.areTasksShown && view === 'notes' && !isFocus && !isPhone;
  const content = () => {
    if (!categoryId)
      return (
        <NotesHome
          actions={actions}
          areTasksShown={areTasksShown && !frame.isTasksDrawer}
          categories={lists.categories}
          hasFailed={failed.categories}
          onNewNotebook={newNotebook}
          onOpenTool={openTool}
          recents={recents}
        />
      );
    if (pageId) {
      if (note)
        return (
          <NoteEditor
            actions={actions}
            around={around}
            initialTabId={at.tabId}
            isAdmin={isAdmin}
            isFresh={at.freshId === pageId}
            key={pageId}
            notebookId={categoryId}
            onMovePage={onMovePage}
            page={note}
            project={project}
            projectKind={kind === 'vendor' || kind === 'project' ? kind : undefined}
          />
        );
      return noteFailed ? message('This note couldn’t be opened. Check your connection.', () => actions.retryNote(pageId)) : <NoteBones />;
    }
    if (!notebook) return failed.categories ? message('Your notebooks couldn’t be loaded.', () => actions.retry('categories')) : <NoteBones />;
    if (sectionId) {
      const pages = lists.pages[sectionId];
      const key: `pages:${string}` = `pages:${sectionId}`;
      if (!section) return failed[`sections:${categoryId}`] ? message('This notebook couldn’t be loaded.', () => actions.retry(`sections:${categoryId}`)) : <NoteBones />;
      if (kind === 'standard') return <SectionDashboard actions={actions} hasFailed={failed[key]} key={sectionId} notebook={notebook} onMovePage={onMovePage} pages={pages} section={section} />;
      const shared = {...vendorHandlers, actions, loadingPages: !pages, notebook, onMovePage, pages: pages || [], section};
      return kind === 'people' ? <PersonPage key={sectionId} {...shared} /> : <ProjectPage key={sectionId} kind={kind} {...shared} />;
    }
    return (
      <NotebookOverview
        actions={actions}
        failed={failed}
        key={categoryId}
        notebook={notebook}
        onMovePage={onMovePage}
        onNewSection={newSection}
        rootPages={lists.root[categoryId]}
        sections={lists.sections[categoryId]}
      />
    );
  };

  const tree = (onOpened?: () => void) =>
    notebook && categoryId ? (
      <SectionPageList
        actions={actions}
        failed={failed}
        key={categoryId}
        notebook={notebook}
        onMovePage={onMovePage}
        onOpened={onOpened}
        onSearch={openSearch}
        pages={lists.pages}
        place={place}
        rootPages={lists.root[categoryId]}
        sections={lists.sections[categoryId]}
      />
    ) : null;
  const hasList = view === 'notes' && !!categoryId && !isPhone;
  const isListShown = hasList && !isFocus && frame.isListShown;
  const hasShade = !isPhone && !isFocus && ((frame.isListDrawer && isListShown) || (frame.isTasksDrawer && areTasksShown));
  const widths = {
    '--list': isListShown && !frame.isListDrawer ? `${frame.listWidth}px` : '0px',
    '--side': isFocus || isPhone ? '0px' : frame.isRail ? '56px' : '232px',
  } as React.CSSProperties;

  // Phones: the list of notebooks, then the open one's pages, over the whole screen
  const {browse} = frame;
  const onBrowse = useCallback(() => setBrowse(open => (open ? null : categoryId ? 'pages' : 'notebooks')), [categoryId, setBrowse]);
  const browseBack = () => setBrowse(browse === 'pages' ? 'notebooks' : null);
  useBackCloses();
  useLayer(browseBack, !!browse);
  useLayer(closeLayers, !!frame.drawer);
  const onPhoneBack = browse
    ? browseBack
    : view === 'tasks' || !categoryId
      ? undefined
      : () => actions.go(pageId ? {...place, pageId: null} : sectionId ? {...NOWHERE, categoryId} : NOWHERE);

  return (
    <OpenWorkspaceNoteContext.Provider value={openNoteById}>
      <OpenVendorContext.Provider value={openVendor}>
        <div className={styles.frame} onPointerOver={warm} ref={root} style={widths}>
          {!isFocus && !isPhone && (
            <Sidebar
              actions={actions}
              areBooksFailed={failed.categories}
              books={lists.categories}
              isRail={frame.isRail}
              onNotes={showNotes}
              onSearch={openSearch}
              onSettings={openSettings}
              onToggle={frame.isListDrawer ? undefined : frame.toggleSide}
              onTools={openLauncher}
              selectedId={categoryId}
              user={user}
              view={view}
            />
          )}
          <div className={styles.body}>
            <TopBar
              areTasksShown={areTasksShown}
              crumbs={crumbs}
              isFocus={isFocus}
              isListShown={hasList ? isListShown : undefined}
              isPhone={isPhone}
              onBack={onPhoneBack}
              onGo={go}
              onNew={newNote}
              onNewMenu={openNewMenu}
              onOpenTool={openTool}
              onSearch={openSearch}
              onToggleFocus={toggleFocus}
              onToggleList={frame.toggleList}
              onToggleTasks={frame.toggleTasks}
              pinned={pinned}
              title={browse === 'notebooks' ? 'Notebooks' : browse === 'pages' ? notebook?.name || 'Pages' : whereabouts || title}
              view={view}
            />
            <div className={styles.columns}>
              {hasShade && <div className={styles.shade} onClick={closeLayers} />}
              {isListShown && (
                <div className={styles.list} data-drawer={frame.isListDrawer}>
                  {tree(frame.isListDrawer ? closeLayers : undefined)}
                  {!frame.isListDrawer && (
                    <Resizer edge="right" label="Width of the pages list" max={LIST_WIDTH.max} min={LIST_WIDTH.min} name="--list" onChange={frame.setListWidth} target={root} width={frame.listWidth} />
                  )}
                </div>
              )}
              <main className={styles.sheet} data-bare={view === 'tasks' && !isAdvanced} data-covered={!!browse}>
                <div className={`${styles.fill} ${styles.scroll}`} data-away={view !== 'notes'} key={pageId ? 'note' : placeToHash(place)}>
                  {content()}
                </div>
                {isTasksOpened && (
                  <div className={styles.fill} data-away={view !== 'tasks'}>
                    {isAdvanced ? (
                      <div className={styles.advanced}>
                        <button className={ui.btn} onClick={() => setIsAdvanced(false)} type="button">
                          ← Back to tasks
                        </button>
                        <LegacyTasksApp embedded isActive={view === 'tasks'} onOpenNotes={actions.showNotes} />
                      </div>
                    ) : (
                      <TasksView embedded isActive={view === 'tasks' && !isTasksWindowOpen} note={taskNote} onAdvanced={() => setIsAdvanced(true)} />
                    )}
                  </div>
                )}
              </main>
              {areTasksShown && (
                <aside aria-label="Tasks" className={styles.tasks} data-drawer={frame.isTasksDrawer}>
                  <TaskWorkspace note={taskNote} onCollapse={frame.toggleTasks} onExpand={() => setIsTasksWindowOpen(true)} />
                </aside>
              )}
              {isPhone && browse && (
                <div className={styles.browse}>
                  {browse === 'pages' && notebook ? (
                    tree(closeLayers)
                  ) : (
                    <>
                      <div>
                        <CategoryList actions={actions} categories={lists.categories} failed={failed.categories} onOpened={() => setBrowse('pages')} selectedId={categoryId} />
                      </div>
                      <footer>
                        <Account onSettings={openSettings} user={user} />
                      </footer>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          {isPhone && !isFocus && <PhoneBar isBrowsing={!!browse} onBrowse={onBrowse} onNew={openNewMenu} onNotes={showNotes} onTasks={showTasks} onTools={openLauncher} view={view} />}
        </div>

        {newMenu.menu}
        {making && (
          <ItemEditor
            anchor={making.anchor}
            onClose={() => setMaking(null)}
            onSubmit={look => {
              closeLayers();
              if (making.what === 'notebook') void actions.addNotebook(look);
              else if (categoryId) void actions.addSection(categoryId, look);
            }}
            placeholder={making.what === 'notebook' ? 'Notebook name' : `${capital(noun.one)} name`}
            submitLabel="Create"
            title={making.what === 'notebook' ? 'New notebook' : `New ${noun.one}`}
            withKind={making.what === 'notebook'}
          />
        )}
        {isLauncherOpen && <ToolsLauncher isAdmin={isAdmin} onClose={() => setIsLauncherOpen(false)} onOpenTool={openTool} onTogglePin={togglePin} pinned={pinned} />}
        {search && (
          <NotesSearch
            actions={actions}
            categories={lists.categories || []}
            initialQuery={search.query}
            isAdmin={isAdmin}
            note={pageId ? note : undefined}
            onClose={() => setSearch(null)}
            onNewTask={() => setIsNewTaskOpen(true)}
            onOpenTool={openTool}
            recents={recents}
          />
        )}
        {moving && (
          <MovePageModal
            categories={lists.categories || []}
            currentCategoryId={categoryId}
            currentSectionId={sectionId}
            onClose={() => setMoving(null)}
            onMove={to => void actions.movePage(moving.id, to)}
            pageTitle={moving.title}
          />
        )}
        {isNewTaskOpen && <NewTaskWindow draftKey="new-from-notes" note={taskNote} onClose={() => setIsNewTaskOpen(false)} />}
        {isTasksWindowOpen && <TasksWindow note={taskNote} onClose={() => setIsTasksWindowOpen(false)} />}
        <ToolWindows isAdmin={isAdmin} onOpenNote={openResult} onOpenSection={openVendor} ref={windows} />
        <Tooltips />
        <Feedback />
      </OpenVendorContext.Provider>
    </OpenWorkspaceNoteContext.Provider>
  );
});

export default NotesLayout;
