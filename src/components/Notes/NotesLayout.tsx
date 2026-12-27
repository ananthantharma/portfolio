/* eslint-disable simple-import-sort/imports, react-memo/require-memo */
'use client';

import axios from 'axios';
import dynamic from 'next/dynamic';
import styles from './Workspace.module.css';
import TaskWorkspace from '../Tasks/TaskWorkspace';
import {TaskProvider, useTaskCollection} from '../Tasks/TaskProvider';
import {OpenVendorContext, OpenWorkspaceNoteContext} from '../Tasks/WorkspaceNavigation';
import {isAssignedTo, refreshVendorOptions, reloadStaffList, useStaffList} from '../Tasks/TaskExtras';
import {linkIdsOf, statusOf} from '../Tasks/types';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardDocumentListIcon,
  MagnifyingGlassIcon,
  Cog6ToothIcon,
  SparklesIcon,
  ArrowsPointingOutIcon, // For Focus Mode
  ArrowsPointingInIcon, // For Focus Mode Exit
  DocumentPlusIcon,
  PlusCircleIcon,
  DocumentTextIcon,
  RectangleGroupIcon,
  BookOpenIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  PresentationChartBarIcon,
  CalendarDaysIcon,
  CloudIcon,
  UserGroupIcon,
  BookmarkIcon,
  LightBulbIcon,
  ChatBubbleBottomCenterTextIcon,
  ShareIcon,
  ExclamationCircleIcon,
  FlagIcon,
  BellAlertIcon,
  MicrophoneIcon,
  PencilSquareIcon,
  PhotoIcon,
  ClipboardDocumentCheckIcon,
  AdjustmentsHorizontalIcon,
  ScaleIcon,
  FaceSmileIcon,
  ShieldCheckIcon,
  VideoCameraIcon,
  WrenchScrewdriverIcon,
  DocumentMagnifyingGlassIcon,
  UserPlusIcon,
  BuildingOffice2Icon,
  ViewfinderCircleIcon,
  RectangleStackIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {signOut, useSession} from 'next-auth/react';
import React, {useCallback, useEffect, useState, useMemo, useRef} from 'react';

import {INoteCategory, INoteClass} from '@/models/NoteCategory';
import {DEFAULT_PEOPLE_NOTE_CLASSES, DEFAULT_PROJECT_NOTE_CLASSES, DEFAULT_VENDOR_NOTE_CLASSES} from '@/lib/vendor-constants';
import {INotePage} from '@/models/NotePage';
import {INoteSection} from '@/models/NoteSection';

import CategoryList from './CategoryList';
// import SearchModal from './SearchModal'; // Replaced by CommandPalette
import SectionPageList from './SectionPageList';
import SectionDashboard from './SectionDashboard';
import {BadgeSettingsProvider} from './BadgeSettingsContext';

import ToolRail from './ToolRail';

// The note editor (Lexical) and vendor/project pages are big; they load in their own chunks
const PanelLoading = () => (
  <div className="flex h-full items-center justify-center">
    <div className="h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-transparent" />
  </div>
);
const loadNoteEditor = () => import('./NoteEditor');
const NoteEditor = dynamic(loadNoteEditor, {ssr: false, loading: PanelLoading});
const ProjectPage = dynamic(() => import('./Vendor/ProjectPage'), {ssr: false, loading: PanelLoading});
const PersonPage = dynamic(() => import('./Vendor/PersonPage'), {ssr: false, loading: PanelLoading});
const PeopleImport = dynamic(() => import('./Vendor/PeopleImport'), {ssr: false});

// Tool windows download the first time they're opened (keeps /notes quick to load)
const StandaloneRewriteModal = dynamic(() => import('../StandaloneRewriteModal'), {ssr: false});
const ContactListModal = dynamic(() => import('./ContactListModal'), {ssr: false});
const FlaggedItemsModal = dynamic(() => import('./FlaggedItemsModal'), {ssr: false});
const AssessmentModal = dynamic(() => import('./AssessmentModal'), {ssr: false});
const ImageExtractionModal = dynamic(() => import('./ImageExtractionModal'), {ssr: false});
const ExecutiveModal = dynamic(() => import('./ExecutiveModal'), {ssr: false});
const ToDoListModal = dynamic(() => import('./ToDoListModal'), {ssr: false});
const MovePageModal = dynamic(() => import('./MovePageModal'), {ssr: false});
const GoogleCalendarModal = dynamic(() => import('./GoogleCalendarModal'), {ssr: false});
const BadgeSettingsModal = dynamic(() => import('./BadgeSettingsModal').then(m => m.BadgeSettingsModal), {ssr: false});
const CommandPalette = dynamic(() => import('./CommandPalette'), {ssr: false});
const BookmarkListModal = dynamic(() => import('./BookmarkListModal'), {ssr: false});
const RememberModal = dynamic(() => import('./RememberModal'), {ssr: false});
const PromptLibraryModal = dynamic(() => import('../PromptLibrary/PromptLibraryModal'), {ssr: false});
const AudioRecorderModal = dynamic(() => import('./AudioRecorderModal'), {ssr: false});
const ScrollCaptureModal = dynamic(() => import('./ScrollCaptureModal'), {ssr: false});
const ScrollCaptureLibrary = dynamic(() => import('./ScrollCaptureLibrary'), {ssr: false});
const GoogleDriveModal = dynamic(() => import('./GoogleDriveModal'), {ssr: false});
const CameraModal = dynamic(() => import('./CameraModal'), {ssr: false});
const AssignWorkWindow = dynamic(() => import('./AssignWorkWindow'), {ssr: false});
const OrgChartLauncher = dynamic(() => import('./OrgChart/OrgChartLauncher'), {ssr: false});
const TasksWindow = dynamic(() => import('../Tasks/TasksWindow'), {ssr: false});
const UnifiedAIChatModal = dynamic(() => import('./UnifiedAIChatModal'), {ssr: false});
const LogicStyleRefiner = dynamic(() => import('./LogicStyleRefiner'), {ssr: false});
const ContractRedlineAnalyzer = dynamic(() => import('./ContractRedlineAnalyzer'), {ssr: false});
const Humanizer = dynamic(() => import('./Humanizer'), {ssr: false});
const TruthTeller = dynamic(() => import('./TruthTeller'), {ssr: false});

const LegacyTasksApp = dynamic(() => import('../Tasks/TasksApp'), {
  ssr: false,
  loading: () => <div className="p-8 text-sm text-stone-500">Loading your tasks…</div>,
});


/** True from the first time `open` is true (lets a lazily loaded window stay mounted afterwards). */
function useOpenedOnce(open: boolean) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

// Sections panel width limits (px)
const SECTION_MIN = 200;
const SECTION_MAX = 560;

const NotesLayout: React.FC = React.memo(() => {
  const [categories, setCategories] = useState<INoteCategory[]>([]);
  const [sections, setSections] = useState<INoteSection[]>([]);
  const [pages, setPages] = useState<INotePage[]>([]);
  // Pages that live directly under the selected category (no section)
  const [categoryPages, setCategoryPages] = useState<INotePage[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  // The note open in the editor, always complete (the section lists only carry titles and details)
  const [openPage, setOpenPage] = useState<INotePage | null>(null);
  const [openPageError, setOpenPageError] = useState<string | null>(null);
  // Notes loaded in the last minute (opened, saved or pointed at), so going back to one is instant.
  // Short-lived so a note edited on another device isn't opened from an old copy.
  const fullPageCache = useRef(new Map<string, {at: number; page: Promise<INotePage>}>());
  const loadFullPage = useCallback((id: string) => {
    const cache = fullPageCache.current;
    const cached = cache.get(id);
    if (cached && Date.now() - cached.at < 60000) return cached.page;
    const page = axios.get('/api/notes/pages/' + encodeURIComponent(id)).then(response => {
      if (!response.data?.data) throw new Error('Note unavailable');
      return response.data.data as INotePage;
    });
    const entry = {at: Date.now(), page};
    page.catch(() => {
      if (cache.get(id) === entry) cache.delete(id);
    });
    cache.delete(id);
    cache.set(id, entry);
    // Keep only the most recent few (notes with pictures can be large)
    while (cache.size > 12) cache.delete(cache.keys().next().value as string);
    return page;
  }, []);
  const [targetTabId, setTargetTabId] = useState<string | undefined>(undefined);
  const [loadingSections, setLoadingSections] = useState(false);
  const [loadingPages, setLoadingPages] = useState(false);
  const [loadingCategoryPages, setLoadingCategoryPages] = useState(false);

  const {tasks: workspaceTasks} = useTaskCollection();
  const activeTaskCount = workspaceTasks.filter(task => !task.isCompleted && task.status !== 'done' && !task.isArchived && !task.isTemplate).length;
  const [isNotebookSidebarCollapsed, setIsNotebookSidebarCollapsed] = useState(false);
  const [isTaskSidebarCollapsed, setIsTaskSidebarCollapsed] = useState(false);
  const [advancedTasks, setAdvancedTasks] = useState(false);
  const [workspaceView, setWorkspaceView] = useState<'notes' | 'tasks'>('notes');
  const [tasksVisited, setTasksVisited] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const changeView = useCallback((view: 'notes' | 'tasks') => {
    setWorkspaceView(view);
    if (view === 'tasks') setTasksVisited(true);
    const url = new URL(window.location.href);
    if (view === 'tasks') url.searchParams.set('view', 'tasks');
    else url.searchParams.delete('view');
    window.history.replaceState(null, '', url);
  }, []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'tasks') {
      setWorkspaceView('tasks');
      setTasksVisited(true);
    }
  }, []);

  // Sidebar visibility states
  const [isSectionCollapsed, setIsSectionCollapsed] = useState(false);

  // Focus Mode
  const [isFocusMode, setIsFocusMode] = useState(false);

  // Modal states
  const [isKeyTasksOpen, setIsKeyTasksOpen] = useState(false);
  const [isImportantOpen, setIsImportantOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAIChatOpen, setIsAIChatOpen] = useState(false);
  const [isExecutiveModalOpen, setIsExecutiveModalOpen] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isDriveOpen, setIsDriveOpen] = useState(false);
  const [isAudioRecorderOpen, setIsAudioRecorderOpen] = useState(false);
  const [isScrollCaptureOpen, setIsScrollCaptureOpen] = useState(false);
  const [isCaptureLibraryOpen, setIsCaptureLibraryOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isAssignWorkOpen, setIsAssignWorkOpen] = useState(false);
  const [isOrgChartOpen, setIsOrgChartOpen] = useState(false);
  const [isTasksWindowOpen, setIsTasksWindowOpen] = useState(false);

  const [badgeCounts, setBadgeCounts] = useState<{
    pages: Record<string, {todo: {count: number; minDays: number | null}; important: number; flagged: number}>;
    sections: Record<string, {todo: {count: number; minDays: number | null}; important: number; flagged: number}>;
    categories: Record<string, {todo: {count: number; minDays: number | null}; important: number; flagged: number}>;
  }>({pages: {}, sections: {}, categories: {}});

  // Persistence: Load from localStorage on mount
  useEffect(() => {
    const savedCategory = localStorage.getItem('NOTES_SELECTED_CATEGORY');
    if (savedCategory) setSelectedCategoryId(savedCategory);

    const savedSection = localStorage.getItem('NOTES_SELECTED_SECTION');
    if (savedSection) setSelectedSectionId(savedSection);

    const savedPage = localStorage.getItem('NOTES_SELECTED_PAGE');
    if (savedPage) setSelectedPageId(savedPage);

    const savedSectionCollapsed = localStorage.getItem('NOTES_SECTION_COLLAPSED');
    if (savedSectionCollapsed !== null) setIsSectionCollapsed(savedSectionCollapsed === 'true');

    const savedFocusMode = localStorage.getItem('NOTES_FOCUS_MODE');
    if (savedFocusMode !== null) setIsFocusMode(savedFocusMode === 'true');

    setIsNotebookSidebarCollapsed(localStorage.getItem('NOTES_NOTEBOOK_SIDEBAR_COLLAPSED') === 'true');
    setIsTaskSidebarCollapsed(localStorage.getItem('NOTES_TASK_SIDEBAR_COLLAPSED') === 'true');
    setIsToolbarExpanded(localStorage.getItem('NOTES_TOOLBAR_EXPANDED') === 'true');
  }, []);

  // Tools sidebar (far left) — icon-only by default, expandable to icons + labels
  const [isToolbarExpanded, setIsToolbarExpanded] = useState(false);
  const toggleToolbar = useCallback(() => {
    setIsToolbarExpanded(prev => {
      localStorage.setItem('NOTES_TOOLBAR_EXPANDED', String(!prev));
      return !prev;
    });
  }, []);

  const toggleNotebookSidebar = useCallback(() => {
    setIsNotebookSidebarCollapsed(prev => {
      localStorage.setItem('NOTES_NOTEBOOK_SIDEBAR_COLLAPSED', String(!prev));
      return !prev;
    });
  }, []);

  const toggleTaskSidebar = useCallback(() => {
    setIsTaskSidebarCollapsed(prev => {
      localStorage.setItem('NOTES_TASK_SIDEBAR_COLLAPSED', String(!prev));
      return !prev;
    });
  }, []);

  // Persistence: Save to localStorage when state changes
  useEffect(() => {
    if (selectedCategoryId) localStorage.setItem('NOTES_SELECTED_CATEGORY', selectedCategoryId);
    else localStorage.removeItem('NOTES_SELECTED_CATEGORY');
  }, [selectedCategoryId]);

  useEffect(() => {
    if (selectedSectionId) localStorage.setItem('NOTES_SELECTED_SECTION', selectedSectionId);
    else localStorage.removeItem('NOTES_SELECTED_SECTION');
  }, [selectedSectionId]);

  useEffect(() => {
    if (selectedPageId) localStorage.setItem('NOTES_SELECTED_PAGE', selectedPageId);
    else localStorage.removeItem('NOTES_SELECTED_PAGE');
  }, [selectedPageId]);

  // Page Content handlers

  useEffect(() => {
    localStorage.setItem('NOTES_SECTION_COLLAPSED', isSectionCollapsed.toString());
  }, [isSectionCollapsed]);

  // Sections panel width: drag its right edge (remembered in this browser; double-click resets)
  const [sectionWidth, setSectionWidth] = useState<number | null>(null);
  useEffect(() => {
    const saved = Number(localStorage.getItem('NOTES_SECTION_WIDTH'));
    if (saved >= SECTION_MIN && saved <= SECTION_MAX) setSectionWidth(saved);
  }, []);
  const saveSectionWidth = useCallback((width: number | null) => {
    setSectionWidth(width);
    try {
      if (width) localStorage.setItem('NOTES_SECTION_WIDTH', String(width));
      else localStorage.removeItem('NOTES_SECTION_WIDTH');
    } catch {
      // storage unavailable
    }
  }, []);
  const startSectionResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const aside = e.currentTarget.parentElement;
      if (!aside) return;
      const startX = e.clientX;
      const startWidth = aside.getBoundingClientRect().width;
      let latest = startWidth;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      // While dragging, only the panel's width changes (no re-render of the whole notes page);
      // the width is stored once when the drag ends
      const onMove = (ev: PointerEvent) => {
        latest = Math.round(Math.min(SECTION_MAX, Math.max(SECTION_MIN, startWidth + ev.clientX - startX)));
        aside.style.setProperty('--section-w', `${latest}px`);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        setSectionWidth(latest);
        saveSectionWidth(latest);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [saveSectionWidth],
  );
  const nudgeSectionWidth = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const current = sectionWidth ?? e.currentTarget.parentElement?.getBoundingClientRect().width ?? 260;
      saveSectionWidth(Math.min(SECTION_MAX, Math.max(SECTION_MIN, Math.round(current + (e.key === 'ArrowRight' ? 16 : -16)))));
    },
    [sectionWidth, saveSectionWidth],
  );

  useEffect(() => {
    localStorage.setItem('NOTES_FOCUS_MODE', isFocusMode.toString());
  }, [isFocusMode]);

  // Selection Wrappers to clear sub-selection only when manually changing
  const handleSelectCategory = useCallback((id: string | null) => {
    setSelectedCategoryId(id);
    if (id !== localStorage.getItem('NOTES_SELECTED_CATEGORY')) {
      setSelectedSectionId(null);
      setSelectedPageId(null);
    }
  }, []);

  const handleSelectSection = useCallback((id: string | null) => {
    setSelectedSectionId(id);
    if (id !== localStorage.getItem('NOTES_SELECTED_SECTION')) {
      setSelectedPageId(null);
    }
  }, []);
  // On phones, picking a section (or vendor/project) in the drawer shows its page
  const handleSelectSectionFromList = useCallback(
    (id: string) => {
      handleSelectSection(id);
      if (id) setMobileNavigation(false);
    },
    [handleSelectSection],
  );

  // Database Stats State
  const [dbSize, setDbSize] = useState<string | null>(null);

  // ── Client-side caches — switching between sections/categories is instant ────
  const sectionsCache = useRef<Record<string, INoteSection[]>>({});
  const pagesCache = useRef<Record<string, INotePage[]>>({});
  const categoryPagesCache = useRef<Record<string, INotePage[]>>({});
  // Tracks which sectionId the current `pages` state actually belongs to.
  // Only used for cache-sync — prevents writing stale data when selectedSectionId
  // changes before the new fetch resolves.
  const pagesBelongToSection = useRef<string | null>(null);
  const sectionsBelongToCategory = useRef<string | null>(null);
  const categoryPagesBelongToCategory = useRef<string | null>(null);

  const formatBytes = (bytes: number, decimals = 2) => {
    if (!+bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
  };

  const fetchCategories = async () => {
    try {
      const response = await axios.get('/api/notes/categories');
      if (response.data && Array.isArray(response.data.data)) {
        setCategories(response.data.data);
      } else {
        setCategories([]);
      }
    } catch (error) {
      console.error('Error fetching categories:', error);
      setCategories([]);
    }
  };

  const fetchSections = useCallback(async (categoryId: string) => {
    if (sectionsCache.current[categoryId]) {
      sectionsBelongToCategory.current = categoryId;
      setSections(sectionsCache.current[categoryId]);
      return;
    }
    setLoadingSections(true);
    try {
      const response = await axios.get(`/api/notes/sections?categoryId=${categoryId}`);
      const data = response.data.data;
      sectionsCache.current[categoryId] = data;
      sectionsBelongToCategory.current = categoryId;
      setSections(data);
    } catch (error) {
      console.error('Error fetching sections:', error);
    } finally {
      setLoadingSections(false);
    }
  }, []);

  const fetchPages = useCallback(async (sectionId: string) => {
    if (pagesCache.current[sectionId]) {
      pagesBelongToSection.current = sectionId;
      setPages(pagesCache.current[sectionId]);
      return;
    }
    setLoadingPages(true);
    try {
      const response = await axios.get(`/api/notes/pages?sectionId=${sectionId}&summary=1`);
      const data = response.data.data;
      pagesCache.current[sectionId] = data;
      pagesBelongToSection.current = sectionId;
      setPages(data);
    } catch (error) {
      console.error('Error fetching pages:', error);
    } finally {
      setLoadingPages(false);
    }
  }, []);

  // Fetch pages that live directly under a category (no section)
  const fetchCategoryPages = useCallback(async (categoryId: string) => {
    if (categoryPagesCache.current[categoryId]) {
      categoryPagesBelongToCategory.current = categoryId;
      setCategoryPages(categoryPagesCache.current[categoryId]);
      return;
    }
    setLoadingCategoryPages(true);
    try {
      const response = await axios.get(`/api/notes/pages?categoryId=${categoryId}&summary=1`);
      const data = response.data.data;
      categoryPagesCache.current[categoryId] = data;
      categoryPagesBelongToCategory.current = categoryId;
      setCategoryPages(data);
    } catch (error) {
      console.error('Error fetching category pages:', error);
    } finally {
      setLoadingCategoryPages(false);
    }
  }, []);

  // Fetch categories on mount
  useEffect(() => {
    fetchCategories();
  }, []);

  // Fetch sections + direct pages when category changes
  useEffect(() => {
    if (selectedCategoryId) {
      fetchSections(selectedCategoryId);
      fetchCategoryPages(selectedCategoryId);
    } else {
      // The emptied lists belong to no notebook, so they must not be saved as one's cached contents
      sectionsBelongToCategory.current = null;
      categoryPagesBelongToCategory.current = null;
      setSections([]);
      setCategoryPages([]);
    }
  }, [selectedCategoryId, fetchSections, fetchCategoryPages]);

  // Keep caches in sync after mutations so re-navigation is instant.
  // Only write when the state's owner ref matches the current selection —
  // this prevents caching stale data when the selection changes before the
  // new fetch resolves.
  useEffect(() => {
    const sid = pagesBelongToSection.current;
    if (sid && sid === selectedSectionId) {
      pagesCache.current[sid] = pages;
    }
  }, [pages, selectedSectionId]);

  useEffect(() => {
    const cid = sectionsBelongToCategory.current;
    if (cid && cid === selectedCategoryId) {
      sectionsCache.current[cid] = sections;
    }
  }, [sections, selectedCategoryId]);

  useEffect(() => {
    const cid = categoryPagesBelongToCategory.current;
    if (cid && cid === selectedCategoryId) {
      categoryPagesCache.current[cid] = categoryPages;
    }
  }, [categoryPages, selectedCategoryId]);

  // Active Task Count Logic
  // Fetch pages when section changes
  useEffect(() => {
    if (selectedSectionId) {
      fetchPages(selectedSectionId);
    } else {
      // Otherwise reopening the same section would cache (and show) this empty list as its pages
      pagesBelongToSection.current = null;
      setPages([]);
    }
  }, [selectedSectionId, fetchPages]);

  useEffect(() => {
    const fetchDbStats = async () => {
      try {
        const response = await axios.get('/api/database-stats');
        if (response.data.success) {
          setDbSize(formatBytes(response.data.data.totalSizeBytes));
        }
      } catch (error) {
        console.error('Error fetching DB stats:', error);
      }
    };
    // Only a footer figure, so it waits until the notes themselves have loaded
    const dbStatsTimer = setTimeout(fetchDbStats, 4000);

    const fetchBadgeStats = async () => {
      try {
        const response = await axios.get('/api/notes/stats');
        if (response.data.success) {
          const data = response.data.data || {};
          setBadgeCounts({pages: data.pages || {}, sections: data.sections || {}, categories: data.categories || {}});
        }
      } catch (error) {
        console.error('Error fetching badge stats:', error);
      }
    };
    fetchBadgeStats();
    // Poll for badges
    // 120s poll, skipped while the tab is in the background
    const interval = setInterval(() => {
      if (!document.hidden) fetchBadgeStats();
    }, 120000);
    return () => {
      clearInterval(interval);
      clearTimeout(dbStatsTimer);
    };
  }, []);

  const fetchFlaggedTasks = useCallback(async () => {
    const response = await axios.get('/api/notes/pages?isFlagged=true&summary=titles');
    return response.data.data;
  }, []);

  const fetchImportantTasks = useCallback(async () => {
    const response = await axios.get('/api/notes/pages?isImportant=true&summary=titles');
    return response.data.data;
  }, []);

  const fetchSearchResults = useCallback(
    async (query: string, searchPageTitlesOnly: boolean, searchSectionNamesOnly: boolean) => {
      const response = await axios.get(
        `/api/notes/pages?search=${encodeURIComponent(
          query,
        )}&searchPageTitlesOnly=${searchPageTitlesOnly}&searchSectionNamesOnly=${searchSectionNamesOnly}&summary=titles&_t=${Date.now()}`,
      );
      return response.data.data;
    },
    [],
  );

  const handleJumpToTask = useCallback(async (task: INotePage, tabId?: string) => {
    setWorkspaceView('notes');
    setIsKeyTasksOpen(false);
    setIsImportantOpen(false);
    setIsSearchOpen(false);
    setIsToDoListOpen(false); // Close ToDo list if open

    // Casting to any to access potentially populated fields or special types
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const extendedTask = task as any;

    if (extendedTask.type === 'section') {
      const targetCategoryId = extendedTask.sectionId.categoryId;
      setSelectedCategoryId(targetCategoryId);

      if ((extendedTask.title as string).startsWith('[Section]')) {
        const targetSectionId = extendedTask._id;
        setSelectedSectionId(targetSectionId);
        setSelectedPageId(null);
        setTargetTabId(undefined);
      } else {
        setSelectedSectionId(null);
        setSelectedPageId(null);
        setTargetTabId(undefined);
      }
    } else {
      const sectionObj = task.sectionId as unknown as INoteSection;
      // Category-level page (lives directly under a notebook, no section)
      if (!sectionObj && extendedTask.categoryId) {
        const catId = extendedTask.categoryId._id || extendedTask.categoryId;
        setSelectedCategoryId(catId as string);
        setSelectedSectionId(null);
        setTargetTabId(tabId);
        setSelectedPageId(task._id as string);
        return;
      }
      if (!sectionObj || !sectionObj.categoryId) {
        alert('Can’t locate note: Missing section info.');
        return;
      }
      const targetCategoryId = sectionObj.categoryId as unknown as string;
      const targetSectionId = sectionObj._id as string;
      const targetPageId = task._id as string;

      setSelectedCategoryId(targetCategoryId);
      setSelectedSectionId(targetSectionId);
      setTargetTabId(tabId);
      setSelectedPageId(targetPageId);
    }
  }, []);

  const openWorkspaceNote = useCallback(
    async (pageId: string) => {
      try {
        await handleJumpToTask(await loadFullPage(pageId));
        changeView('notes');
        setMobileNavigation(false);
      } catch {
        alert('This note couldn’t be opened. Please try again.');
      }
    },
    [handleJumpToTask, changeView, loadFullPage],
  );

  // A task's vendor pill opens that vendor's page
  const openVendor = useCallback(
    (sectionId: string, notebookId?: string) => {
      if (notebookId) setSelectedCategoryId(notebookId);
      setSelectedSectionId(sectionId);
      setSelectedPageId(null);
      changeView('notes');
      setMobileNavigation(false);
    },
    [changeView],
  );

  // Deep link support: /notes?pageId=<id> (e.g. from a task's "Open note page" link) jumps
  // straight to that page, resolving its section/category context first.
  useEffect(() => {
    const pageId = new URLSearchParams(window.location.search).get('pageId');
    if (!pageId) return;
    (async () => {
      try {
        await handleJumpToTask(await loadFullPage(pageId));
      } catch (error) {
        console.error('Error opening linked note page:', error);
      } finally {
        window.history.replaceState(null, '', '/notes');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Category Operations
  const handleAddCategory = useCallback(
    async (name: string, color?: string, icon?: string, image?: string | null, kind?: 'standard' | 'vendor' | 'project' | 'people') => {
    try {
      const response = await axios.post('/api/notes/categories', {name, color, icon, image, kind});
      setCategories(prev => [...prev, response.data.data]);
    } catch (error) {
      console.error('Error adding category:', error);
    }
    },
    [],
  );

  // Notebook-level settings (vendor note classifications and sort order)
  const handleUpdateCategory = useCallback(
    async (id: string, updates: {noteClasses?: INoteClass[]; noteSort?: string; kind?: 'standard' | 'vendor' | 'project' | 'people'}) => {
      // Sort changes feel instant; classifications wait for the server so new ones get ids
      if (updates.noteSort) {
        setCategories(prev => prev.map(cat => (cat._id === id ? ({...cat, noteSort: updates.noteSort} as INoteCategory) : cat)));
      }
      const response = await axios.put(`/api/notes/categories/${id}`, updates);
      const saved = response.data.data as INoteCategory;
      setCategories(prev =>
        prev.map(cat =>
          cat._id === id
            ? ({...cat, kind: saved.kind, noteClasses: saved.noteClasses, noteSort: saved.noteSort} as INoteCategory)
            : cat,
        ),
      );
      if (updates.kind) refreshVendorOptions();
      // Callers that create a classification need its new id
      return saved.noteClasses || [];
    },
    [],
  );

  const handleRenameCategory = useCallback(
    async (id: string, name: string, color?: string, icon?: string, image?: string | null) => {
      try {
        const response = await axios.put(`/api/notes/categories/${id}`, {name, color, icon, image});
        setCategories(prev => prev.map(cat => (cat._id === id ? response.data.data : cat)));
      } catch (error) {
        console.error('Error renaming category:', error);
      }
    },
    [],
  );

  const handleDeleteCategory = useCallback(
    async (id: string) => {
      try {
        await axios.delete(`/api/notes/categories/${id}`);
        setCategories(prev => prev.filter(cat => cat._id !== id));
        if (selectedCategoryId === id) setSelectedCategoryId(null);
      } catch (error) {
        console.error('Error deleting category:', error);
      }
    },
    [selectedCategoryId],
  );

  const handleReorderCategories = useCallback(async (newOrder: INoteCategory[]) => {
    setCategories(newOrder); // Optimistic update
    try {
      await axios.put('/api/notes/categories/reorder', {
        items: newOrder.map((cat, index) => ({id: cat._id, order: index})),
      });
    } catch (error) {
      console.error('Error reordering categories:', error);
      fetchCategories(); // Revert on error
    }
  }, []);

  // Section Operations
  const handleAddSection = useCallback(
    async (name: string, color?: string, icon?: string, image?: string | null) => {
      if (!selectedCategoryId) return;
      try {
        const response = await axios.post('/api/notes/sections', {
          name,
          color,
          icon,
          image,
          categoryId: selectedCategoryId,
        });
        setSections(prev => [...prev, response.data.data]);
        setSelectedSectionId(response.data.data._id);
        refreshVendorOptions();
      } catch (error) {
        console.error('Error adding section:', error);
      }
    },
    [selectedCategoryId],
  );

  const handleRenameSection = useCallback(
    async (id: string, name: string, color?: string, icon?: string, image?: string | null) => {
      try {
        const response = await axios.put(`/api/notes/sections/${id}`, {name, color, icon, image});
        setSections(prev => prev.map(sec => (sec._id === id ? response.data.data : sec)));
        refreshVendorOptions();
      } catch (error) {
        console.error('Error renaming section:', error);
      }
    },
    [],
  );

  const handleDeleteSection = useCallback(
    async (id: string) => {
      try {
        await axios.delete(`/api/notes/sections/${id}`);
        setSections(prev => prev.filter(sec => sec._id !== id));
        refreshVendorOptions();
        if (selectedSectionId === id) setSelectedSectionId(null);
      } catch (error) {
        console.error('Error deleting section:', error);
      }
    },
    [selectedSectionId],
  );

  const handleReorderSections = useCallback(
    async (newOrder: INoteSection[]) => {
      setSections(newOrder);
      try {
        await axios.put('/api/notes/sections/reorder', {
          items: newOrder.map((sec, index) => ({id: sec._id, order: index})),
        });
      } catch (error) {
        console.error('Error reordering sections:', error);
        if (selectedCategoryId) fetchSections(selectedCategoryId);
      }
    },
    [selectedCategoryId],
  );

  // Page Operations
  const handleAddPage = useCallback(
    async (title: string, color?: string, icon?: string, image?: string | null) => {
      if (!selectedSectionId) return;
      try {
        const response = await axios.post('/api/notes/pages', {
          title,
          color,
          icon,
          image,
          sectionId: selectedSectionId,
        });
        setPages(prev => [response.data.data, ...prev]);
        setSelectedPageId(response.data.data._id as string);
      } catch (error) {
        console.error('Error adding page:', error);
      }
    },
    [selectedSectionId],
  );

  // Notes created from a vendor page can start with a classification; they open straight in the editor
  const handleAddVendorNote = useCallback(
    async (title: string, extra?: Partial<INotePage>) => {
      if (!selectedSectionId) return;
      try {
        const response = await axios.post('/api/notes/pages', {...extra, title, sectionId: selectedSectionId});
        setPages(prev => [...prev, response.data.data]);
        setSelectedPageId(response.data.data._id as string);
      } catch (error) {
        console.error('Error adding vendor note:', error);
        alert('Couldn’t create the note. Try again.');
      }
    },
    [selectedSectionId],
  );

  // Create a page directly under the selected category (no section needed)
  const handleAddCategoryPage = useCallback(
    async (title: string, color?: string, icon?: string, image?: string | null) => {
      if (!selectedCategoryId) return;
      try {
        const response = await axios.post('/api/notes/pages', {
          title,
          color,
          icon,
          image,
          categoryId: selectedCategoryId,
        });
        setCategoryPages(prev => [response.data.data, ...prev]);
        setSelectedSectionId(null);
        setSelectedPageId(response.data.data._id as string);
      } catch (error) {
        console.error('Error adding category page:', error);
      }
    },
    [selectedCategoryId],
  );

  const handleQuickNote = useCallback(async () => {
    try {
      // 1. Fetch/Create 'Other Notes' Category
      let category = categories.find(c => c.name === 'Other Notes');
      if (!category) {
        const catRes = await axios.post('/api/notes/categories', {name: 'Other Notes'});
        category = catRes.data.data;
        setCategories(prev => [...prev, category as INoteCategory]);
      }

      // 2. Fetch/Create 'Other' Section
      // Using API directly to make sure we don't rely only on local state which might be empty
      const secRes = await axios.get(`/api/notes/sections?categoryId=${category!._id}`);
      let section = secRes.data.data.find((s: INoteSection) => s.name === 'Other');
      if (!section) {
        const createSecRes = await axios.post('/api/notes/sections', {name: 'Other', categoryId: category!._id});
        section = createSecRes.data.data;
        if (selectedCategoryId === category!._id) {
          setSections(prev => [...prev, section]);
        }
      }

      // 3. Create Page
      const pageRes = await axios.post('/api/notes/pages', {title: 'New Note', sectionId: section._id});
      const newPage = pageRes.data.data;

      // 4. Navigate to new Quick Note — React 18 batches these automatically
      setSelectedCategoryId(category!._id as string);
      setSelectedSectionId(section._id as string);
      setSelectedPageId(newPage._id as string);
    } catch (error) {
      console.error('Error creating quick note:', error);
      alert('Failed to create quick note.');
    }
  }, [categories, selectedCategoryId]);

  // Applies an update to a page wherever it currently lives (section list or category root list)
  const applyPageUpdate = useCallback((updated: INotePage) => {
    setPages(prev => prev.map(page => (page._id === updated._id ? updated : page)));
    setCategoryPages(prev => prev.map(page => (page._id === updated._id ? updated : page)));
    setOpenPage(prev => (prev && prev._id === updated._id ? updated : prev));
    // Saves come back as the whole note, so they keep the cache current
    fullPageCache.current.set(updated._id as string, {at: Date.now(), page: Promise.resolve(updated)});
  }, []);

  const handleRenamePage = useCallback(
    async (id: string, title: string, color?: string, icon?: string, image?: string | null) => {
      try {
        const response = await axios.put(`/api/notes/pages/${id}`, {title, color, icon, image});
        applyPageUpdate(response.data.data);
      } catch (error) {
        console.error('Error renaming page:', error);
      }
    },
    [applyPageUpdate],
  );

  const handleDeletePage = useCallback(
    async (id: string) => {
      try {
        await axios.delete(`/api/notes/pages/${id}`);
        fullPageCache.current.delete(id);
        setPages(prev => prev.filter(page => page._id !== id));
        setCategoryPages(prev => prev.filter(page => page._id !== id));
        if (selectedPageId === id) setSelectedPageId(null);
      } catch (error) {
        console.error('Error deleting page:', error);
      }
    },
    [selectedPageId],
  );

  const [selectedPageToMove, setSelectedPageToMove] = useState<INotePage | null>(null);

  // Recent pages tracking (persisted in localStorage)
  const [recentPages, setRecentPages] = useState<
    Array<{
      id: string;
      title: string;
      categoryId: string;
      categoryName: string;
      sectionId: string;
      sectionName: string;
      timestamp: number;
    }>
  >([]);

  /**
   * Move a page to a new destination — either a section (dest.sectionId set)
   * or directly under a category root (dest.sectionId === null).
   */
  const handleMovePage = useCallback(
    async (pageId: string, dest: {sectionId: string | null; categoryId: string}) => {
      try {
        await axios.put(`/api/notes/pages/${pageId}`, {
          sectionId: dest.sectionId,
          categoryId: dest.sectionId ? null : dest.categoryId,
        });
        fullPageCache.current.delete(pageId);

        const movedToCurrentSection = !!dest.sectionId && dest.sectionId === selectedSectionId;
        const movedToCurrentCategoryRoot = !dest.sectionId && dest.categoryId === selectedCategoryId;

        // Remove from any list it no longer belongs to
        if (!movedToCurrentSection) setPages(prev => prev.filter(p => p._id !== pageId));
        if (!movedToCurrentCategoryRoot) setCategoryPages(prev => prev.filter(p => p._id !== pageId));
        if (!movedToCurrentSection && !movedToCurrentCategoryRoot && selectedPageId === pageId) {
          setSelectedPageId(null);
        }

        // Invalidate destination caches so the page appears when navigating there
        if (dest.sectionId) {
          delete pagesCache.current[dest.sectionId];
          if (movedToCurrentSection) fetchPages(dest.sectionId);
        } else {
          delete categoryPagesCache.current[dest.categoryId];
          if (movedToCurrentCategoryRoot) fetchCategoryPages(dest.categoryId);
        }

        setSelectedPageToMove(null);
      } catch (error) {
        console.error('Error moving page:', error);
        alert('Failed to move page.');
      }
    },
    [selectedSectionId, selectedCategoryId, selectedPageId, fetchPages, fetchCategoryPages],
  );

  const handleTogglePageInactive = useCallback(
    async (id: string, isInactive: boolean) => {
      try {
        const response = await axios.put(`/api/notes/pages/${id}`, {isInactive});
        applyPageUpdate(response.data.data);
      } catch (error) {
        console.error('Error toggling page inactive:', error);
      }
    },
    [applyPageUpdate],
  );

  // Pin a page to the top of its section (shows at once; rolls back if the save fails)
  const handleTogglePagePin = useCallback(
    async (id: string, isPinned: boolean) => {
      setPages(prev => prev.map(p => (p._id === id ? ({...p, isPinned} as INotePage) : p)));
      try {
        const response = await axios.put(`/api/notes/pages/${id}`, {isPinned});
        applyPageUpdate(response.data.data);
      } catch (error) {
        console.error('Error pinning page:', error);
        setPages(prev => prev.map(p => (p._id === id ? ({...p, isPinned: !isPinned} as INotePage) : p)));
      }
    },
    [applyPageUpdate],
  );

  const handleSetParentPage = useCallback(
    async (pageId: string, parentPageId: string | null) => {
      try {
        const response = await axios.put(`/api/notes/pages/${pageId}`, {parentPageId});
        applyPageUpdate(response.data.data);
      } catch (error) {
        console.error('Error setting parent page:', error);
      }
    },
    [applyPageUpdate],
  );

  const handleUpdatePage = useCallback(
    async (id: string, updates: Partial<INotePage>) => {
      try {
        const response = await axios.put(`/api/notes/pages/${id}`, updates);
        applyPageUpdate(response.data.data);
      } catch (error) {
        console.error('Error updating page:', error);
      }
    },
    [applyPageUpdate],
  );

  const handleOpenPageFromDashboard = useCallback((id: string, tabId?: string) => {
    setSelectedPageId(id);
    setTargetTabId(tabId);
  }, []);

  const handleSavePageContent = useCallback(
    async (id: string, data: any) => {
      // data coming from NoteEditor is now the 'tabs' array
      // Do NOT swallow errors — let them propagate to NoteEditor so isDirty stays true
      const response = await axios.put(`/api/notes/pages/${id}`, {tabs: data});
      applyPageUpdate(response.data.data);
    },
    [applyPageUpdate],
  );

  const handleReorderPages = useCallback(
    async (newOrder: INotePage[]) => {
      setPages(newOrder);
      try {
        await axios.put('/api/notes/pages/reorder', {
          items: newOrder.map((page, index) => ({id: page._id, order: index})),
        });
      } catch (error) {
        console.error('Error reordering pages:', error);
        if (selectedSectionId) fetchPages(selectedSectionId);
      }
    },
    [selectedSectionId],
  );

  // Reorder pages that live at the category root
  const handleReorderCategoryPages = useCallback(
    async (newOrder: INotePage[]) => {
      setCategoryPages(newOrder);
      try {
        await axios.put('/api/notes/pages/reorder', {
          items: newOrder.map((page, index) => ({id: page._id, order: index})),
        });
      } catch (error) {
        console.error('Error reordering category pages:', error);
        if (selectedCategoryId) {
          delete categoryPagesCache.current[selectedCategoryId];
          fetchCategoryPages(selectedCategoryId);
        }
      }
    },
    [selectedCategoryId, fetchCategoryPages],
  );

  const selectedPage =
    pages.find(p => p._id === selectedPageId) || categoryPages.find(p => p._id === selectedPageId) || null;

  // Pointing at a page in the list starts loading it, so it's usually there by the click
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleListHover = useCallback(
    (event: React.PointerEvent) => {
      const id = (event.target as HTMLElement).closest<HTMLElement>('[data-page-id]')?.dataset.pageId;
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      if (!id || id === selectedPageId) return;
      // A short pause first, so sweeping the pointer down the list doesn't load every note
      hoverTimer.current = setTimeout(() => void loadFullPage(id).catch(() => undefined), 120);
    },
    [loadFullPage, selectedPageId],
  );
  const handleListLeave = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  // Load the full note when one is opened (a list entry that's already complete is used as-is)
  const selectedIsFull = !!selectedPage && !(selectedPage as INotePage & {summary?: boolean}).summary;
  useEffect(() => {
    if (!selectedPageId) {
      setOpenPage(null);
      return;
    }
    setOpenPageError(null);
    if (selectedIsFull && selectedPage) {
      setOpenPage(selectedPage);
      return;
    }
    let cancelled = false;
    setOpenPage(prev => (prev && prev._id === selectedPageId ? prev : null));
    loadFullPage(selectedPageId)
      .then(page => {
        if (!cancelled) setOpenPage(page);
      })
      .catch(() => {
        if (!cancelled) setOpenPageError('This note could not be loaded. Check your connection and try again.');
      });
    return () => {
      cancelled = true;
    };
    // Only when the selection changes (or its list entry becomes complete); edits arrive via applyPageUpdate
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPageId, selectedIsFull]);
  const editorPage = openPage && openPage._id === selectedPageId ? openPage : null;
  const currentCategory = categories.find(c => c._id === selectedCategoryId);
  const currentSection = sections.find(s => s._id === selectedSectionId);
  // Vendor, project and people notebooks turn each section into a vendor, project or person page
  const notebookKind =
    currentCategory?.kind === 'vendor' || currentCategory?.kind === 'project' || currentCategory?.kind === 'people' ? currentCategory.kind : null;
  const sectionNoun = notebookKind === 'people' ? 'person' : notebookKind || 'section';
  // Project-style note actions (decisions, attention) only apply to vendors and projects
  const projectNotebookKind = notebookKind === 'vendor' || notebookKind === 'project' ? notebookKind : null;

  const handleAddVendor = useCallback(async () => {
    const name = window.prompt(notebookKind === 'project' ? 'Project name' : notebookKind === 'people' ? 'Person’s name' : 'Vendor name');
    if (!name?.trim()) return;
    await handleAddSection(name.trim().slice(0, 60));
    // Makes them selectable in "Assigned to" straight away
    if (notebookKind === 'people') void reloadStaffList();
  }, [handleAddSection, notebookKind]);

  // People pages: who has one, so tasks assigned to them count towards their page
  const staffList = useStaffList();
  // Open tasks linked to each section (and, for people, assigned to them), for the sidebar badges and overview banners
  const sectionTaskCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const people = (staffList || []).filter(person => person.sectionId);
    workspaceTasks.forEach(task => {
      if (task.isArchived || task.isTemplate || statusOf(task) === 'done') return;
      // Every vendor, project or person it's linked to (the main link and any others)
      const ids = linkIdsOf(task);
      ids.forEach(id => (counts[id] = (counts[id] || 0) + 1));
      const assignee = task.assignedTo?.name ? people.find(person => isAssignedTo(task, person)) : undefined;
      if (assignee?.sectionId && !ids.includes(assignee.sectionId)) counts[assignee.sectionId] = (counts[assignee.sectionId] || 0) + 1;
    });
    return counts;
  }, [workspaceTasks, staffList]);

  // Notes opened from a project or vendor page get the "Create from note" actions
  const noteProject = useMemo(
    () =>
      projectNotebookKind && currentSection && pages.some(p => p._id === selectedPageId)
        ? {_id: String(currentSection._id), name: currentSection.name, categoryId: String(currentSection.categoryId)}
        : null,
    [projectNotebookKind, currentSection, pages, selectedPageId],
  );

  const changeNotebookKind = useCallback(
    (next: 'standard' | 'vendor' | 'project' | 'people') => {
      if (!currentCategory || next === (currentCategory.kind || 'standard')) return;
      const message =
        next === 'vendor'
          ? `Make "${currentCategory.name}" a vendor notebook? Each section becomes a vendor page with an org chart, contacts, tasks, links, agreements, and classified notes. Your existing pages stay as they are.`
          : next === 'project'
          ? `Make "${currentCategory.name}" a project notebook? Each section becomes a project page with project contacts, tasks, links, agreements, and notes. Your existing pages stay as they are.`
          : next === 'people'
          ? `Make "${currentCategory.name}" a People notebook? Each section becomes a person page with their details, the tasks you've assigned them, talking points, and notes. Each person also appears under "Assigned to" on tasks. Your existing pages stay as they are.`
          : `Make "${currentCategory.name}" a regular notebook? Vendor, project and people details are kept and come back if you switch again.`;
      if (!confirm(message)) return;
      handleUpdateCategory(currentCategory._id as string, {
        kind: next,
        ...(next !== 'standard' && !currentCategory.noteClasses?.length
          ? {noteClasses: next === 'project' ? DEFAULT_PROJECT_NOTE_CLASSES : next === 'people' ? DEFAULT_PEOPLE_NOTE_CLASSES : DEFAULT_VENDOR_NOTE_CLASSES}
          : {}),
      })
        .then(() => void reloadStaffList())
        .catch(() => alert('Couldn’t change the notebook type. Try again.'));
    },
    [currentCategory, handleUpdateCategory],
  );

  // Load recent pages from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('NOTES_RECENT_PAGES');
    if (saved) {
      try {
        setRecentPages(JSON.parse(saved));
      } catch {}
    }
  }, []);

  // Track page visits for the dashboard (works for section pages and category-root pages)
  useEffect(() => {
    if (!selectedPageId || !selectedCategoryId) return;
    const cat = categories.find(c => c._id === selectedCategoryId);
    if (!cat) return;

    const sectionPage = selectedSectionId ? pages.find(p => p._id === selectedPageId) : undefined;
    const categoryPage = categoryPages.find(p => p._id === selectedPageId);
    const page = sectionPage || categoryPage;
    if (!page) return;

    const sec = sectionPage ? sections.find(s => s._id === selectedSectionId) : undefined;

    setRecentPages(prev => {
      const filtered = prev.filter(p => p.id !== selectedPageId);
      const updated = [
        {
          id: selectedPageId,
          title: page.title || 'Untitled',
          categoryId: selectedCategoryId,
          categoryName: cat.name,
          sectionId: sec ? (selectedSectionId as string) : '',
          sectionName: sec ? sec.name : '',
          timestamp: Date.now(),
        },
        ...filtered,
      ].slice(0, 8);
      localStorage.setItem('NOTES_RECENT_PAGES', JSON.stringify(updated));
      return updated;
    });
  }, [selectedPageId]);

  // All three at once, like opening a search result (this used to wait 300 ms in two steps)
  const handleJumpToRecentPage = useCallback((rp: {id: string; categoryId: string; sectionId: string}) => {
    setSelectedCategoryId(rp.categoryId);
    setSelectedSectionId(rp.sectionId || null);
    setSelectedPageId(rp.id);
  }, []);

  const categoryRecentPages = useMemo(
    () => (selectedCategoryId ? recentPages.filter(rp => rp.categoryId === selectedCategoryId).slice(0, 2) : []),
    [recentPages, selectedCategoryId],
  );

  const handleJumpToRecentInSection = useCallback((sectionId: string, pageId: string) => {
    setSelectedSectionId(sectionId || null);
    setSelectedPageId(pageId);
  }, []);

  const formatTimeAgo = useCallback((ts: number) => {
    const d = Date.now() - ts;
    const m = Math.floor(d / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const days = Math.floor(h / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(ts).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
  }, []);

  const dateStr = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
    [],
  );

  const handleOpenImportant = useCallback(() => setIsImportantOpen(true), []);
  const handleOpenKeyTasks = useCallback(() => setIsKeyTasksOpen(true), []);
  const handleOpenSearch = useCallback(() => setIsSearchOpen(true), []);
  const handleCloseImportant = useCallback(() => setIsImportantOpen(false), []);
  const handleCloseKeyTasks = useCallback(() => setIsKeyTasksOpen(false), []);
  const handleCloseSearch = useCallback(() => setIsSearchOpen(false), []);

  const [isToDoListOpen, setIsToDoListOpen] = useState(false);
  const handleOpenToDoList = useCallback(() => setIsToDoListOpen(true), []);
  const handleCloseToDoList = useCallback(() => setIsToDoListOpen(false), []);

  const [isContactListOpen, setIsContactListOpen] = useState(false);
  const handleOpenContactList = useCallback(() => setIsContactListOpen(true), []);
  const handleCloseContactList = useCallback(() => setIsContactListOpen(false), []);

  const [isDirectTaskCreateOpen, setIsDirectTaskCreateOpen] = useState(false);

  const [isBookmarksOpen, setIsBookmarksOpen] = useState(false);
  const [isRememberOpen, setIsRememberOpen] = useState(false);
  const [isPromptLibraryOpen, setIsPromptLibraryOpen] = useState(false);

  const handleToggleCategoryCollapse = useCallback(() => setMobileNavigation(v => !v), []);
  const handleToggleSectionCollapse = useCallback(
    () => setIsSectionCollapsed(!isSectionCollapsed),
    [isSectionCollapsed],
  );

  // Standalone Rewrite Modal
  const [isRewriteOpen, setIsRewriteOpen] = useState(false);
  const handleOpenRewrite = useCallback(() => setIsRewriteOpen(true), []);
  const handleCloseRewrite = useCallback(() => setIsRewriteOpen(false), []);

  // Logic & Style Refiner Modal
  const [isRefinerOpen, setIsRefinerOpen] = useState(false);
  const handleOpenRefiner = useCallback(() => setIsRefinerOpen(true), []);
  const handleCloseRefiner = useCallback(() => setIsRefinerOpen(false), []);

  // Contract Redline Analyzer Modal
  const [isRedlineOpen, setIsRedlineOpen] = useState(false);
  const handleOpenRedline = useCallback(() => setIsRedlineOpen(true), []);
  const handleCloseRedline = useCallback(() => setIsRedlineOpen(false), []);

  // Humanizer Modal
  const [isHumanizerOpen, setIsHumanizerOpen] = useState(false);
  const handleOpenHumanizer = useCallback(() => setIsHumanizerOpen(true), []);
  const handleCloseHumanizer = useCallback(() => setIsHumanizerOpen(false), []);

  // Truth Teller Modal
  const [isTruthTellerOpen, setIsTruthTellerOpen] = useState(false);
  const handleOpenTruthTeller = useCallback(() => setIsTruthTellerOpen(true), []);
  const handleCloseTruthTeller = useCallback(() => setIsTruthTellerOpen(false), []);

  const {data: session} = useSession();

  const userName = useMemo(() => {
    const n = (session?.user as any)?.name || session?.user?.email || '';
    return n.split(' ')[0].split('@')[0];
  }, [session]);

  const userInitial = useMemo(() => {
    const n = (session?.user as any)?.name || session?.user?.email || 'U';
    return n.charAt(0).toUpperCase();
  }, [session]);

  const isAdmin = session?.user?.email === 'lankanprinze@gmail.com';
  const router = useRouter();

  // AI Chat Modal handlers
  const handleOpenAIChat = useCallback(() => setIsAIChatOpen(true), []);
  const handleCloseAIChat = useCallback(() => setIsAIChatOpen(false), []);

  // Determine API keys for AI Chat
  const geminiApiKey = useMemo(() => {
    if (session?.user && (session.user as any).googleApiEnabled) return 'GEMINI_SCOPED';
    return null;
  }, [session]);

  const openaiApiKey = useMemo(() => {
    if (session?.user && (session.user as any).openAiApiEnabled) return 'MANAGED';
    return null;
  }, [session]);

  // Image Extraction Modal
  const [isImageExtractOpen, setIsImageExtractOpen] = useState(false);
  const handleOpenImageExtract = useCallback(() => setIsImageExtractOpen(true), []);
  const handleCloseImageExtract = useCallback(() => setIsImageExtractOpen(false), []);

  // Assessment Modal
  const [isAssessmentOpen, setIsAssessmentOpen] = useState(false);
  const handleOpenAssessment = useCallback(() => setIsAssessmentOpen(true), []);
  const handleCloseAssessment = useCallback(() => setIsAssessmentOpen(false), []);

  // Badge Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const handleOpenSettings = useCallback(() => setIsSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setIsSettingsOpen(false), []);

  const toolItems = useMemo<Array<{label: string; Icon: typeof SparklesIcon; action: () => void}>>(
    () => [
      {label: 'Executive overview', Icon: PresentationChartBarIcon, action: () => setIsExecutiveModalOpen(true)},
      {label: 'AI assistant', Icon: SparklesIcon, action: handleOpenAIChat},
      {label: 'Assign work', Icon: UserPlusIcon, action: () => setIsAssignWorkOpen(true)},
      {label: 'Org chart', Icon: BuildingOffice2Icon, action: () => setIsOrgChartOpen(true)},
      {label: 'Calendar', Icon: CalendarDaysIcon, action: () => setIsCalendarOpen(true)},
      {label: 'Google Drive', Icon: CloudIcon, action: () => setIsDriveOpen(true)},
      {label: 'Contacts', Icon: UserGroupIcon, action: handleOpenContactList},
      {label: 'Bookmarks', Icon: BookmarkIcon, action: () => setIsBookmarksOpen(true)},
      {label: 'Remember', Icon: LightBulbIcon, action: () => setIsRememberOpen(true)},
      {label: 'Prompt library', Icon: ChatBubbleBottomCenterTextIcon, action: () => setIsPromptLibraryOpen(true)},
      {label: 'Process flows', Icon: ShareIcon, action: () => window.open('/process-flow', '_blank', 'noopener')},
      {label: 'Important notes', Icon: ExclamationCircleIcon, action: handleOpenImportant},
      {label: 'Flagged notes', Icon: FlagIcon, action: handleOpenKeyTasks},
      {label: 'Note reminders', Icon: BellAlertIcon, action: handleOpenToDoList},
      {label: 'Record audio', Icon: MicrophoneIcon, action: () => setIsAudioRecorderOpen(true)},
      {label: 'Scroll capture', Icon: ViewfinderCircleIcon, action: () => setIsScrollCaptureOpen(true)},
      {label: 'Saved captures', Icon: RectangleStackIcon, action: () => setIsCaptureLibraryOpen(true)},
      {label: 'Rewrite', Icon: PencilSquareIcon, action: handleOpenRewrite},
      {label: 'Image extraction', Icon: PhotoIcon, action: handleOpenImageExtract},
      {label: 'Assessment', Icon: ClipboardDocumentCheckIcon, action: handleOpenAssessment},
      {label: 'Style refiner', Icon: AdjustmentsHorizontalIcon, action: handleOpenRefiner},
      {label: 'Contract review', Icon: ScaleIcon, action: handleOpenRedline},
      {label: 'Humanizer', Icon: FaceSmileIcon, action: handleOpenHumanizer},
      {label: 'Truth teller', Icon: ShieldCheckIcon, action: handleOpenTruthTeller},
      ...(isAdmin
        ? [
            {label: 'Camera', Icon: VideoCameraIcon, action: () => setIsCameraOpen(true)},
            // Admin-only v2 of the contract analyzer lives on its own page under /notes
            {label: 'Contract review v2', Icon: DocumentMagnifyingGlassIcon, action: () => router.push('/notes/contract-review')},
          ]
        : []),
    ],
    [
      handleOpenAIChat,
      handleOpenContactList,
      handleOpenImportant,
      handleOpenKeyTasks,
      handleOpenToDoList,
      handleOpenRewrite,
      handleOpenImageExtract,
      handleOpenAssessment,
      handleOpenRefiner,
      handleOpenRedline,
      handleOpenHumanizer,
      handleOpenTruthTeller,
      isAdmin,
      router,
    ],
  );

  // Focus Mode Toggle
  const toggleFocusMode = useCallback(() => {
    setIsFocusMode(prev => !prev);
  }, []);

  // Create Page handler for CommandPalette — works inside a section OR directly in a category
  const handleCreatePageFromPalette = useCallback(() => {
    if (selectedSectionId) {
      handleAddPage('New Page');
    } else if (selectedCategoryId) {
      handleAddCategoryPage('New Page');
    }
  }, [selectedSectionId, selectedCategoryId, handleAddPage, handleAddCategoryPage]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (workspaceView !== 'notes') return;
      // Ctrl+K / Cmd+K — Command Palette
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      }
      // Ctrl+\ / Cmd+\ — Focus Mode
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setIsFocusMode(prev => !prev);
      }
      // Ctrl+N / Cmd+N — New Page (in current section, or directly in current notebook)
      if ((e.ctrlKey || e.metaKey) && e.key === 'n' && (selectedSectionId || selectedCategoryId)) {
        e.preventDefault();
        if (selectedSectionId) handleAddPage('New Page');
        else handleAddCategoryPage('New Page');
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [workspaceView, selectedSectionId, selectedCategoryId, handleAddPage, handleAddCategoryPage]);

  // Alt+P opens the prompt library from anywhere in the workspace (notes or tasks)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyP') return;
      e.preventDefault();
      setIsPromptLibraryOpen(open => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Fetch the editor in the background once the page has settled
  useEffect(() => {
    const warm = () => void loadNoteEditor();
    const w = window as Window & {requestIdleCallback?: (cb: () => void) => number};
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);

  // Lazily loaded windows: mounted from their first opening
  const toDoMounted = useOpenedOnce(isToDoListOpen || isDirectTaskCreateOpen);
  const tasksTabMounted = useOpenedOnce(workspaceView === 'tasks');
  const contactsMounted = useOpenedOnce(isContactListOpen);
  const bookmarksMounted = useOpenedOnce(isBookmarksOpen);
  const rememberMounted = useOpenedOnce(isRememberOpen);
  const rewriteMounted = useOpenedOnce(isRewriteOpen);
  const imageExtractMounted = useOpenedOnce(isImageExtractOpen);
  const assessmentMounted = useOpenedOnce(isAssessmentOpen);
  const aiChatMounted = useOpenedOnce(isAIChatOpen);
  const keyTasksMounted = useOpenedOnce(isKeyTasksOpen);
  const importantMounted = useOpenedOnce(isImportantOpen);
  const searchMounted = useOpenedOnce(isSearchOpen);
  const executiveMounted = useOpenedOnce(isExecutiveModalOpen);
  const calendarMounted = useOpenedOnce(isCalendarOpen);
  const driveMounted = useOpenedOnce(isDriveOpen);
  const settingsMounted = useOpenedOnce(isSettingsOpen);

  return (
    <OpenWorkspaceNoteContext.Provider value={openWorkspaceNote}>
    <OpenVendorContext.Provider value={openVendor}>
    <BadgeSettingsProvider>
      <div className={styles.workspace}>
        <ToolRail
          collapseIcon={ChevronDoubleLeftIcon}
          expanded={isToolbarExpanded}
          items={toolItems}
          onToggle={toggleToolbar}
          toggleIcon={WrenchScrewdriverIcon}
        />
        {!isFocusMode && workspaceView === 'notes' && isNotebookSidebarCollapsed && (
          <aside aria-label="Notebook sidebar (minimized)" className={styles.sidebarRail}>
            <button aria-label="Expand notebook sidebar" onClick={toggleNotebookSidebar} title="Expand sidebar">
              <ChevronDoubleRightIcon />
            </button>
            <Link aria-label="Home" href="/" title="Home">
              <BookOpenIcon />
            </Link>
            <button aria-label="Notebooks" onClick={toggleNotebookSidebar} title="Notebooks">
              <DocumentTextIcon />
            </button>
            <button aria-label="Search notes" onClick={handleOpenSearch} title="Search notes (⌘ K)">
              <MagnifyingGlassIcon />
            </button>
            <button aria-label="Workspace settings" className={styles.railBottom} onClick={handleOpenSettings} title="Workspace settings">
              <Cog6ToothIcon />
            </button>
          </aside>
        )}
        {!isFocusMode && workspaceView === 'notes' && !isNotebookSidebarCollapsed && (
          <aside className={styles.sidebar}>
            <div className={styles.brandRow}>
              <Link className={styles.brand} href="/">
                <BookOpenIcon />{' '}
                <span>
                  notebook<span className={styles.brandDot}>.</span>
                </span>
              </Link>
              <button aria-label="Minimize notebook sidebar" className={styles.collapseButton} onClick={toggleNotebookSidebar} title="Minimize">
                <ChevronDoubleLeftIcon />
              </button>
            </div>
            <div className={styles.workspaceLabel}>Personal workspace</div>
            <nav aria-label="Workspace" className={styles.navigation}>
              <button aria-current="page" onClick={() => changeView('notes')}>
                <DocumentTextIcon />
                Notes<span>{categories.length}</span>
              </button>
              <button
                aria-pressed={!isTaskSidebarCollapsed}
                onClick={toggleTaskSidebar}
                title={isTaskSidebarCollapsed ? 'Show task sidebar' : 'Hide task sidebar'}>
                <ClipboardDocumentListIcon />
                Tasks{activeTaskCount > 0 && <span>{activeTaskCount}</span>}
              </button>
              <button onClick={handleOpenSearch}>
                <MagnifyingGlassIcon />
                Search notes<kbd>⌘ K</kbd>
              </button>
            </nav>
            <div className={styles.notebooks}>
              <CategoryList
                badgeCounts={badgeCounts.categories}
                categories={categories}
                dbSize={dbSize}
                embedded
                isCollapsed={false}
                loading={false}
                onAddCategory={handleAddCategory}
                onDeleteCategory={handleDeleteCategory}
                onRenameCategory={handleRenameCategory}
                onReorderCategories={handleReorderCategories}
                onSelectCategory={id => {
                  handleSelectCategory(id);
                  changeView('notes');
                }}
                onToggleCollapse={() => setMobileNavigation(v => !v)}
                selectedCategoryId={selectedCategoryId}
              />
            </div>
            <div className={styles.sidebarFooter}>
              <button onClick={handleOpenSettings}>
                <Cog6ToothIcon />
                Workspace settings
              </button>
              <button onClick={() => signOut()}>
                <span className={styles.avatar}>{userInitial}</span>
                <span>
                  {userName || 'My workspace'}
                  <small>Personal account · Sign out</small>
                </span>
              </button>
            </div>
          </aside>
        )}
        <div className={styles.body}>
          <header className={styles.header}>
            <div className={styles.breadcrumb} data-deep={!!currentSection && workspaceView === 'notes'}>
              <button
                aria-expanded={mobileNavigation}
                aria-label="Toggle notebooks and pages"
                className={styles.mobileToggle}
                onClick={() => setMobileNavigation(v => !v)}>
                <RectangleGroupIcon />
              </button>
              <button
                aria-label="Notes home"
                className={styles.crumbRoot}
                onClick={() => {
                  changeView('notes');
                  handleSelectCategory(null);
                }}>
                Workspace
              </button>
              <ChevronRightIcon className={styles.crumbRoot} />
              {workspaceView === 'notes' && currentCategory && (currentSection || selectedPage) ? (
                <button
                  className={`${styles.crumbRoot} ${styles.crumbLink}`}
                  onClick={() => {
                    setSelectedSectionId(null);
                    setSelectedPageId(null);
                  }}
                  title={`Back to ${currentCategory.name}`}>
                  {currentCategory.name}
                </button>
              ) : (
                <strong className={styles.crumbRoot}>{workspaceView === 'tasks' ? 'Tasks' : currentCategory?.name || 'My notes'}</strong>
              )}
              {currentSection && workspaceView === 'notes' && (
                <>
                  <ChevronRightIcon className={styles.crumbRoot} />
                  {selectedPage ? (
                    <button className={styles.crumbBack} onClick={() => setSelectedPageId(null)} title={notebookKind ? `Back to ${sectionNoun} page` : 'Back to section'}>
                      <ChevronLeftIcon />
                      <span>{currentSection.name}</span>
                    </button>
                  ) : (
                    <span>{currentSection.name}</span>
                  )}
                </>
              )}
              {selectedPage && workspaceView === 'notes' && (
                <>
                  <ChevronRightIcon className={styles.crumbPage} />
                  <span className={styles.crumbPage}>{selectedPage.title}</span>
                </>
              )}
            </div>
            <div className={styles.headerActions}>
              {/* Phones have no room for the tools sidebar, so they keep this dropdown */}
              <details className={styles.tools}>
                <summary>
                  <SparklesIcon />
                  Tools
                  <ChevronDownIcon />
                </summary>
                <div>
                  {toolItems.map(({label, action}) => (
                    <button
                      key={label}
                      onClick={e => {
                        action();
                        e.currentTarget.closest('details')?.removeAttribute('open');
                      }}>
                      {label}
                    </button>
                  ))}
                </div>
              </details>
              <button
                aria-label={isFocusMode ? 'Exit focus mode' : 'Enter focus mode'}
                className={styles.iconButton}
                onClick={toggleFocusMode}
                title={isFocusMode ? 'Exit focus mode (Ctrl+\\)' : 'Focus mode: hide the side panels (Ctrl+\\)'}>
                {isFocusMode ? <ArrowsPointingInIcon /> : <ArrowsPointingOutIcon />}
              </button>
              {/* Quick tools: one quiet style, the icon tells them apart */}
              <div className={styles.quickTools}>
                {[
                  {label: 'Google Drive', Icon: CloudIcon, action: () => setIsDriveOpen(true)},
                  {label: 'Prompt library', Icon: ChatBubbleBottomCenterTextIcon, action: () => setIsPromptLibraryOpen(true)},
                  {label: 'Process flow', Icon: ShareIcon, action: () => window.open('/process-flow', '_blank', 'noopener')},
                  {label: 'Bookmarks', Icon: BookmarkIcon, action: () => setIsBookmarksOpen(true)},
                  {label: 'Remember', Icon: LightBulbIcon, action: () => setIsRememberOpen(true)},
                  {label: 'Contacts', Icon: UserGroupIcon, action: handleOpenContactList},
                  {label: 'Scroll capture', Icon: ViewfinderCircleIcon, action: () => setIsScrollCaptureOpen(true)},
                  {label: 'Captures', Icon: RectangleStackIcon, action: () => setIsCaptureLibraryOpen(true)},
                ].map(({label, Icon, action}) => (
                  <button className={styles.quickTool} key={label} onClick={action} title={label === 'Prompt library' ? 'Prompt library (Alt+P)' : label}>
                    <Icon />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <button
                className={styles.primaryButton}
                onClick={() => {
                  changeView('notes');
                  if (selectedCategoryId) handleCreatePageFromPalette();
                  else handleQuickNote();
                }}>
                <DocumentPlusIcon />
                New note
              </button>
            </div>
          </header>
          <div
            aria-label="Workspace view"
            className={styles.viewTabs}
            role="tablist"
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const view =
                event.key === 'Home'
                  ? 'notes'
                  : event.key === 'End'
                  ? 'tasks'
                  : workspaceView === 'notes'
                  ? 'tasks'
                  : 'notes';
              changeView(view);
              document.getElementById(view + '-tab')?.focus();
            }}>
            <button
              tabIndex={workspaceView === 'notes' ? 0 : -1}
              aria-controls="notes-panel"
              aria-selected={workspaceView === 'notes'}
              id="notes-tab"
              onClick={() => changeView('notes')}
              role="tab">
              <DocumentTextIcon />
              Notes
            </button>
            <button
              tabIndex={workspaceView === 'tasks' ? 0 : -1}
              aria-controls="tasks-panel"
              aria-selected={workspaceView === 'tasks'}
              id="tasks-tab"
              onClick={() => changeView('tasks')}
              role="tab">
              <ClipboardDocumentListIcon />
              Tasks
            </button>
            {(() => {
              const shown = !isTaskSidebarCollapsed && workspaceView === 'notes' && !isFocusMode;
              return (
                <button
                  aria-pressed={shown}
                  className={styles.showTaskSidebar}
                  onClick={() => {
                    changeView('notes');
                    setIsFocusMode(false);
                    if (shown || isTaskSidebarCollapsed) toggleTaskSidebar();
                  }}
                  title={shown ? 'Hide the task panel' : 'Show your tasks beside your notes'}>
                  <ClipboardDocumentListIcon />
                  {shown ? 'Hide task panel' : 'Show task panel'}
                </button>
              );
            })()}
          </div>
          <div
            aria-labelledby="tasks-tab"
            className={styles.taskPanel}
            hidden={workspaceView !== 'tasks'}
            id="tasks-panel"
            role="tabpanel">
            {tasksVisited && (
              <OpenWorkspaceNoteContext.Provider value={openWorkspaceNote}>
                <>
                  {advancedTasks ? <div className={styles.advancedTasks}><button className={styles.backToTasks} onClick={() => setAdvancedTasks(false)}>← Back to tasks</button><LegacyTasksApp embedded isActive={workspaceView === 'tasks'} onOpenNotes={() => changeView('notes')} /></div> : tasksTabMounted && <TasksWindow embedded isActive={workspaceView === 'tasks' && !isTasksWindowOpen} note={selectedPageId ? {id: selectedPageId, title: selectedPage?.title || 'Current note'} : null} onAdvanced={() => setAdvancedTasks(true)} />}
                </>
              </OpenWorkspaceNoteContext.Provider>
            )}
          </div>
          <div
            aria-labelledby="notes-tab"
            className={styles.notesPanel}
            data-mobile-navigation={mobileNavigation}
            hidden={workspaceView !== 'notes'}
            id="notes-panel"
            role="tabpanel">
            {!isFocusMode && (selectedCategoryId || mobileNavigation) && (
              <aside
                className={styles.pageSidebar}
                data-collapsed={isSectionCollapsed}
                onPointerLeave={handleListLeave}
                onPointerOver={handleListHover}
                style={sectionWidth ? ({'--section-w': `${sectionWidth}px`} as React.CSSProperties) : undefined}>
                <div className={styles.mobileNotebooks}>
                  {' '}
                  <CategoryList
                    badgeCounts={badgeCounts.categories}
                    categories={categories}
                    dbSize={dbSize}
                    embedded
                    isCollapsed={false}
                    loading={false}
                    onAddCategory={handleAddCategory}
                    onDeleteCategory={handleDeleteCategory}
                    onRenameCategory={handleRenameCategory}
                    onReorderCategories={handleReorderCategories}
                    onSelectCategory={handleSelectCategory}
                    onToggleCollapse={handleToggleCategoryCollapse}
                    selectedCategoryId={selectedCategoryId}
                  />
                </div>
                <SectionPageList
                  categoryName={currentCategory?.name}
                  categoryPages={categoryPages}
                  categoryRecentPages={categoryRecentPages}
                  isCollapsed={isSectionCollapsed}
                  loadingCategoryPages={loadingCategoryPages}
                  loadingPages={loadingPages}
                  loadingSections={loadingSections}
                  onAddCategoryPage={handleAddCategoryPage}
                  onAddPage={handleAddPage}
                  onAddSection={handleAddSection}
                  onDeletePage={handleDeletePage}
                  onDeleteSection={handleDeleteSection}
                  onJumpToRecentPage={handleJumpToRecentInSection}
                  onMovePage={setSelectedPageToMove}
                  onMovePageTo={handleMovePage}
                  onRenamePage={handleRenamePage}
                  onRenameSection={handleRenameSection}
                  onReorderCategoryPages={handleReorderCategoryPages}
                  onReorderPages={handleReorderPages}
                  onReorderSections={handleReorderSections}
                  onSelectCategoryPage={id => {
                    setSelectedSectionId(null);
                    setSelectedPageId(id);
                    setMobileNavigation(false);
                  }}
                  onSelectPage={id => {
                    setSelectedPageId(id);
                    setMobileNavigation(false);
                  }}
                  onSelectSection={handleSelectSectionFromList}
                  onSetParentPage={handleSetParentPage}
                  onToggleCollapse={handleToggleSectionCollapse}
                  onToggleInactive={handleTogglePageInactive}
                  onTogglePin={handleTogglePagePin}
                  pageBadgeCounts={badgeCounts.pages}
                  pages={pages}
                  sectionBadgeCounts={badgeCounts.sections}
                  sectionNoun={{one: sectionNoun, many: sectionNoun === 'person' ? 'people' : `${sectionNoun}s`}}
                  sectionTaskCounts={sectionTaskCounts}
                  sections={sections}
                  selectedCategoryId={selectedCategoryId}
                  selectedPageId={selectedPageId}
                  selectedSectionId={selectedSectionId}
                />
                {!isSectionCollapsed && (
                  <div
                    aria-label="Resize the sections panel"
                    aria-orientation="vertical"
                    aria-valuemax={SECTION_MAX}
                    aria-valuemin={SECTION_MIN}
                    aria-valuenow={sectionWidth ?? undefined}
                    className={styles.sectionResizer}
                    onDoubleClick={() => saveSectionWidth(null)}
                    onKeyDown={nudgeSectionWidth}
                    onPointerDown={startSectionResize}
                    role="separator"
                    tabIndex={0}
                    title="Drag to resize · double-click to reset"
                  />
                )}
              </aside>
            )}
            <main className={styles.editor}>
              {/* Page open: Editor */}
              {selectedPageId ? (
                <div className="h-full overflow-hidden">
                  {editorPage ? (
                    <NoteEditor
                      initialTabId={targetTabId}
                      key={selectedPageId}
                      onSave={handleSavePageContent}
                      page={editorPage}
                      project={noteProject}
                      projectKind={projectNotebookKind || undefined}
                    />
                  ) : openPageError ? (
                    <div className="flex h-full items-center justify-center px-6 text-center text-sm text-stone-500">{openPageError}</div>
                  ) : (
                    <PanelLoading />
                  )}
                </div>
              ) : /* Section selected, no page: File-explorer dashboard */
              selectedSectionId && notebookKind === 'people' && currentSection && currentCategory ? (
                <PersonPage
                  key={String(currentSection._id)}
                  loadingPages={loadingPages}
                  notebook={currentCategory}
                  onAddPage={handleAddVendorNote}
                  onOpenPage={handleOpenPageFromDashboard}
                  onReorderPages={handleReorderPages}
                  onUpdateNotebook={handleUpdateCategory}
                  onUpdatePage={handleUpdatePage}
                  pages={pages}
                  section={currentSection}
                />
              ) : selectedSectionId && projectNotebookKind && currentSection && currentCategory ? (
                <ProjectPage
                  key={String(currentSection._id)}
                  kind={projectNotebookKind}
                  loadingPages={loadingPages}
                  notebook={currentCategory}
                  onAddPage={handleAddVendorNote}
                  onOpenPage={handleOpenPageFromDashboard}
                  onReorderPages={handleReorderPages}
                  onUpdateNotebook={handleUpdateCategory}
                  onUpdatePage={handleUpdatePage}
                  pages={pages}
                  section={currentSection}
                />
              ) : selectedSectionId ? (
                <SectionDashboard
                  badgeCounts={badgeCounts.pages}
                  currentCategory={currentCategory}
                  currentSection={currentSection}
                  loadingPages={loadingPages}
                  onAddPage={title => handleAddPage(title)}
                  onOpenPage={handleOpenPageFromDashboard}
                  onUpdatePage={handleUpdatePage}
                  pages={pages}
                />
              ) : /* Category selected, no section: Sections overview */
              selectedCategoryId ? (
                <div className={styles.home}>
                  <div className={styles.eyebrow}>
                    {notebookKind === 'vendor' ? 'Vendor notebook' : notebookKind === 'project' ? 'Project notebook' : notebookKind === 'people' ? 'People notebook' : 'Notebook'}
                  </div>
                  <h1>{currentCategory?.name}</h1>
                  <p className={styles.intro}>
                    {`${sections.length} ${sectionNoun === 'person' ? (sections.length === 1 ? 'person' : 'people') : `${sectionNoun}${sections.length === 1 ? '' : 's'}`} · ${categoryPages.length} pages`}
                  </p>
                  <label className={styles.notebookKindToggle}>
                    Notebook type
                    <select
                      onChange={e => changeNotebookKind(e.target.value as 'standard' | 'vendor' | 'project' | 'people')}
                      value={currentCategory?.kind || 'standard'}>
                      <option value="standard">Regular</option>
                      <option value="vendor">Vendors</option>
                      <option value="project">Projects</option>
                      <option value="people">People</option>
                    </select>
                  </label>
                  <div className={styles.quickActions}>
                    <button onClick={() => handleAddCategoryPage('New Page')}>
                      <span className={styles.actionIcon}>
                        <DocumentPlusIcon />
                      </span>
                      <strong>New page</strong>
                      <span>A page directly in this notebook</span>
                    </button>
                    <button onClick={notebookKind ? handleAddVendor : () => handleAddSection('New Section')}>
                      <span className={styles.actionIcon}>
                        <PlusCircleIcon />
                      </span>
                      <strong>
                        {notebookKind === 'vendor' ? 'New vendor' : notebookKind === 'project' ? 'New project' : notebookKind === 'people' ? 'New person' : 'New section'}
                      </strong>
                      <span>
                        {notebookKind === 'vendor'
                          ? 'Org chart, contacts, tasks, links, agreements and notes'
                          : notebookKind === 'project'
                          ? 'Contacts, tasks, links, agreements and meeting notes'
                          : notebookKind === 'people'
                          ? 'Details, tasks you assign them, talking points and 1:1 notes'
                          : 'A group of related pages'}
                      </span>
                    </button>
                  </div>
                  <div className={styles.sectionHeading}>
                    <h2>Pages</h2>
                  </div>
                  {loadingCategoryPages ? (
                    <p className={styles.intro}>Loading pages…</p>
                  ) : categoryPages.length ? (
                    <div className={styles.recentList}>
                      {categoryPages.map(page => (
                        <button key={page._id as string} onClick={() => setSelectedPageId(page._id as string)}>
                          <DocumentTextIcon />
                          <span>
                            <strong>{page.title}</strong>
                          </span>
                          <ChevronRightIcon />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className={styles.intro}>No pages outside sections yet</p>
                  )}
                  <div className={styles.sectionHeading} style={{marginTop: 32}}>
                    <h2>{notebookKind === 'vendor' ? 'Vendors' : notebookKind === 'project' ? 'Projects' : notebookKind === 'people' ? 'People' : 'Sections'}</h2>
                  </div>
                  {notebookKind === 'people' && currentCategory && !loadingSections && (
                    <PeopleImport
                      categoryId={String(currentCategory._id)}
                      existingNames={sections.map(section => section.name)}
                      onAdded={added => {
                        setSections(prev => [...prev, ...added]);
                        delete sectionsCache.current[String(currentCategory._id)];
                        refreshVendorOptions();
                      }}
                    />
                  )}
                  {loadingSections ? (
                    <p className={styles.intro}>Loading sections…</p>
                  ) : (
                    <div className={styles.notebookGrid}>
                      {sections.map(section => {
                        const openTasks = sectionTaskCounts[section._id as string] || 0;
                        return (
                          <button key={section._id as string} onClick={() => handleSelectSection(section._id as string)}>
                            {openTasks > 0 && (
                              <em className={styles.taskBanner}>
                                <ClipboardDocumentListIcon />
                                {openTasks} open task{openTasks === 1 ? '' : 's'}
                              </em>
                            )}
                            {notebookKind === 'people' ? (
                              <i aria-hidden className={styles.personInitials}>
                                {section.name
                                  .split(/\s+/)
                                  .filter(Boolean)
                                  .slice(0, 2)
                                  .map(part => part[0]?.toUpperCase())
                                  .join('')}
                              </i>
                            ) : (
                              <BookOpenIcon />
                            )}
                            <strong>{section.name}</strong>
                            <span>
                              Open {sectionNoun} <ChevronRightIcon />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className={styles.home}>
                  <div className={styles.eyebrow}>Notes</div>
                  <h1>{dateStr}</h1>
                  <p className={styles.intro}>
                    {categories.length} notebook{categories.length === 1 ? '' : 's'}
                    {activeTaskCount > 0 ? ` · ${activeTaskCount} open task${activeTaskCount === 1 ? '' : 's'}` : ''}
                  </p>
                  <div className={styles.quickActions}>
                    <button onClick={handleQuickNote}>
                      <span className={styles.actionIcon}>
                        <DocumentPlusIcon />
                      </span>
                      <strong>New note</strong>
                      <span>A blank page in Other Notes</span>
                      <ChevronRightIcon />
                    </button>
                    <button onClick={() => changeView('tasks')}>
                      <span className={styles.actionIcon}>
                        <ClipboardDocumentListIcon />
                      </span>
                      <strong>Tasks</strong>
                      <span>Your task lists, beside your notes</span>
                      <ChevronRightIcon />
                    </button>
                  </div>
                  <div className={styles.sectionHeading}>
                    <h2>Recently opened</h2>
                  </div>
                  {recentPages.length ? (
                    <div className={styles.recentList}>
                      {recentPages.slice(0, 5).map(rp => (
                        <button key={rp.id} onClick={() => handleJumpToRecentPage(rp)}>
                          <DocumentTextIcon />
                          <span>
                            <strong>{rp.title}</strong>
                            <small>
                              {rp.categoryName}
                              {rp.sectionName ? ' / ' + rp.sectionName : ''}
                            </small>
                          </span>
                          <time>{formatTimeAgo(rp.timestamp)}</time>
                          <ChevronRightIcon />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className={styles.empty}>
                      <BookOpenIcon />
                      <h3>No pages opened yet</h3>
                      <p>The pages you open show up here.</p>
                      <button className={styles.primaryButton} onClick={handleQuickNote}>
                        New note
                      </button>
                    </div>
                  )}
                  <div className={styles.sectionHeading}>
                    <h2>Notebooks</h2>
                    <span>{categories.length}</span>
                  </div>
                  <div className={styles.notebookGrid}>
                    {categories.map(cat => (
                      <button key={cat._id as string} onClick={() => handleSelectCategory(cat._id as string)}>
                        <BookOpenIcon />
                        <strong>{cat.name}</strong>
                        <span>
                          Open notebook <ChevronRightIcon />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </main>
          </div>
        </div>

        {!isFocusMode && workspaceView === 'notes' &&
          (isTaskSidebarCollapsed ? (
            <aside aria-label="Task sidebar (minimized)" className={`${styles.sidebarRail} ${styles.taskRail}`}>
              <button aria-label="Expand task sidebar" onClick={toggleTaskSidebar} title="Expand tasks">
                <ChevronDoubleLeftIcon />
              </button>
              <button aria-label={`Tasks, ${activeTaskCount} open`} onClick={toggleTaskSidebar} title="Tasks">
                <ClipboardDocumentListIcon />
                {activeTaskCount > 0 && <span className={styles.railBadge}>{activeTaskCount}</span>}
              </button>
            </aside>
          ) : (
            <aside className={styles.taskSidebar}>
              <TaskWorkspace
                compact
                note={selectedPageId ? {id: selectedPageId, title: selectedPage?.title || 'Current note'} : null}
                onCollapse={toggleTaskSidebar}
                onExpand={() => setIsTasksWindowOpen(true)}
              />
              {isTasksWindowOpen && (
                <TasksWindow note={selectedPageId ? {id: selectedPageId, title: selectedPage?.title || 'Current note'} : null} onClose={() => setIsTasksWindowOpen(false)} />
              )}
            </aside>
          ))}

        {/* ── Modals ── */}
        {toDoMounted && (
        <ToDoListModal
          isDirectCreateOpen={isDirectTaskCreateOpen}
          isOpen={isToDoListOpen}
          onClose={handleCloseToDoList}
          onCloseDirectCreate={() => setIsDirectTaskCreateOpen(false)}
          onNavigate={task => (task ? handleJumpToTask(task) : undefined)}
        />
        )}
        {contactsMounted && <ContactListModal isOpen={isContactListOpen} onClose={handleCloseContactList} />}
        {bookmarksMounted && <BookmarkListModal isOpen={isBookmarksOpen} onClose={() => setIsBookmarksOpen(false)} />}
        {rememberMounted && <RememberModal isOpen={isRememberOpen} onClose={() => setIsRememberOpen(false)} />}
        {isAdmin && isCameraOpen && <CameraModal onClose={() => setIsCameraOpen(false)} />}
        {isAssignWorkOpen && <AssignWorkWindow onClose={() => setIsAssignWorkOpen(false)} />}
        {isOrgChartOpen && <OrgChartLauncher onClose={() => setIsOrgChartOpen(false)} onOpenSection={openVendor} />}
        {isPromptLibraryOpen && <PromptLibraryModal onClose={() => setIsPromptLibraryOpen(false)} />}
        {rewriteMounted && <StandaloneRewriteModal isOpen={isRewriteOpen} onClose={handleCloseRewrite} />}
        {imageExtractMounted && <ImageExtractionModal isOpen={isImageExtractOpen} onClose={handleCloseImageExtract} />}
        {assessmentMounted && <AssessmentModal isOpen={isAssessmentOpen} onClose={handleCloseAssessment} />}
        {aiChatMounted && (
        <UnifiedAIChatModal
          geminiApiKey={geminiApiKey}
          isOpen={isAIChatOpen}
          onClose={handleCloseAIChat}
          openaiApiKey={openaiApiKey}
        />
        )}
        {keyTasksMounted && (
        <FlaggedItemsModal
          fetchItems={fetchFlaggedTasks}
          icon="flag"
          isOpen={isKeyTasksOpen}
          onClose={handleCloseKeyTasks}
          onSelectTask={handleJumpToTask}
          title="Key Tasks"
        />
        )}
        {importantMounted && (
        <FlaggedItemsModal
          fetchItems={fetchImportantTasks}
          icon="important"
          isOpen={isImportantOpen}
          onClose={handleCloseImportant}
          onSelectTask={handleJumpToTask}
          title="Important Items"
        />
        )}
        {searchMounted && (
        <CommandPalette
          currentPageContent={editorPage?.tabs?.[0]?.content || ''}
          currentPageTitle={selectedPage?.title || ''}
          fetchItems={fetchSearchResults}
          isOpen={isSearchOpen}
          onClose={handleCloseSearch}
          onCreatePage={selectedSectionId || selectedCategoryId ? handleCreatePageFromPalette : undefined}
          onSelectTask={handleJumpToTask}
        />
        )}
        {executiveMounted && <ExecutiveModal isOpen={isExecutiveModalOpen} onClose={() => setIsExecutiveModalOpen(false)} />}
        {calendarMounted && <GoogleCalendarModal isOpen={isCalendarOpen} onClose={() => setIsCalendarOpen(false)} />}
        {driveMounted && <GoogleDriveModal isOpen={isDriveOpen} onClose={() => setIsDriveOpen(false)} />}
        {isScrollCaptureOpen && (
          <ScrollCaptureModal
            isOpen
            onClose={() => setIsScrollCaptureOpen(false)}
            onOpenLibrary={() => {
              setIsScrollCaptureOpen(false);
              setIsCaptureLibraryOpen(true);
            }}
          />
        )}
        {isCaptureLibraryOpen && (
          <ScrollCaptureLibrary
            isOpen
            onClose={() => setIsCaptureLibraryOpen(false)}
            onNewCapture={() => {
              setIsCaptureLibraryOpen(false);
              setIsScrollCaptureOpen(true);
            }}
          />
        )}
        <AudioRecorderModal
          isOpen={isAudioRecorderOpen}
          onClose={() => setIsAudioRecorderOpen(false)}
          onOpen={() => setIsAudioRecorderOpen(true)}
        />
        {settingsMounted && <BadgeSettingsModal isOpen={isSettingsOpen} onClose={handleCloseSettings} />}
        {isRefinerOpen && <LogicStyleRefiner onClose={handleCloseRefiner} />}
        {isRedlineOpen && <ContractRedlineAnalyzer onClose={handleCloseRedline} />}
        {isHumanizerOpen && <Humanizer onClose={handleCloseHumanizer} />}
        {isTruthTellerOpen && <TruthTeller onClose={handleCloseTruthTeller} />}

        {selectedPageToMove && (
          <MovePageModal
            categories={categories}
            currentCategoryId={
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ((selectedPageToMove.categoryId as any)?._id || selectedPageToMove.categoryId || selectedCategoryId) as
                | string
                | null
            }
            currentSectionId={
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ((selectedPageToMove.sectionId as any)?._id || selectedPageToMove.sectionId || null) as string | null
            }
            isOpen={!!selectedPageToMove}
            onClose={() => setSelectedPageToMove(null)}
            onMove={handleMovePage}
            pageId={selectedPageToMove._id as string}
            pageTitle={selectedPageToMove.title}
          />
        )}
      </div>
    </BadgeSettingsProvider>
    </OpenVendorContext.Provider>
    </OpenWorkspaceNoteContext.Provider>
  );
});

NotesLayout.displayName = 'NotesLayout';
const NotesWorkspace = React.memo(function NotesWorkspace() {return <TaskProvider><NotesLayout /></TaskProvider>;});
export default NotesWorkspace;
