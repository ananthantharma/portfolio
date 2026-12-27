/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  AlertCircle,
  Archive,
  BarChart3,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Columns2,
  Columns3,
  Command,
  Download,
  FileText,
  Flame,
  Grid2x2,
  Hash,
  Home,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  LayoutList,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Rows3,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  SquareCheck,
  Sun,
  Tag,
  Trash2,
  Undo2,
  Upload,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {Feedback} from '../../Notes/shell/feedback';
import {planTask} from '../aiSubtasks';
import {api} from '../api';
import type {CaptureSeed} from '../CaptureModal';
import {saveTaskChanges} from '../taskActions';
import {linkIcon, taskGroupsApi, useTaskCategories, useTaskGroups, useVendorOptions} from '../TaskExtras';
import {TaskProvider, useTaskCollection} from '../TaskProvider';
import TaskQuickMenu from '../TaskQuickMenu';
import {
  bucketOf,
  categoryColor,
  categoryOf,
  completedTime,
  completionStreak,
  daysUntil,
  defaultBucket,
  DUE_GROUPS,
  dueGroupOf,
  formatMinutes,
  parseQuickAdd,
  parseTasksCsv,
  startOfDay,
  Status,
  statusOf,
  Task,
  TASK_BUCKETS,
  TaskBucket,
  tasksToCsv,
  vendorIdOf,
  vendorOf,
} from '../types';
import QuickAddBar from './QuickAddBar';
import {
  BOARD_BY_OPTIONS,
  BoardBy,
  CategoryTab,
  COMPARE_TASKS,
  dueInDays,
  FOCUS_FILTERS,
  FocusFilter,
  GROUP_BY_OPTIONS,
  GroupBy,
  isOpenTask,
  Lane,
  readStorage,
  SMART_VIEWS,
  SmartScopeKey,
  SORT_OPTIONS,
  SortKey,
  StandaloneScope,
  StandaloneViewMode,
  STATUS_COLS,
  TONES,
  writeStorage,
} from './shared';
import TaskCategoryView from './TaskCategoryView';
import TaskListView from './TaskListView';
import type {MatrixQuadrant} from './TaskMatrixView';

// The page opens on Category (or List); everything else loads when first opened
const AssignWorkWindow = dynamic(() => import('../../Notes/AssignWorkWindow'), {ssr: false});
const CaptureModal = dynamic(() => import('../CaptureModal'), {ssr: false});
const ConfettiBurst = dynamic(() => import('../ConfettiBurst'), {ssr: false});
const NewTaskWindow = dynamic(() => import('../TaskPage').then(m => m.NewTaskWindow), {ssr: false});
const TaskPageView = dynamic(() => import('../TaskPage').then(m => m.TaskPageView), {ssr: false});
const TemplatesModal = dynamic(() => import('../TemplatesModal'), {ssr: false});
const FocusTimerModal = dynamic(() => import('./FocusTimerModal'), {ssr: false});
const QuickCommandPalette = dynamic(() => import('./QuickCommandPalette'), {ssr: false});
const ShortcutsModal = dynamic(() => import('./ShortcutsModal'), {ssr: false});
const TaskBoardView = dynamic(() => import('./TaskBoardView'), {ssr: false});
const TaskCalendarView = dynamic(() => import('./TaskCalendarView'), {ssr: false});
const TaskInsightsView = dynamic(() => import('./TaskInsightsView'), {ssr: false});
const TaskMatrixView = dynamic(() => import('./TaskMatrixView'), {ssr: false});


const STORAGE = {
  theme: 'STANDALONE_TASKS_THEME',
  viewMode: 'STANDALONE_TASKS_MODE_V2',
  catTab: 'STANDALONE_TASKS_CAT',
  sort: 'STANDALONE_TASKS_SORT',
  groupBy: 'STANDALONE_TASKS_GROUPBY',
  boardBy: 'STANDALONE_TASKS_BOARDBY',
  split: 'STANDALONE_TASKS_SPLIT',
  compact: 'STANDALONE_TASKS_COMPACT',
  collapsed: 'STANDALONE_TASKS_COLLAPSED',
  expanded: 'STANDALONE_TASKS_EXPANDED',
  sidebarOpen: 'STANDALONE_TASKS_SIDEBAR',
};

const scopeId = (s: StandaloneScope) => `${s.kind}:${s.key}`;

const VIEW_TABS: {key: StandaloneViewMode; label: string; Icon: typeof LayoutList; shortcut: string}[] = [
  {key: 'category', label: 'Category', Icon: LayoutGrid, shortcut: '1'},
  {key: 'list', label: 'List', Icon: LayoutList, shortcut: '2'},
  {key: 'board', label: 'Board', Icon: Columns3, shortcut: '3'},
  {key: 'calendar', label: 'Calendar', Icon: Calendar, shortcut: '4'},
  {key: 'matrix', label: 'Matrix', Icon: Grid2x2, shortcut: '5'},
  {key: 'insights', label: 'Insights', Icon: BarChart3, shortcut: '6'},
];

const PRIORITY_ORDER: Task['priority'][] = ['None', 'Low', 'Medium', 'High'];

function StandaloneTasksInner() {
  const {tasks, loading, error: loadError, refresh, busy, run, drafts, olderDone, loadOlderDone} = useTaskCollection();
  const vendors = useVendorOptions();
  const myGroups = useTaskGroups();
  const categories = useTaskCategories();

  // Persistent UI preferences
  const [dark, setDark] = useState(false);
  const [viewMode, setViewModeState] = useState<StandaloneViewMode>('category');
  const [scope, setScopeState] = useState<StandaloneScope>({kind: 'smart', key: 'open'});
  const [savedTab, setCatTabState] = useState<CategoryTab>('work');
  // A tab whose category was deleted falls back to the first one
  const catTab: CategoryTab = savedTab === 'all' || categoryOf(savedTab) ? savedTab : defaultBucket();
  const [sort, setSortState] = useState<SortKey>('smart');
  const [groupOverride, setGroupOverride] = useState<Partial<Record<string, GroupBy>>>({});
  const [boardBy, setBoardByState] = useState<BoardBy>('status');
  const [split, setSplitState] = useState(false);
  const [compact, setCompactState] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);

  // Filtering & selection state
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<FocusFilter | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [openedTaskId, setOpenedTaskId] = useState<string | null>(null);
  const [highlightIndex, setHighlightIndex] = useState<number>(-1);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals & productivity overlays
  const [creating, setCreating] = useState(false);
  const [capture, setCapture] = useState<CaptureSeed | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [focusTimerTaskId, setFocusTimerTaskId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{task: Task; x: number; y: number} | null>(null);
  const [aiPlanningId, setAiPlanningId] = useState<string | null>(null);

  // Custom group inline creation/rename
  const [groupForm, setGroupForm] = useState<{id: string; name: string} | null>(null);
  const groupFormCancelled = useRef(false);

  // Feedback: notices, errors, undo stack, confetti
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<{task: Task; nextId: string | null}[]>([]);
  const [undoVisible, setUndoVisible] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confetti, setConfetti] = useState<{x: number; y: number; key: number} | null>(null);

  const quickRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // Hydrate persisted settings
  useEffect(() => {
    setDark(readStorage(STORAGE.theme, false));
    setViewModeState(readStorage<StandaloneViewMode>(STORAGE.viewMode, 'category'));
    setCatTabState(readStorage<CategoryTab>(STORAGE.catTab, 'work'));
    setSortState(readStorage<SortKey>(STORAGE.sort, 'smart'));
    setGroupOverride(readStorage<Partial<Record<string, GroupBy>>>(STORAGE.groupBy, {}));
    setBoardByState(readStorage<BoardBy>(STORAGE.boardBy, 'status'));
    setSplitState(readStorage(STORAGE.split, false));
    setCompactState(readStorage(STORAGE.compact, false));
    setCollapsed(readStorage<string[]>(STORAGE.collapsed, []));
    setExpanded(readStorage<string[]>(STORAGE.expanded, []));
    setSidebarOpen(readStorage(STORAGE.sidebarOpen, true));
  }, []);

  const toggleTheme = () =>
    setDark(v => {
      writeStorage(STORAGE.theme, !v);
      return !v;
    });
  const setViewMode = (m: StandaloneViewMode) => {
    setViewModeState(m);
    writeStorage(STORAGE.viewMode, m);
  };
  const setCatTab = (c: CategoryTab) => {
    setCatTabState(c);
    setOpenedTaskId(null);
    writeStorage(STORAGE.catTab, c);
  };
  const setSort = (s: SortKey) => {
    setSortState(s);
    writeStorage(STORAGE.sort, s);
  };
  const setBoardBy = (b: BoardBy) => {
    setBoardByState(b);
    writeStorage(STORAGE.boardBy, b);
  };
  const toggleSplit = () =>
    setSplitState(v => {
      writeStorage(STORAGE.split, !v);
      return !v;
    });
  const toggleCompact = () =>
    setCompactState(v => {
      writeStorage(STORAGE.compact, !v);
      return !v;
    });
  const toggleSidebar = () =>
    setSidebarOpen(v => {
      writeStorage(STORAGE.sidebarOpen, !v);
      return !v;
    });
  const setScope = (next: StandaloneScope) => {
    setScopeState(next);
    setOpenedTaskId(null);
    setMobileDrawer(false);
    setHighlightIndex(-1);
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2800);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    return () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
  }, []);

  // Derived task collections
  const live = useMemo(() => tasks.filter(t => !t.isTemplate), [tasks]);
  const templates = useMemo(() => tasks.filter(t => !!t.isTemplate), [tasks]);
  const groupNameMap = useMemo(() => new Map((myGroups || []).map(g => [g._id, g.name])), [myGroups]);

  const groupKeyOf = useCallback(
    (t: Task) => {
      const v = vendorIdOf(t);
      if (v) return `v:${v}`;
      if (t.taskGroupId && groupNameMap.has(t.taskGroupId)) return `g:${t.taskGroupId}`;
      return 'none';
    },
    [groupNameMap],
  );

  const groupMeta = useCallback(
    (key: string): {label: string; kind: string; Icon: typeof Tag} => {
      if (key.startsWith('v:')) {
        const id = key.slice(2);
        const opt = vendors?.find(v => v._id === id);
        const fromTask = live.find(t => vendorIdOf(t) === id);
        const kind = opt?.kind || 'vendor';
        return {label: opt?.name || (fromTask && vendorOf(fromTask)?.name) || 'Linked', kind, Icon: linkIcon(kind)};
      }
      if (key.startsWith('g:')) return {label: groupNameMap.get(key.slice(2)) || 'Group', kind: 'mine', Icon: Tag};
      return {label: 'No group', kind: 'none', Icon: Inbox};
    },
    [vendors, live, groupNameMap],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inCatTab = useCallback((t: Task) => catTab === 'all' || bucketOf(t) === catTab, [catTab, categories]);

  const inScope = useCallback(
    (t: Task, s: StandaloneScope) => {
      if (s.kind === 'smart') {
        if (s.key === 'done') return !t.isArchived && statusOf(t) === 'done';
        if (s.key === 'archive') return !!t.isArchived;
        if (!isOpenTask(t)) return false;
        if (s.key === 'myday') return t.dueDate ? (daysUntil(t.dueDate) ?? 1) <= 0 : false;
        if (s.key === 'upcoming') {
          const d = daysUntil(t.dueDate);
          return d !== null && d >= 0;
        }
        if (s.key === 'in-progress') return statusOf(t) === 'in-progress';
        if (s.key === 'waiting') return !!t.assignedTo?.name;
        return true; // 'open'
      }
      return isOpenTask(t) && groupKeyOf(t) === s.key;
    },
    [groupKeyOf],
  );

  // Sidebar & tab counts + Today's Pulse metrics
  const {counts, todayPulse, popularTags, overdueTasks} = useMemo(() => {
    const c: Record<string, number> = {};
    const bump = (k: string) => (c[k] = (c[k] || 0) + 1);
    const tagMap = new Map<string, number>();
    const todayTs = startOfDay(new Date()).getTime();
    let doneToday = 0;
    let dueTodayOpen = 0;
    let estTodayMins = 0;
    const overdue: Task[] = [];

    live.forEach(t => {
      if (!t.isArchived && statusOf(t) === 'done') {
        if (startOfDay(new Date(completedTime(t))).getTime() === todayTs) doneToday += 1;
        return;
      }
      if (!isOpenTask(t)) return;
      bump(`bucket:${bucketOf(t)}`);
      bump('bucket:all');

      if (!inCatTab(t)) return;
      bump('smart:open');
      const d = daysUntil(t.dueDate);
      if (d !== null && d <= 0) {
        bump('smart:myday');
        dueTodayOpen += 1;
        estTodayMins += t.estimatedTime || 0;
        if (d < 0) overdue.push(t);
      }
      if (d !== null && d >= 0) bump('smart:upcoming');
      if (statusOf(t) === 'in-progress') bump('smart:in-progress');
      if (t.assignedTo?.name) bump('smart:waiting');
      bump(`group:${groupKeyOf(t)}`);
      (t.tags || []).forEach(tag => {
        const clean = tag.trim();
        if (clean) tagMap.set(clean, (tagMap.get(clean) || 0) + 1);
      });
    });

    const totalToday = doneToday + dueTodayOpen;
    const pct = totalToday ? Math.round((doneToday / totalToday) * 100) : 0;
    const tags = [...tagMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    return {
      counts: c,
      todayPulse: {doneToday, dueTodayOpen, totalToday, pct, estTodayMins, streak: completionStreak(live)},
      popularTags: tags,
      overdueTasks: overdue,
    };
  }, [live, inCatTab, groupKeyOf]);

  const allGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    live.filter(isOpenTask).forEach(t => keys.add(groupKeyOf(t)));
    (myGroups || []).forEach(g => keys.add(`g:${g._id}`));
    keys.delete('none');
    const rank = (k: string) => ({project: 0, vendor: 1, mine: 2, none: 3}[groupMeta(k).kind] ?? 3);
    return [...keys].sort((a, b) => rank(a) - rank(b) || groupMeta(a).label.localeCompare(groupMeta(b).label));
  }, [live, myGroups, groupKeyOf, groupMeta]);

  const matchesQuery = useCallback(
    (t: Task) => {
      if (tagFilter && !(t.tags || []).includes(tagFilter)) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return `${t.title} ${t.notes || ''} ${t.category || ''} ${t.assignedTo?.name || ''} ${t.emailSubject || ''} ${(t.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    },
    [query, tagFilter],
  );

  const scoped = useMemo(() => live.filter(t => inCatTab(t) && inScope(t, scope) && matchesQuery(t)), [live, inCatTab, inScope, scope, matchesQuery]);

  const focusCounts = useMemo(
    () => Object.fromEntries(FOCUS_FILTERS.map(f => [f.key, scoped.filter(f.test).length])) as Record<FocusFilter, number>,
    [scoped],
  );

  const activeFocus = focus && focusCounts[focus] ? FOCUS_FILTERS.find(f => f.key === focus) : null;

  const visible = useMemo(() => {
    const list = activeFocus ? scoped.filter(activeFocus.test) : [...scoped];
    if (sort === 'smart' && scope.kind === 'smart' && scope.key === 'done') {
      return list.sort((a, b) => completedTime(b) - completedTime(a));
    }
    if (sort === 'smart' && scope.kind === 'smart' && scope.key === 'archive') {
      return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }
    return list.sort(COMPARE_TASKS[sort]);
  }, [scoped, activeFocus, scope, sort]);

  const isDoneScope = scope.kind === 'smart' && (scope.key === 'done' || scope.key === 'archive');
  const defaultGroupBy: GroupBy = isDoneScope
    ? 'none'
    : scope.kind === 'smart' && (scope.key === 'upcoming' || scope.key === 'myday')
      ? 'due'
      : scope.kind === 'group'
          ? 'status'
          : 'project';

  // Who a task is assigned to doesn't group it any more (an old "Assignee" choice falls back)
  const savedGroupBy = groupOverride[scopeId(scope)];
  const groupBy: GroupBy = savedGroupBy && savedGroupBy !== 'person' ? savedGroupBy : defaultGroupBy;
  const setGroupBy = (g: GroupBy) => {
    const next = {...groupOverride, [scopeId(scope)]: g};
    setGroupOverride(next);
    writeStorage(STORAGE.groupBy, next);
  };

  // Build lanes for List and Board views
  const lanesFor = useCallback(
    (by: GroupBy | BoardBy, list: Task[], keepEmpty: boolean): Lane[] => {
      const lanes = new Map<string, Lane>();
      const ensure = (key: string, make: () => Omit<Lane, 'tasks'>) => {
        if (!lanes.has(key)) lanes.set(key, {...make(), tasks: []});
        return lanes.get(key)!;
      };
      const catLane = (b: TaskBucket) => () => ({
        key: b,
        label: categoryOf(b)?.label || b,
        kind: 'category',
        tone: TONES[b] && categoryColor(b) === TONES[b].accent ? TONES[b] : {...TONES.none, accent: categoryColor(b)},
        Icon: Layers,
      });
      const groupLane = (k: string) => () => {
        const m = groupMeta(k);
        return {key: k, label: m.label, kind: m.kind, tone: TONES[m.kind] || TONES.none, Icon: m.Icon};
      };

      if (keepEmpty && by === 'category') TASK_BUCKETS.forEach(b => ensure(b.key, catLane(b.key)));
      if (keepEmpty && by === 'project') [...allGroupKeys, 'none'].forEach(k => ensure(k, groupLane(k)));
      if (keepEmpty && by === 'status') {
        STATUS_COLS.forEach(s =>
          ensure(s.key, () => ({
            key: s.key,
            label: s.label,
            kind: 'status',
            tone: TONES[s.key],
            Icon: s.key === 'done' ? CheckCircle2 : s.key === 'in-progress' ? Flame : Inbox,
          })),
        );
      }
      if (keepEmpty && by === 'priority') {
        (['High', 'Medium', 'Low', 'None'] as const).forEach(p =>
          ensure(p, () => ({
            key: p,
            label: p === 'None' ? 'No priority' : `${p} priority`,
            kind: 'priority',
            tone: TONES[p.toLowerCase()] || TONES.none,
            Icon: Tag,
          })),
        );
      }

      list.forEach(t => {
        if (by === 'category') ensure(bucketOf(t), catLane(bucketOf(t))).tasks.push(t);
        else if (by === 'project') ensure(groupKeyOf(t), groupLane(groupKeyOf(t))).tasks.push(t);
        else if (by === 'status') {
          const st = statusOf(t);
          ensure(st, () => ({
            key: st,
            label: STATUS_COLS.find(s => s.key === st)!.label,
            kind: 'status',
            tone: TONES[st],
            Icon: st === 'done' ? CheckCircle2 : st === 'in-progress' ? Flame : Inbox,
          })).tasks.push(t);
        } else if (by === 'person') {
          const name = t.assignedTo?.name || '';
          ensure(name || '~', () => ({
            key: name || '~',
            label: name || 'Unassigned',
            kind: 'person',
            tone: name ? TONES.person : TONES.none,
            Icon: UserRound,
          })).tasks.push(t);
        } else if (by === 'priority') {
          const p = t.priority;
          ensure(p, () => ({
            key: p,
            label: p === 'None' ? 'No priority' : `${p} priority`,
            kind: 'priority',
            tone: TONES[p.toLowerCase()] || TONES.none,
            Icon: Tag,
          })).tasks.push(t);
        } else if (by === 'due') {
          const g = dueGroupOf(t);
          ensure(g, () => ({
            key: g,
            label: DUE_GROUPS.find(x => x.key === g)!.label,
            kind: 'due',
            tone: g === 'overdue' ? TONES.high : g === 'today' ? TONES.medium : TONES.none,
            Icon: CalendarClock,
          })).tasks.push(t);
        } else {
          ensure('all', () => ({key: 'all', label: '', kind: 'none', tone: TONES.none, Icon: Inbox})).tasks.push(t);
        }
      });

      const order = (l: Lane) => {
        if (by === 'category') return TASK_BUCKETS.findIndex(b => b.key === l.key);
        if (by === 'project') return l.key === 'none' ? 99 : ({project: 0, vendor: 1, mine: 2}[l.kind] ?? 3);
        if (by === 'status') return STATUS_COLS.findIndex(s => s.key === l.key);
        if (by === 'priority') return ['High', 'Medium', 'Low', 'None'].indexOf(l.key);
        if (by === 'due') return DUE_GROUPS.findIndex(g => g.key === l.key);
        return l.key === '~' ? 99 : 0;
      };

      return [...lanes.values()].sort(
        (a, b) => order(a) - order(b) || (by === 'category' || by === 'status' || by === 'priority' || by === 'due' ? 0 : a.label.localeCompare(b.label)),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allGroupKeys, groupKeyOf, groupMeta, categories],
  );

  const effectiveSplit = split && scope.kind !== 'group';
  const mineSections = useMemo(
    () => lanesFor(groupBy, effectiveSplit ? visible.filter(t => !vendorIdOf(t)) : visible, false),
    [lanesFor, groupBy, effectiveSplit, visible],
  );
  const linkedSections = useMemo(
    () => (effectiveSplit ? lanesFor(groupBy, visible.filter(t => !!vendorIdOf(t)), false) : []),
    [lanesFor, groupBy, effectiveSplit, visible],
  );
  const categoryLanes = useMemo(() => {
    const base = lanesFor(groupBy, visible, false);
    // Keep empty custom groups visible on the main open Category view so newly created groups show immediately
    if (
      groupBy === 'project' &&
      scope.kind === 'smart' &&
      scope.key === 'open' &&
      !query.trim() &&
      !activeFocus &&
      !tagFilter &&
      myGroups?.length
    ) {
      const existing = new Set(base.map(l => l.key));
      const extras: Lane[] = myGroups
        .filter(g => !existing.has(`g:${g._id}`))
        .map(g => ({
          key: `g:${g._id}`,
          label: g.name,
          kind: 'mine',
          tone: TONES.mine,
          Icon: Tag,
          tasks: [],
        }));
      if (extras.length) {
        const rank = (l: Lane) => (l.key === 'none' ? 99 : ({project: 0, vendor: 1, mine: 2}[l.kind] ?? 3));
        return [...base, ...extras].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
      }
    }
    return base;
  }, [lanesFor, groupBy, visible, scope, query, activeFocus, tagFilter, myGroups]);

  const boardLanes = useMemo(() => {
    const list =
      boardBy === 'status' && !isDoneScope
        ? live.filter(
            t =>
              !t.isArchived &&
              inCatTab(t) &&
              matchesQuery(t) &&
              (scope.kind === 'group' ? groupKeyOf(t) === scope.key : true),
          )
        : visible;
    return lanesFor(boardBy, list, true).filter(
      l =>
        !(boardBy === 'category' && catTab !== 'all' && l.key !== catTab) &&
        !(boardBy === 'project' && scope.kind === 'group' && l.key !== scope.key),
    );
  }, [boardBy, isDoneScope, live, inCatTab, matchesQuery, scope, groupKeyOf, visible, lanesFor, catTab]);

  // Helper actions
  const execute = useCallback(
    async (key: string, fn: () => Promise<unknown>) => {
      setActionError(null);
      try {
        await run(key, fn);
      } catch (e) {
        setActionError(e instanceof Error ? e.message : 'Action failed. Please try again.');
      }
    },
    [run],
  );

  const scopeDefaults = useCallback((): Partial<Task> => {
    const bucket: TaskBucket = catTab === 'all' ? defaultBucket() : catTab;
    const base: Partial<Task> = {bucket};
    if (scope.kind === 'group') {
      return scope.key.startsWith('v:')
        ? {...base, vendorSectionId: scope.key.slice(2)}
        : {...base, taskGroupId: scope.key.slice(2)};
    }
    if (scope.kind === 'smart' && scope.key === 'myday') return {...base, dueDate: dueInDays(0)};
    if (scope.kind === 'smart' && scope.key === 'in-progress') return {...base, status: 'in-progress'};
    return base;
  }, [catTab, scope]);

  const setTaskStatus = useCallback(
    (task: Task, status: Status, e?: React.MouseEvent) => {
      void execute(task._id, async () => {
        if (statusOf(task) === status) return;
        const result = await saveTaskChanges(task, {status, isCompleted: status === 'done'});
        if (result.warning) setActionError(result.warning);
        if (status === 'done') {
          setNotice(`Completed “${task.title}”`);
          setUndoStack(s => [...s.filter(x => x.task._id !== task._id).slice(-9), {task, nextId: result.created?._id || null}]);
          setUndoVisible(true);
          if (undoTimer.current) clearTimeout(undoTimer.current);
          undoTimer.current = setTimeout(() => setUndoVisible(false), 10000);
          if (task.priority === 'High' || todayPulse.dueTodayOpen <= 1) {
            setConfetti({x: e?.clientX || window.innerWidth / 2, y: e?.clientY || 200, key: Date.now()});
          }
        } else {
          setNotice(status === 'in-progress' ? 'Marked In Progress' : 'Moved to To Do');
        }
      });
    },
    [execute, todayPulse.dueTodayOpen],
  );

  const toggleComplete = useCallback(
    (task: Task, e?: React.MouseEvent) => setTaskStatus(task, statusOf(task) === 'done' ? 'todo' : 'done', e),
    [setTaskStatus],
  );

  const lastUndo = undoStack[undoStack.length - 1];
  const undoLastDone = useCallback(() => {
    if (!lastUndo || busy.includes(lastUndo.task._id)) return;
    setUndoStack(s => s.slice(0, -1));
    setUndoVisible(false);
    void execute(lastUndo.task._id, async () => {
      await api.update(lastUndo.task._id, {isCompleted: false, status: statusOf(lastUndo.task)});
      if (lastUndo.nextId) await api.remove(lastUndo.nextId).catch(() => undefined);
      setNotice(`Restored “${lastUndo.task.title}”`);
    });
  }, [lastUndo, busy, execute]);

  const cyclePriority = useCallback(
    (task: Task) => {
      const next = PRIORITY_ORDER[(PRIORITY_ORDER.indexOf(task.priority) + 1) % PRIORITY_ORDER.length];
      void execute(task._id, async () => {
        await api.update(task._id, {priority: next});
        setNotice(`Priority set to ${next}`);
      });
    },
    [execute],
  );

  const setTaskDue = useCallback(
    (task: Task, dueDate: string | null) => {
      void execute(task._id, async () => {
        await api.update(task._id, {dueDate});
        setNotice(dueDate ? 'Due date updated' : 'Due date cleared');
      });
    },
    [execute],
  );

  const renameTask = useCallback(
    (task: Task, title: string) => {
      void execute(task._id, async () => {
        await api.update(task._id, {title});
        setNotice('Task renamed');
      });
    },
    [execute],
  );

  const runAiBreakdown = useCallback(
    async (task: Task) => {
      if (aiPlanningId) return;
      setAiPlanningId(task._id);
      setActionError(null);
      try {
        const plan = await planTask(task.title, task.notes);
        if (!plan.subtasks.length) {
          setNotice('Gemini had no extra steps to add');
          return;
        }
        const existing = task.subtasks || [];
        const merged = [...existing, ...plan.subtasks.map(title => ({title, isCompleted: false}))];
        await api.update(task._id, {
          subtasks: merged,
          ...(!task.notes && plan.summary ? {notes: plan.summary} : {}),
        });
        setExpanded(e => (e.includes(task._id) ? e : [...e, task._id]));
        setNotice(`Added ${plan.subtasks.length} AI checklist steps`);
      } catch (e) {
        setActionError(e instanceof Error ? e.message : 'AI breakdown failed.');
      } finally {
        setAiPlanningId(null);
      }
    },
    [aiPlanningId],
  );

  const dropOnLane = useCallback(
    (lane: Lane, taskId: string, by: GroupBy | BoardBy) => {
      const task = tasks.find(t => t._id === taskId);
      if (!task) return;
      if (by === 'status') return setTaskStatus(task, lane.key as Status);
      if (by === 'priority') {
        if (task.priority === lane.key) return;
        return void execute(task._id, async () => {
          await api.update(task._id, {priority: lane.key});
          setNotice(`Priority: ${lane.label}`);
        });
      }
      if (by === 'category') {
        if (bucketOf(task) === lane.key) return;
        return void execute(task._id, async () => {
          await api.update(task._id, {bucket: lane.key});
          setNotice(`Moved to ${lane.label}`);
        });
      }
      if (by === 'project') {
        if (groupKeyOf(task) === lane.key) return;
        const patch =
          lane.key === 'none'
            ? {vendorSectionId: null, taskGroupId: null}
            : lane.key.startsWith('v:')
              ? {vendorSectionId: lane.key.slice(2), taskGroupId: null}
              : {vendorSectionId: null, taskGroupId: lane.key.slice(2)};
        void execute(task._id, async () => {
          await api.update(task._id, patch);
          setNotice(`Moved to ${lane.label}`);
        });
      }
    },
    [tasks, setTaskStatus, execute, groupKeyOf],
  );

  const quickAddInLane = useCallback(
    async (lane: Lane, rawTitle: string, by: GroupBy | BoardBy) => {
      const parsed = parseQuickAdd(rawTitle);
      const patch: Record<string, unknown> = {
        ...scopeDefaults(),
        title: parsed.title || rawTitle,
        priority: parsed.priority,
        status: 'todo',
        isCompleted: false,
        ...(parsed.dueDate ? {dueDate: parsed.dueDate} : {}),
        ...(parsed.tags.length ? {tags: parsed.tags} : {}),
        ...(parsed.estimatedTime ? {estimatedTime: parsed.estimatedTime} : {}),
      };
      if (by === 'status') {
        patch.status = lane.key;
        patch.isCompleted = lane.key === 'done';
      } else if (by === 'priority') {
        patch.priority = lane.key;
      } else if (by === 'category') {
        patch.bucket = lane.key;
      } else if (by === 'project') {
        if (lane.key.startsWith('v:')) patch.vendorSectionId = lane.key.slice(2);
        else if (lane.key.startsWith('g:')) patch.taskGroupId = lane.key.slice(2);
      } else if (by === 'due') {
        if (lane.key === 'today' || lane.key === 'overdue') patch.dueDate = dueInDays(0);
        else if (lane.key === 'tomorrow') patch.dueDate = dueInDays(1);
        else if (lane.key === 'week') patch.dueDate = dueInDays(4);
      }
      await execute('lane-add', async () => {
        await api.create(patch);
        setNotice(`Added to ${lane.label}`);
      });
    },
    [scopeDefaults, execute],
  );

  const moveToQuadrant = useCallback(
    (taskId: string, q: MatrixQuadrant) => {
      const task = tasks.find(t => t._id === taskId);
      if (!task) return;
      const patch: Record<string, unknown> =
        q === 'do'
          ? {priority: 'High', dueDate: dueInDays(0)}
          : q === 'schedule'
            ? {priority: 'Medium', dueDate: dueInDays(5)}
            : q === 'delegate'
              ? {priority: 'Low', dueDate: dueInDays(1)}
              : {priority: 'None', dueDate: null};
      void execute(task._id, async () => {
        await api.update(task._id, patch);
        setNotice('Task reprioritized');
      });
    },
    [tasks, execute],
  );

  const createInQuadrant = useCallback(
    async (q: MatrixQuadrant, rawTitle: string) => {
      const patch: Record<string, unknown> =
        q === 'do'
          ? {priority: 'High', dueDate: dueInDays(0)}
          : q === 'schedule'
            ? {priority: 'Medium', dueDate: dueInDays(5)}
            : q === 'delegate'
              ? {priority: 'Low', dueDate: dueInDays(1)}
              : {priority: 'None', dueDate: null};
      await execute('matrix-add', async () => {
        await api.create({...scopeDefaults(), title: rawTitle, status: 'todo', isCompleted: false, ...patch});
        setNotice('Task created');
      });
    },
    [scopeDefaults, execute],
  );

  // Morning triage: batch reschedule all overdue tasks
  const rescheduleAllOverdue = useCallback(
    (daysOffset: number) => {
      if (!overdueTasks.length) return;
      const targetIso = dueInDays(daysOffset);
      void execute('triage-overdue', async () => {
        await Promise.all(overdueTasks.map(t => api.update(t._id, {dueDate: targetIso})));
        setNotice(`Rescheduled ${overdueTasks.length} overdue task${overdueTasks.length === 1 ? '' : 's'} to ${daysOffset === 0 ? 'Today' : 'Tomorrow'}`);
      });
    },
    [overdueTasks, execute],
  );

  // Bulk operations
  const toggleBulkSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  const runBulkPatch = (patch: Record<string, unknown>, label: string) => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    void execute('bulk-op', async () => {
      await Promise.all(ids.map(id => api.update(id, patch)));
      setNotice(`${label} (${ids.length} tasks)`);
      clearSelection();
    });
  };

  const runBulkDelete = () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    if (!window.confirm(`Permanently delete ${ids.length} selected task${ids.length === 1 ? '' : 's'}?`)) return;
    void execute('bulk-delete', async () => {
      await Promise.all(ids.map(id => api.remove(id)));
      setNotice(`Deleted ${ids.length} tasks`);
      clearSelection();
    });
  };

  // Custom group management in sidebar
  const saveGroupForm = async () => {
    if (!groupForm || groupFormCancelled.current) return;
    const name = groupForm.name.trim();
    if (!name) {
      setGroupForm(null);
      return;
    }
    await execute('group-form', async () => {
      if (groupForm.id) await taskGroupsApi.rename(groupForm.id, name);
      else await taskGroupsApi.create(name);
      setGroupForm(null);
      setNotice(groupForm.id ? 'Group renamed' : `Group “${name}” created`);
    });
  };

  const deleteCustomGroup = (id: string, name: string) => {
    if (!window.confirm(`Delete group “${name}”? Tasks inside will be kept.`)) return;
    void execute(`del-group-${id}`, async () => {
      await taskGroupsApi.remove(id);
      if (scope.kind === 'group' && scope.key === `g:${id}`) setScope({kind: 'smart', key: 'open'});
      setNotice('Group deleted');
    });
  };

  // Export & Import CSV
  const exportCsv = () => {
    const csv = tasksToCsv(live);
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${live.length} tasks to CSV`);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseTasksCsv(text).filter(row => row.title.trim());
    if (!parsed.length) {
      setActionError('No valid tasks found in that CSV file.');
      return;
    }
    await execute('csv-import', async () => {
      for (const row of parsed) {
        await api.create({
          ...row,
          bucket: catTab === 'all' ? defaultBucket() : catTab,
          isCompleted: row.status === 'done',
        });
      }
      setNotice(`Imported ${parsed.length} task${parsed.length === 1 ? '' : 's'}`);
    });
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (/input|textarea|select/i.test(target.tagName) || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(v => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && undoVisible) {
        e.preventDefault();
        undoLastDone();
        return;
      }
      if (paletteOpen || shortcutsOpen || templatesOpen || capture || assigning || creating || menu) return;

      if (e.key === 'Escape') {
        if (typing) target?.blur();
        else if (openedTaskId) setOpenedTaskId(null);
        else if (selectedIds.size > 0 || selectMode) clearSelection();
        return;
      }
      if (typing) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(v => !v);
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        quickRef.current?.focus();
      } else if (e.key === '1') setViewMode('category');
      else if (e.key === '2') setViewMode('list');
      else if (e.key === '3') setViewMode('board');
      else if (e.key === '4') setViewMode('calendar');
      else if (e.key === '5') setViewMode('matrix');
      else if (e.key === '6') setViewMode('insights');
      else if ((viewMode === 'list' || viewMode === 'category') && visible.length > 0) {
        if (e.key.toLowerCase() === 'j') {
          e.preventDefault();
          setHighlightIndex(i => Math.min(visible.length - 1, i + 1));
        } else if (e.key.toLowerCase() === 'k') {
          e.preventDefault();
          setHighlightIndex(i => Math.max(0, i - 1));
        } else if (highlightIndex >= 0 && visible[highlightIndex]) {
          const cur = visible[highlightIndex];
          if (e.key === 'Enter') {
            e.preventDefault();
            setOpenedTaskId(cur._id);
          } else if (e.key.toLowerCase() === 'e') {
            e.preventDefault();
            toggleComplete(cur);
          } else if (e.key.toLowerCase() === 'f') {
            e.preventDefault();
            setFocusTimerTaskId(cur._id);
          } else if (e.key.toLowerCase() === 'x') {
            e.preventDefault();
            toggleBulkSelect(cur._id);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    undoVisible,
    undoLastDone,
    paletteOpen,
    shortcutsOpen,
    templatesOpen,
    capture,
    assigning,
    creating,
    menu,
    openedTaskId,
    selectedIds.size,
    selectMode,
    viewMode,
    visible,
    highlightIndex,
    toggleComplete,
    toggleBulkSelect,
  ]);

  const toggleCollapsed = (k: string) =>
    setCollapsed(c => {
      const next = c.includes(k) ? c.filter(x => x !== k) : [...c, k];
      writeStorage(STORAGE.collapsed, next);
      return next;
    });
  const setManyCollapsed = (keys: string[], collapse: boolean) =>
    setCollapsed(c => {
      const next = collapse ? [...new Set([...c, ...keys])] : c.filter(x => !keys.includes(x));
      writeStorage(STORAGE.collapsed, next);
      return next;
    });
  const toggleExpanded = (id: string) =>
    setExpanded(e => {
      const next = (e.includes(id) ? e.filter(x => x !== id) : [...e, id]).slice(-250);
      writeStorage(STORAGE.expanded, next);
      return next;
    });
  const setManyExpanded = (ids: string[], open: boolean) =>
    setExpanded(e => {
      const next = (open ? [...e.filter(x => !ids.includes(x)), ...ids] : e.filter(x => !ids.includes(x))).slice(-250);
      writeStorage(STORAGE.expanded, next);
      return next;
    });

  const openedTask = openedTaskId ? tasks.find(t => t._id === openedTaskId) : undefined;
  const focusTimerTask = focusTimerTaskId ? tasks.find(t => t._id === focusTimerTaskId) : undefined;
  const highlightedTaskId = highlightIndex >= 0 && visible[highlightIndex] ? visible[highlightIndex]._id : openedTaskId;

  const viewTitle =
    scope.kind === 'smart'
      ? SMART_VIEWS.find(s => s.key === scope.key)!.label
      : groupMeta(scope.key).label;

  const totalEstVisible = useMemo(
    () => visible.filter(isOpenTask).reduce((sum, t) => sum + (t.estimatedTime || 0), 0),
    [visible],
  );

  const canDropOnSections = groupBy === 'category' || groupBy === 'project' || groupBy === 'priority' || groupBy === 'status';
  const sectionKey = (side: string, key: string) => `${scopeId(scope)}|${groupBy}|${side}|${key}`;
  const allSectionKeys = effectiveSplit
    ? [...mineSections.map(s => sectionKey('mine', s.key)), ...linkedSections.map(s => sectionKey('linked', s.key))]
    : mineSections.map(s => sectionKey('all', s.key));

  const emptyText = query.trim()
    ? 'No tasks match your search. Try another term or clear filters.'
    : tagFilter
      ? `No tasks tagged #${tagFilter} in this view.`
      : scope.kind === 'smart'
        ? {
            myday: 'Nothing overdue or due today! Enjoy your clean slate or add a priority above.',
            open: 'No open tasks in this category. Add one above to get rolling.',
            upcoming: 'Nothing scheduled ahead yet. Use Calendar or Quick Add to plan your week.',
            'in-progress': 'No tasks marked In Progress right now. Hover any task and click the flame icon to start it.',
            waiting: 'Tasks you assign to teammates show up here for easy follow-up.',
            done: 'Completed tasks appear here newest first.',
            archive: 'Archived tasks are tucked safely here.',
          }[scope.key]
        : 'No open tasks in this group yet.';

  // SVG ring calculations for Today's Pulse
  const ringR = 17;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - todayPulse.pct / 100);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 pb-3 pt-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25">
            <Check className="h-4.5 w-4.5" strokeWidth={3} />
          </span>
          <div>
            <h1 className="text-[16px] font-extrabold tracking-tight text-slate-900 dark:text-white">Tasks</h1>
            <p className="text-[10.5px] font-medium text-slate-400">
              {new Date().toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Link
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            href="/notes"
            title="Switch to Notes">
            <FileText className="h-4 w-4" />
          </Link>
          <Link
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            href="/"
            title="Home">
            <Home className="h-4 w-4" />
          </Link>
          <button
            aria-label="Collapse sidebar"
            className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 md:inline-flex"
            onClick={toggleSidebar}
            title="Collapse sidebar"
            type="button">
            <PanelLeftClose className="h-4 w-4" />
          </button>
          <button
            aria-label="Close menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 md:hidden"
            onClick={() => setMobileDrawer(false)}
            type="button">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Command Palette Trigger */}
      <div className="px-3 pb-3">
        <button
          className="flex w-full items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[12.5px] font-medium text-slate-400 shadow-sm transition hover:border-indigo-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50 dark:hover:text-slate-200"
          onClick={() => setPaletteOpen(true)}
          type="button">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <span className="flex-1 text-left">Quick jump…</span>
          <kbd className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] font-bold text-slate-400 dark:border-slate-700 dark:bg-slate-800">
            <Command className="h-2.5 w-2.5" />K
          </kbd>
        </button>
      </div>

      {/* Today's Pulse Mini Card */}
      <div className="mx-3 mb-3 rounded-2xl border border-indigo-200/60 bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/70 p-3 shadow-sm dark:border-indigo-500/20 dark:from-indigo-500/15 dark:via-slate-900 dark:to-violet-500/10">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
            <svg className="-rotate-90" height="44" width="44">
              <circle cx="22" cy="22" fill="none" r={ringR} stroke={dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'} strokeWidth="4" />
              <circle
                cx="22"
                cy="22"
                fill="none"
                r={ringR}
                stroke="#6366f1"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                strokeLinecap="round"
                strokeWidth="4"
                style={{transition: 'stroke-dashoffset 0.4s ease'}}
              />
            </svg>
            <span className="absolute text-[10px] font-extrabold tabular-nums text-indigo-700 dark:text-indigo-300">{todayPulse.pct}%</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">Today&apos;s Pulse</span>
              {todayPulse.streak > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                  <Flame className="h-2.5 w-2.5" /> {todayPulse.streak}d
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {todayPulse.doneToday} done · {todayPulse.dueTodayOpen} left
            </p>
            {todayPulse.estTodayMins > 0 && (
              <p className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                <Clock className="h-2.5 w-2.5" /> {formatMinutes(todayPulse.estTodayMins)} today
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {/* Smart Views */}
        <div className="space-y-0.5">
          {SMART_VIEWS.map(item => {
            const active = scope.kind === 'smart' && scope.key === item.key;
            const c = counts[`smart:${item.key}`];
            return (
              <button
                className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition ${
                  active
                    ? 'bg-white font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-white dark:ring-slate-700'
                    : 'font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
                key={item.key}
                onClick={() => setScope({kind: 'smart', key: item.key})}
                type="button">
                <item.Icon className={`h-4 w-4 shrink-0 ${item.accent}`} />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {!!c && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                      item.key === 'myday' && overdueTasks.length > 0
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                        : active
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'text-slate-400'
                    }`}>
                    {c}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Projects, Vendors & Custom Groups */}
        <div>
          <div className="mb-1 flex items-center px-2.5">
            <button
              className="flex flex-1 items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              onClick={() => setGroupsOpen(v => !v)}
              type="button">
              Projects & Groups
              <ChevronDown className={`h-3 w-3 transition-transform ${groupsOpen ? '' : '-rotate-90'}`} />
            </button>
            <button
              aria-label="New custom group"
              className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              onClick={() => {
                setGroupsOpen(true);
                groupFormCancelled.current = false;
                setGroupForm({id: '', name: ''});
              }}
              title="Create custom group"
              type="button">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {groupsOpen && (
            <div className="space-y-0.5">
              {groupForm && !groupForm.id && (
                <form
                  className="flex items-center gap-1.5 rounded-xl border border-indigo-400 bg-white px-2.5 py-1.5 dark:bg-slate-900"
                  onSubmit={e => {
                    e.preventDefault();
                    void saveGroupForm();
                  }}>
                  <Tag className="h-3.5 w-3.5 text-indigo-500" />
                  <input
                    autoFocus
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
                    onBlur={() => void saveGroupForm()}
                    onChange={e => setGroupForm({...groupForm, name: e.target.value})}
                    onKeyDown={e => {
                      if (e.key === 'Escape') {
                        groupFormCancelled.current = true;
                        setGroupForm(null);
                      }
                    }}
                    placeholder="Group name…"
                    value={groupForm.name}
                  />
                </form>
              )}

              {allGroupKeys.map(k => {
                const m = groupMeta(k);
                const active = scope.kind === 'group' && scope.key === k;
                const isCustom = k.startsWith('g:');
                const customId = isCustom ? k.slice(2) : '';
                const isRenaming = isCustom && groupForm?.id === customId;

                if (isRenaming && groupForm) {
                  return (
                    <form
                      className="flex items-center gap-1.5 rounded-xl border border-indigo-400 bg-white px-2.5 py-1.5 dark:bg-slate-900"
                      key={k}
                      onSubmit={e => {
                        e.preventDefault();
                        void saveGroupForm();
                      }}>
                      <Tag className="h-3.5 w-3.5 text-amber-500" />
                      <input
                        autoFocus
                        className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] font-medium text-slate-800 outline-none focus:ring-0 dark:text-white"
                        onBlur={() => void saveGroupForm()}
                        onChange={e => setGroupForm({...groupForm, name: e.target.value})}
                        onKeyDown={e => {
                          if (e.key === 'Escape') {
                            groupFormCancelled.current = true;
                            setGroupForm(null);
                          }
                        }}
                        value={groupForm.name}
                      />
                    </form>
                  );
                }

                return (
                  <div
                    className={`group flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[12.5px] transition ${
                      active
                        ? 'bg-white font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-white dark:ring-slate-700'
                        : 'font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                    }`}
                    key={k}>
                    <button
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => setScope({kind: 'group', key: k})}
                      type="button">
                      <m.Icon className="h-3.5 w-3.5 shrink-0" style={{color: (TONES[m.kind] || TONES.none).accent}} />
                      <span className="min-w-0 flex-1 truncate">{m.label}</span>
                    </button>
                    {isCustom && (
                      <div className="hidden items-center gap-0.5 group-hover:flex">
                        <button
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          onClick={() => {
                            groupFormCancelled.current = false;
                            setGroupForm({id: customId, name: m.label});
                          }}
                          title="Rename group"
                          type="button">
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                          onClick={() => deleteCustomGroup(customId, m.label)}
                          title="Delete group"
                          type="button">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    {!!counts[`group:${k}`] && (
                      <span className="text-[10.5px] font-bold tabular-nums text-slate-400 group-hover:hidden">
                        {counts[`group:${k}`]}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Popular Tags */}
        {popularTags.length > 0 && (
          <div>
            <p className="mb-1.5 px-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Tags</p>
            <div className="flex flex-wrap gap-1 px-2">
              {popularTags.map(([tag, cnt]) => {
                const on = tagFilter === tag;
                return (
                  <button
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                      on
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:ring-indigo-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                    key={tag}
                    onClick={() => setTagFilter(on ? null : tag)}
                    type="button">
                    <Hash className="h-2.5 w-2.5 opacity-60" />
                    {tag}
                    <span className="opacity-60">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom utility strip */}
      <div className="flex items-center justify-between border-t border-slate-200/80 px-3 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-1">
          <button
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            onClick={toggleTheme}
            title={dark ? 'Light theme' : 'Dark theme'}
            type="button">
            {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            onClick={() => setTemplatesOpen(true)}
            title="Task templates"
            type="button">
            <Wand2 className="h-4 w-4" />
          </button>
          <button
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            onClick={exportCsv}
            title="Export CSV"
            type="button">
            <Download className="h-4 w-4" />
          </button>
          <button
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            onClick={() => importRef.current?.click()}
            title="Import CSV"
            type="button">
            <Upload className="h-4 w-4" />
          </button>
          <input accept=".csv,text/csv" className="hidden" onChange={handleImportCsv} ref={importRef} type="file" />
        </div>
        <button
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-400 transition hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard shortcuts (?)"
          type="button">
          <Keyboard className="h-3.5 w-3.5" /> ?
        </button>
      </div>
    </div>
  );

  const selectClass =
    'rounded-xl border border-slate-200 bg-white py-1.5 pl-2.5 pr-7 text-[12px] font-semibold text-slate-600 outline-none transition hover:border-slate-300 focus:border-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300';

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="relative flex h-[100dvh] w-full overflow-hidden bg-[#f8fafc] text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
        {/* Desktop Sidebar */}
        {sidebarOpen && (
          <aside className="hidden w-[264px] shrink-0 border-r border-slate-200/80 bg-[#f1f5f9]/75 backdrop-blur-xl dark:border-slate-800/90 dark:bg-slate-900/70 md:block">
            {sidebarContent}
          </aside>
        )}

        {/* Mobile Drawer Sidebar */}
        {mobileDrawer && (
          <div className="fixed inset-0 z-[200] flex md:hidden">
            <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setMobileDrawer(false)} />
            <aside className="relative z-10 w-[280px] max-w-[85vw] bg-[#f8fafc] shadow-2xl dark:bg-slate-900">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Top Bar */}
          <header className="flex flex-wrap items-center gap-2.5 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-950/90 sm:px-6">
            <button
              aria-label="Open navigation"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden"
              onClick={() => setMobileDrawer(true)}
              type="button">
              <Menu className="h-5 w-5" />
            </button>
            {!sidebarOpen && (
              <button
                aria-label="Expand sidebar"
                className="hidden rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white md:inline-flex"
                onClick={toggleSidebar}
                title="Expand sidebar"
                type="button">
                <PanelLeftOpen className="h-4.5 w-4.5" />
              </button>
            )}

            <div className="mr-auto min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="truncate text-[19px] font-extrabold tracking-tight text-slate-900 dark:text-white">{viewTitle}</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-bold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {loading && !tasks.length ? '…' : visible.length}
                </span>
                {totalEstVisible > 0 && (
                  <span className="hidden items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 sm:inline-flex">
                    <Clock className="h-3 w-3" /> {formatMinutes(totalEstVisible)}
                  </span>
                )}
              </div>
            </div>

            {/* 5-View Mode Switcher */}
            <div className="flex items-center rounded-xl border border-slate-200/90 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {VIEW_TABS.map(v => {
                const active = viewMode === v.key;
                return (
                  <button
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                    key={v.key}
                    onClick={() => setViewMode(v.key)}
                    title={`${v.label} (${v.shortcut})`}
                    type="button">
                    <v.Icon className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">{v.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Search */}
            <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-2.5 py-1.5 transition focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-900 dark:focus-within:border-indigo-500 sm:flex">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                className="w-32 border-0 bg-transparent p-0 text-[12.5px] text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-slate-100 lg:w-44"
                onChange={e => setQuery(e.target.value)}
                placeholder="Search  /"
                ref={searchRef}
                value={query}
              />
              {query && (
                <button onClick={() => setQuery('')} type="button">
                  <X className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600" />
                </button>
              )}
            </div>

            {/* Primary Actions */}
            <div className="flex items-center gap-1.5">
              <button
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600 transition hover:bg-violet-100 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
                onClick={() => setCapture({})}
                title="AI Capture: paste email, notes, or screenshot"
                type="button">
                <Sparkles className="h-4 w-4" />
              </button>
              <button
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600 transition hover:bg-teal-100 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-500/25"
                onClick={() => setAssigning(true)}
                title="Assign work & draft email"
                type="button">
                <Send className="h-4 w-4" />
              </button>
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-[12.5px] font-bold text-white shadow-sm shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.98]"
                onClick={() => setCreating(true)}
                title="New task with rich page"
                type="button">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New task</span>
              </button>
            </div>
          </header>

          {/* Category Tabs + View Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-white/70 px-4 py-2 dark:border-slate-800/80 dark:bg-slate-950/60 sm:px-6">
            {/* Category Bucket Pills */}
            <div aria-label="Task categories" className="flex items-center gap-1 overflow-x-auto" role="tablist">
              {[...TASK_BUCKETS.map(b => ({key: b.key as CategoryTab, label: b.short})), {key: 'all' as CategoryTab, label: 'All'}].map(t => {
                const active = catTab === t.key;
                const accent = t.key === 'all' ? '#64748b' : categoryColor(t.key);
                return (
                  <button
                    aria-selected={active}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                    key={t.key}
                    onClick={() => setCatTab(t.key)}
                    role="tab"
                    type="button">
                    {t.key !== 'all' && <span className="h-2 w-2 rounded-full" style={{background: accent}} />}
                    {t.label}
                    {!!counts[`bucket:${t.key}`] && (
                      <span className={`text-[11px] tabular-nums ${active ? 'opacity-75' : 'text-slate-400'}`}>
                        {counts[`bucket:${t.key}`]}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* View-specific toolbar controls */}
            {(viewMode === 'category' || viewMode === 'list' || viewMode === 'board') && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="relative flex items-center">
                  <SlidersHorizontal className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <select aria-label="Sort tasks" className={`${selectClass} pl-8`} onChange={e => setSort(e.target.value as SortKey)} value={sort}>
                    {SORT_OPTIONS.map(o => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>

                {viewMode === 'list' || viewMode === 'category' ? (
                  <>
                    <select aria-label="Group tasks by" className={selectClass} onChange={e => setGroupBy(e.target.value as GroupBy)} value={groupBy}>
                      {GROUP_BY_OPTIONS.map(g => (
                        <option key={g.key} value={g.key}>
                          {g.key === 'none' ? g.label : `Group: ${g.label}`}
                        </option>
                      ))}
                    </select>
                    {viewMode === 'list' && scope.kind !== 'group' && (
                      <button
                        aria-pressed={split}
                        className={`hidden items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition xl:inline-flex ${
                          split
                            ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                        onClick={toggleSplit}
                        title="Split My Tasks vs Vendors/Projects"
                        type="button">
                        <Columns2 className="h-3.5 w-3.5" /> Split
                      </button>
                    )}
                    <button
                      aria-pressed={compact}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                        compact
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                      onClick={toggleCompact}
                      title="Toggle compact row density"
                      type="button">
                      <Rows3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      aria-pressed={selectMode}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                        selectMode || selectedIds.size > 0
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                      onClick={() => {
                        if (selectMode) clearSelection();
                        else setSelectMode(true);
                      }}
                      title="Multi-select tasks for bulk actions"
                      type="button">
                      <SquareCheck className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Select</span>
                    </button>
                  </>
                ) : (
                  <select aria-label="Board columns" className={selectClass} onChange={e => setBoardBy(e.target.value as BoardBy)} value={boardBy}>
                    {BOARD_BY_OPTIONS.map(b => (
                      <option key={b.key} value={b.key}>
                        Columns: {b.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Content Scroll Area */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-24 pt-4 sm:px-6">
            {/* Overdue Morning Triage Banner */}
            {!isDoneScope && viewMode !== 'insights' && overdueTasks.length > 0 && (
              <div className="mb-3.5 flex flex-wrap items-center gap-2 rounded-2xl border border-rose-200/80 bg-gradient-to-r from-rose-50/90 via-amber-50/60 to-white px-4 py-2.5 text-[12.5px] shadow-sm dark:border-rose-500/25 dark:from-rose-500/15 dark:via-amber-500/10 dark:to-slate-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                <span className="font-semibold text-rose-900 dark:text-rose-200">
                  {overdueTasks.length} overdue task{overdueTasks.length === 1 ? '' : 's'}
                </span>
                <span className="hidden text-rose-700/70 dark:text-rose-300/70 sm:inline">Need a quick fresh start?</span>
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  <button
                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11.5px] font-bold text-white shadow-sm transition hover:bg-rose-700"
                    disabled={busy.includes('triage-overdue')}
                    onClick={() => rescheduleAllOverdue(0)}
                    type="button">
                    Move all → Today
                  </button>
                  <button
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-rose-700 transition hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                    disabled={busy.includes('triage-overdue')}
                    onClick={() => rescheduleAllOverdue(1)}
                    type="button">
                    → Tomorrow
                  </button>
                  <button
                    className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-rose-600 hover:bg-rose-100/70 dark:text-rose-300 dark:hover:bg-rose-500/20"
                    onClick={() => setFocus(f => (f === 'overdue' ? null : 'overdue'))}
                    type="button">
                    {focus === 'overdue' ? 'Show all' : 'Filter'}
                  </button>
                </div>
              </div>
            )}

            {/* Quick-Add NLP Composer (on active views) */}
            {!isDoneScope && viewMode !== 'insights' && (
              <div className="mb-3.5">
                <QuickAddBar
                  busy={busy.includes('quick-add')}
                  defaultBucket={catTab === 'all' ? defaultBucket() : catTab}
                  inputRef={quickRef}
                  onCreate={async payload => {
                    await execute('quick-add', async () => {
                      const defaults = scopeDefaults();
                      await api.create({
                        ...defaults,
                        title: payload.title,
                        priority: payload.priority,
                        status: defaults.status || 'todo',
                        isCompleted: false,
                        bucket: payload.bucket,
                        ...(payload.dueDate ? {dueDate: payload.dueDate} : defaults.dueDate ? {dueDate: defaults.dueDate} : {}),
                        ...(payload.tags.length ? {tags: payload.tags} : {}),
                        ...(payload.category ? {category: payload.category} : {}),
                        ...(payload.estimatedTime ? {estimatedTime: payload.estimatedTime} : {}),
                      });
                      setNotice(`Added “${payload.title}”`);
                    });
                  }}
                  onOpenAiCapture={() => setCapture({})}
                  onPasteCapture={seed => setCapture(seed)}
                  placeholder={`Quick add to ${viewTitle}… (type !high, tomorrow, ~30m, #tag — or paste an email)`}
                />
              </div>
            )}

            {/* Focus Filter Chips + Active Tag Filter */}
            {!isDoneScope && viewMode !== 'insights' && (FOCUS_FILTERS.some(f => focusCounts[f.key]) || tagFilter) && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                {tagFilter && (
                  <button
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11.5px] font-bold text-white shadow-sm"
                    onClick={() => setTagFilter(null)}
                    type="button">
                    <Hash className="h-3 w-3" /> {tagFilter} <X className="h-3 w-3" />
                  </button>
                )}
                {FOCUS_FILTERS.filter(f => focusCounts[f.key] > 0).map(f => {
                  const on = activeFocus?.key === f.key;
                  return (
                    <button
                      aria-pressed={on}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition ${
                        on
                          ? f.activeClass
                          : 'border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                      key={f.key}
                      onClick={() => setFocus(on ? null : f.key)}
                      type="button">
                      {f.label}
                      <span className="tabular-nums opacity-70">{focusCounts[f.key]}</span>
                    </button>
                  );
                })}
                {(activeFocus || tagFilter) && (
                  <button
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    onClick={() => {
                      setFocus(null);
                      setTagFilter(null);
                    }}
                    type="button">
                    <X className="h-3 w-3" /> Reset filters
                  </button>
                )}
              </div>
            )}

            {/* Error Alert */}
            {(loadError || actionError) && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="flex-1">{loadError || actionError}</span>
                {loadError && (
                  <button className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11.5px] font-semibold text-white" onClick={() => void refresh()} type="button">
                    Retry
                  </button>
                )}
                {actionError && (
                  <button onClick={() => setActionError(null)} type="button">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {/* Main View Body */}
            {loading && !tasks.length ? (
              <div className="space-y-2.5">
                {Array.from({length: 7}).map((_, i) => (
                  <div className="h-14 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" key={i} />
                ))}
              </div>
            ) : viewMode === 'category' ? (
              <TaskCategoryView
                activeTaskId={highlightedTaskId}
                aiPlanningId={aiPlanningId}
                busyIds={busy}
                canDropTasks={canDropOnSections}
                catTab={catTab}
                collapsed={collapsed}
                compact={compact}
                dark={dark}
                drafts={drafts}
                emptyText={emptyText}
                expanded={expanded}
                focusedTaskId={focusTimerTaskId}
                groupBy={groupBy}
                groupKeyOf={groupKeyOf}
                groupMeta={groupMeta}
                lanes={categoryLanes}
                olderDone={olderDone}
                onAiBreakdown={t => void runAiBreakdown(t)}
                onCreateGroup={async name => {
                  await execute('create-group-card', async () => {
                    await taskGroupsApi.create(name);
                    setNotice(`Group “${name}” created`);
                  });
                }}
                onCyclePriority={cyclePriority}
                onDeleteGroup={deleteCustomGroup}
                onDropTaskOnLane={(lane, taskId) => dropOnLane(lane, taskId, groupBy)}
                onLoadOlderDone={() => void execute('older-done', loadOlderDone)}
                onOpenMenu={(task, x, y) => setMenu({task, x, y})}
                onQuickAddInLane={(lane, title) => quickAddInLane(lane, title, groupBy)}
                onRenameGroup={async (id, name) => {
                  await execute('rename-group-card', async () => {
                    await taskGroupsApi.rename(id, name);
                    setNotice('Group renamed');
                  });
                }}
                onRenameTask={renameTask}
                onSelectTask={t => setOpenedTaskId(t._id)}
                onSetDue={setTaskDue}
                onSetManyCollapsed={setManyCollapsed}
                onSetManyExpanded={setManyExpanded}
                onSetStatus={setTaskStatus}
                onStartFocus={t => setFocusTimerTaskId(t._id)}
                onTagClick={tag => setTagFilter(cur => (cur === tag ? null : tag))}
                onToggleBulkSelect={toggleBulkSelect}
                onToggleCollapse={toggleCollapsed}
                onToggleComplete={toggleComplete}
                onToggleExpanded={toggleExpanded}
                scope={scope}
                selectedIds={selectedIds}
                selectMode={selectMode}
                visibleTasks={visible}
              />
            ) : viewMode === 'list' ? (
              <TaskListView
                activeTaskId={highlightedTaskId}
                aiPlanningId={aiPlanningId}
                allSectionKeys={allSectionKeys}
                busyIds={busy}
                canDropOnSections={canDropOnSections}
                catTab={catTab}
                collapsed={collapsed}
                compact={compact}
                dark={dark}
                drafts={drafts}
                emptyText={emptyText}
                expanded={expanded}
                focusedTaskId={focusTimerTaskId}
                groupBy={groupBy}
                groupKeyOf={groupKeyOf}
                groupMeta={groupMeta}
                linkedSections={linkedSections}
                mineSections={mineSections}
                olderDone={olderDone}
                onAiBreakdown={t => void runAiBreakdown(t)}
                onCyclePriority={cyclePriority}
                onDropOnSection={(lane, taskId) => dropOnLane(lane, taskId, groupBy)}
                onLoadOlderDone={() => void execute('older-done', loadOlderDone)}
                onOpenMenu={(task, x, y) => setMenu({task, x, y})}
                onQuickAddInLane={(lane, title) => quickAddInLane(lane, title, groupBy)}
                onRenameTask={renameTask}
                onSelectTask={t => setOpenedTaskId(t._id)}
                onSetDue={setTaskDue}
                onSetManyCollapsed={setManyCollapsed}
                onSetManyExpanded={setManyExpanded}
                onSetStatus={setTaskStatus}
                onStartFocus={t => setFocusTimerTaskId(t._id)}
                onTagClick={tag => setTagFilter(cur => (cur === tag ? null : tag))}
                onToggleBulkSelect={toggleBulkSelect}
                onToggleCollapse={toggleCollapsed}
                onToggleComplete={toggleComplete}
                onToggleExpanded={toggleExpanded}
                scope={scope}
                sectionKey={sectionKey}
                selectedIds={selectedIds}
                selectMode={selectMode}
                split={effectiveSplit}
                visibleTasks={visible}
              />
            ) : viewMode === 'board' ? (
              <TaskBoardView
                boardBy={boardBy}
                busyIds={busy}
                collapsed={collapsed}
                dark={dark}
                focusedTaskId={focusTimerTaskId}
                groupKeyOf={groupKeyOf}
                groupMeta={groupMeta}
                lanes={boardLanes}
                onDropOnLane={(lane, id) => dropOnLane(lane, id, boardBy)}
                onOpenMenu={(task, x, y) => setMenu({task, x, y})}
                onQuickAddInLane={(lane, title) => quickAddInLane(lane, title, boardBy)}
                onSelectTask={t => setOpenedTaskId(t._id)}
                onStartFocus={t => setFocusTimerTaskId(t._id)}
                onToggleComplete={toggleComplete}
                onToggleLaneCollapse={toggleCollapsed}
                selectedId={openedTaskId}
              />
            ) : viewMode === 'calendar' ? (
              <TaskCalendarView
                onCreateOnDate={async (title, dueIso) => {
                  await execute('cal-create', async () => {
                    await api.create({...scopeDefaults(), title, dueDate: dueIso, status: 'todo', isCompleted: false});
                    setNotice(`Scheduled “${title}”`);
                  });
                }}
                onRescheduleTask={(taskId, dueIso) => {
                  const t = tasks.find(x => x._id === taskId);
                  if (t) setTaskDue(t, dueIso);
                }}
                onSelectTask={t => setOpenedTaskId(t._id)}
                onToggleComplete={toggleComplete}
                selectedId={openedTaskId}
                tasks={live.filter(t => inCatTab(t) && matchesQuery(t))}
              />
            ) : viewMode === 'matrix' ? (
              <TaskMatrixView
                onCreateInQuadrant={createInQuadrant}
                onMoveToQuadrant={moveToQuadrant}
                onSelectTask={t => setOpenedTaskId(t._id)}
                onStartFocus={t => setFocusTimerTaskId(t._id)}
                onToggleComplete={toggleComplete}
                selectedId={openedTaskId}
                tasks={visible}
              />
            ) : (
              <TaskInsightsView
                onArchiveTask={t =>
                  void execute(t._id, async () => {
                    await api.update(t._id, {isArchived: true});
                    setNotice(`Archived “${t.title}”`);
                  })
                }
                onBumpToToday={(t, dueIso) => setTaskDue(t, dueIso)}
                onOpenTask={t => setOpenedTaskId(t._id)}
                tasks={live.filter(inCatTab)}
              />
            )}
          </div>

          {/* Floating Bulk Action Dock */}
          {selectedIds.size > 0 && (
            <div className="fixed bottom-5 left-1/2 z-[180] flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl border border-slate-700/80 bg-slate-900/95 px-3.5 py-2.5 text-[12px] font-semibold text-white shadow-2xl backdrop-blur-xl">
              <span className="mr-1 rounded-full bg-indigo-500 px-2.5 py-0.5 text-[11.5px] font-bold tabular-nums">
                {selectedIds.size} selected
              </span>
              <button
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-emerald-300 transition hover:bg-emerald-500 hover:text-white"
                onClick={() => runBulkPatch({status: 'done', isCompleted: true}, 'Completed')}
                type="button">
                <Check className="h-3.5 w-3.5" /> Complete
              </button>
              <button
                className="rounded-lg bg-white/10 px-2.5 py-1 text-amber-300 transition hover:bg-white/20"
                onClick={() => runBulkPatch({status: 'in-progress', isCompleted: false}, 'In progress')}
                type="button">
                In Progress
              </button>
              <button
                className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200 transition hover:bg-white/20"
                onClick={() => runBulkPatch({dueDate: dueInDays(0)}, 'Scheduled Today')}
                type="button">
                Today
              </button>
              <button
                className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200 transition hover:bg-white/20"
                onClick={() => runBulkPatch({dueDate: dueInDays(1)}, 'Scheduled Tomorrow')}
                type="button">
                Tomorrow
              </button>
              <button
                className="rounded-lg bg-white/10 px-2.5 py-1 text-rose-300 transition hover:bg-white/20"
                onClick={() => runBulkPatch({priority: 'High'}, 'Set High priority')}
                type="button">
                High Priority
              </button>
              <button
                className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-300 transition hover:bg-white/20"
                onClick={() => runBulkPatch({isArchived: true}, 'Archived')}
                type="button">
                <Archive className="h-3.5 w-3.5" />
              </button>
              <button
                className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-rose-300 transition hover:bg-rose-600 hover:text-white"
                onClick={runBulkDelete}
                type="button">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                aria-label="Clear selection"
                className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                onClick={clearSelection}
                type="button">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Undo Toast / Notice Toast */}
          {undoVisible && lastUndo && selectedIds.size === 0 ? (
            <div className="fixed bottom-5 left-1/2 z-[170] flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/95 px-4 py-2.5 text-[12.5px] text-white shadow-2xl backdrop-blur-lg">
              <Check className="h-4 w-4 text-emerald-400" />
              <span className="max-w-[260px] truncate">
                Completed <strong className="font-semibold">{lastUndo.task.title}</strong>
              </span>
              <button
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[12px] font-bold text-white transition hover:bg-white/25"
                onClick={undoLastDone}
                type="button">
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
              <button className="text-slate-400 hover:text-white" onClick={() => setUndoVisible(false)} type="button">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : notice && selectedIds.size === 0 ? (
            <div className="pointer-events-none fixed bottom-5 left-1/2 z-[170] -translate-x-1/2 rounded-full bg-slate-900/95 px-4 py-2 text-[12.5px] font-semibold text-white shadow-xl">
              {notice}
            </div>
          ) : null}

          {/* Full Task Page Slide-Over (keeps sidebar visible so you can switch views fast) */}
          {openedTask && (
            <section className="absolute inset-0 z-30 bg-white shadow-2xl">
              <TaskPageView backLabel={viewTitle} onClose={() => setOpenedTaskId(null)} taskId={openedTask._id} />
            </section>
          )}
        </main>

        {/* Modals & Portals */}
        {menu && (
          <TaskQuickMenu
            anchor={{x: menu.x, y: menu.y}}
            onClose={() => setMenu(null)}
            onNotice={setNotice}
            task={tasks.find(t => t._id === menu.task._id) || menu.task}
          />
        )}

        {creating && (
          <NewTaskWindow
            defaults={scopeDefaults()}
            draftKey={`standalone-new-${scopeId(scope)}`}
            key={`new-${scopeId(scope)}`}
            onClose={() => setCreating(false)}
            onCreated={task => setNotice(`Created “${task.title}”`)}
          />
        )}

        {capture && (
          <CaptureModal
            defaults={scopeDefaults()}
            onClose={() => setCapture(null)}
            onCreated={task => {
              setCapture(null);
              setOpenedTaskId(task._id);
              setNotice('AI task created');
            }}
            seed={capture}
          />
        )}

        {assigning && <AssignWorkWindow onClose={() => setAssigning(false)} />}

        {templatesOpen && (
          <TemplatesModal
            onClose={() => setTemplatesOpen(false)}
            onDeleteTemplate={tpl => {
              void execute(`del-tpl-${tpl._id}`, async () => {
                await api.remove(tpl._id);
                setNotice('Template removed');
              });
            }}
            onUseTemplate={tpl => {
              setTemplatesOpen(false);
              void execute('use-tpl', async () => {
                await api.create({
                  ...scopeDefaults(),
                  title: tpl.title,
                  notes: tpl.notes,
                  priority: tpl.priority,
                  category: tpl.category,
                  tags: tpl.tags,
                  estimatedTime: tpl.estimatedTime,
                  subtasks: tpl.subtasks?.map(s => ({title: s.title, isCompleted: false})),
                  isTemplate: false,
                  status: 'todo',
                  isCompleted: false,
                });
                setNotice(`Created task from “${tpl.title}”`);
              });
            }}
            templates={templates}
          />
        )}

        {focusTimerTask && (
          <FocusTimerModal
            onClose={() => setFocusTimerTaskId(null)}
            onCompleteTask={(t, loggedMins) => {
              void execute(t._id, async () => {
                const nextActual = (t.actualMinutes || 0) + loggedMins;
                await saveTaskChanges(t, {
                  status: 'done',
                  isCompleted: true,
                  ...(loggedMins > 0 ? {actualMinutes: nextActual} : {}),
                });
                setNotice(loggedMins > 0 ? `Completed & logged ${formatMinutes(loggedMins)}!` : `Completed “${t.title}”`);
                setConfetti({x: window.innerWidth / 2, y: window.innerHeight / 3, key: Date.now()});
              });
            }}
            onLogTime={(t, addedMins) => {
              void execute(t._id, async () => {
                await api.update(t._id, {actualMinutes: (t.actualMinutes || 0) + addedMins});
                setNotice(`Logged ${formatMinutes(addedMins)} focus time`);
              });
            }}
            task={focusTimerTask}
          />
        )}

        {paletteOpen && (
          <QuickCommandPalette
            dark={dark}
            onClose={() => setPaletteOpen(false)}
            onCreateQuick={raw => {
              const p = parseQuickAdd(raw);
              void execute('palette-create', async () => {
                await api.create({
                  ...scopeDefaults(),
                  title: p.title || raw,
                  priority: p.priority,
                  dueDate: p.dueDate,
                  tags: p.tags,
                  category: p.category,
                  estimatedTime: p.estimatedTime,
                  status: 'todo',
                  isCompleted: false,
                });
                setNotice(`Added “${p.title || raw}”`);
              });
            }}
            onExportCsv={exportCsv}
            onFocusTask={t => setFocusTimerTaskId(t._id)}
            onNewTaskWindow={() => setCreating(true)}
            onOpenAiCapture={() => setCapture({})}
            onOpenAssign={() => setAssigning(true)}
            onOpenTask={t => setOpenedTaskId(t._id)}
            onOpenTemplates={() => setTemplatesOpen(true)}
            onRescheduleOverdue={() => rescheduleAllOverdue(0)}
            onSetScope={(key: SmartScopeKey) => setScope({kind: 'smart', key})}
            onSetViewMode={setViewMode}
            onToggleTheme={toggleTheme}
            overdueCount={overdueTasks.length}
            tasks={live}
          />
        )}

        {shortcutsOpen && <ShortcutsModal dark={dark} onClose={() => setShortcutsOpen(false)} />}

        {confetti && (
          <ConfettiBurst
            key={confetti.key}
            onDone={() => setConfetti(null)}
            originX={confetti.x}
            originY={confetti.y}
          />
        )}
      </div>
      <Feedback />
    </div>
  );
}

export default function StandaloneTasksApp() {
  return (
    <TaskProvider>
      <StandaloneTasksInner />
    </TaskProvider>
  );
}
