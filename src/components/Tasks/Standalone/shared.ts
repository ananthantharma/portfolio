import {
  Archive,
  CalendarClock,
  CheckCircle2,
  Flame,
  Inbox,
  Sun,
  Tag,
  UserRound,
} from 'lucide-react';

import {daysUntil, PRIORITY_META, smartCompare, startOfDay, Status, statusOf, Task, TaskBucket} from '../types';

export type StandaloneViewMode = 'category' | 'list' | 'board' | 'calendar' | 'matrix' | 'insights';
export type SmartScopeKey = 'myday' | 'open' | 'upcoming' | 'in-progress' | 'waiting' | 'done' | 'archive';
export type StandaloneScope =
  | {kind: 'smart'; key: SmartScopeKey}
  | {kind: 'group'; key: string};

export type GroupBy = 'project' | 'due' | 'priority' | 'status' | 'category' | 'person' | 'none';
export type BoardBy = 'status' | 'priority' | 'category' | 'project';
export type SortKey = 'smart' | 'due' | 'priority' | 'estimate' | 'newest' | 'updated' | 'title';
export type CategoryTab = TaskBucket | 'all';
export type FocusFilter = 'overdue' | 'today' | 'week' | 'high' | 'in-progress' | 'recurring' | 'nodate' | 'files';

export interface Tone {
  bg: string;
  darkBg: string;
  line: string;
  accent: string;
  ink: string;
}

export interface Lane {
  key: string;
  label: string;
  kind: string;
  tone: Tone;
  Icon: typeof Tag;
  tasks: Task[];
}

export const SMART_VIEWS: {
  key: SmartScopeKey;
  label: string;
  description: string;
  Icon: typeof Inbox;
  accent: string;
}[] = [
  {key: 'myday', label: 'My Day', description: 'Due today & overdue', Icon: Sun, accent: 'text-amber-500'},
  {key: 'open', label: 'All Open', description: 'Everything active', Icon: Inbox, accent: 'text-indigo-500'},
  {key: 'upcoming', label: 'Upcoming', description: 'Scheduled ahead', Icon: CalendarClock, accent: 'text-sky-500'},
  {key: 'in-progress', label: 'In Progress', description: 'Currently active', Icon: Flame, accent: 'text-orange-500'},
  {key: 'waiting', label: 'Waiting On', description: 'Assigned to others', Icon: UserRound, accent: 'text-teal-500'},
  {key: 'done', label: 'Completed', description: 'Finished tasks', Icon: CheckCircle2, accent: 'text-emerald-500'},
  {key: 'archive', label: 'Archive', description: 'Shelved tasks', Icon: Archive, accent: 'text-slate-400'},
];

export const GROUP_BY_OPTIONS: {key: GroupBy; label: string}[] = [
  {key: 'project', label: 'Project / group'},
  {key: 'due', label: 'Due date'},
  {key: 'priority', label: 'Priority'},
  {key: 'status', label: 'Status'},
  {key: 'category', label: 'Category'},
  {key: 'person', label: 'Assignee'},
  {key: 'none', label: 'Flat list'},
];

export const BOARD_BY_OPTIONS: {key: BoardBy; label: string}[] = [
  {key: 'status', label: 'Status'},
  {key: 'priority', label: 'Priority'},
  {key: 'category', label: 'Category'},
  {key: 'project', label: 'Projects & groups'},
];

export const SORT_OPTIONS: {key: SortKey; label: string}[] = [
  {key: 'smart', label: 'Smart priority'},
  {key: 'due', label: 'Due date'},
  {key: 'priority', label: 'Priority'},
  {key: 'estimate', label: 'Shortest first'},
  {key: 'newest', label: 'Newest first'},
  {key: 'updated', label: 'Recently updated'},
  {key: 'title', label: 'Title A–Z'},
];

export const STATUS_COLS: {key: Status; label: string}[] = [
  {key: 'todo', label: 'To Do'},
  {key: 'in-progress', label: 'In Progress'},
  {key: 'done', label: 'Done'},
];

export const TONES: Record<string, Tone> = {
  project: {bg: '#f5f3ff', darkBg: 'rgba(124,58,237,0.14)', line: '#ddd6fe', accent: '#7c3aed', ink: '#4c1d95'},
  vendor: {bg: '#eff6ff', darkBg: 'rgba(37,99,235,0.14)', line: '#bfdbfe', accent: '#2563eb', ink: '#1e3a8a'},
  mine: {bg: '#fffbeb', darkBg: 'rgba(217,119,6,0.14)', line: '#fde68a', accent: '#d97706', ink: '#78350f'},
  none: {bg: '#f8fafc', darkBg: 'rgba(100,116,139,0.14)', line: '#e2e8f0', accent: '#64748b', ink: '#334155'},
  person: {bg: '#f0fdfa', darkBg: 'rgba(13,148,136,0.14)', line: '#99f6e4', accent: '#0d9488', ink: '#134e4a'},
  work: {bg: '#eef2ff', darkBg: 'rgba(79,70,229,0.14)', line: '#c7d2fe', accent: '#4f46e5', ink: '#312e81'},
  'personal-short': {bg: '#ecfeff', darkBg: 'rgba(8,145,178,0.14)', line: '#a5f3fc', accent: '#0891b2', ink: '#164e63'},
  'personal-long': {bg: '#faf5ff', darkBg: 'rgba(147,51,234,0.14)', line: '#e9d5ff', accent: '#9333ea', ink: '#581c87'},
  career: {bg: '#fff7ed', darkBg: 'rgba(234,88,12,0.14)', line: '#fed7aa', accent: '#ea580c', ink: '#7c2d12'},
  high: {bg: '#fff1f2', darkBg: 'rgba(225,29,72,0.14)', line: '#fecdd3', accent: '#e11d48', ink: '#881337'},
  medium: {bg: '#fffbeb', darkBg: 'rgba(217,119,6,0.14)', line: '#fde68a', accent: '#d97706', ink: '#78350f'},
  low: {bg: '#f0f9ff', darkBg: 'rgba(2,132,199,0.14)', line: '#bae6fd', accent: '#0284c7', ink: '#0c4a6e'},
  todo: {bg: '#f8fafc', darkBg: 'rgba(100,116,139,0.15)', line: '#e2e8f0', accent: '#64748b', ink: '#334155'},
  'in-progress': {bg: '#fff7ed', darkBg: 'rgba(234,88,12,0.15)', line: '#fed7aa', accent: '#ea580c', ink: '#7c2d12'},
  done: {bg: '#ecfdf5', darkBg: 'rgba(16,185,129,0.15)', line: '#a7f3d0', accent: '#10b981', ink: '#064e3b'},
};

export const FOCUS_FILTERS: {
  key: FocusFilter;
  label: string;
  activeClass: string;
  test: (t: Task) => boolean;
}[] = [
  {
    key: 'overdue',
    label: 'Overdue',
    activeClass: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300',
    test: t => (daysUntil(t.dueDate) ?? 1) < 0,
  },
  {
    key: 'today',
    label: 'Due today',
    activeClass: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300',
    test: t => daysUntil(t.dueDate) === 0,
  },
  {
    key: 'week',
    label: 'Next 7 days',
    activeClass: 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300',
    test: t => {
      const d = daysUntil(t.dueDate);
      return d !== null && d > 0 && d <= 7;
    },
  },
  {
    key: 'high',
    label: 'High priority',
    activeClass: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300',
    test: t => t.priority === 'High',
  },
  {
    key: 'in-progress',
    label: 'In progress',
    activeClass: 'border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-300',
    test: t => statusOf(t) === 'in-progress',
  },
  {
    key: 'recurring',
    label: 'Repeating',
    activeClass: 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300',
    test: t => !!t.recurrence?.freq && t.recurrence.freq !== 'none',
  },
  {
    key: 'nodate',
    label: 'No date',
    activeClass: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
    test: t => !t.dueDate,
  },
  {
    key: 'files',
    label: 'Has files',
    activeClass: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
    test: t => (t.attachments?.length || 0) > 0,
  },
];

export const isOpenTask = (t: Task) => !t.isArchived && statusOf(t) !== 'done';

const timeVal = (v?: string | null) => (v ? new Date(v).getTime() : 0);

export const COMPARE_TASKS: Record<SortKey, (a: Task, b: Task) => number> = {
  smart: smartCompare,
  due: (a, b) =>
    a.dueDate ? (b.dueDate ? timeVal(a.dueDate) - timeVal(b.dueDate) : -1) : b.dueDate ? 1 : smartCompare(a, b),
  priority: (a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight || smartCompare(a, b),
  estimate: (a, b) => {
    const ea = a.estimatedTime || Number.MAX_SAFE_INTEGER;
    const eb = b.estimatedTime || Number.MAX_SAFE_INTEGER;
    return ea !== eb ? ea - eb : smartCompare(a, b);
  },
  newest: (a, b) => timeVal(b.createdAt) - timeVal(a.createdAt),
  updated: (a, b) => timeVal(b.updatedAt) - timeVal(a.updatedAt),
  title: (a, b) => a.title.localeCompare(b.title, undefined, {sensitivity: 'base', numeric: true}),
};

export function dueInDays(days: number): string {
  const d = startOfDay(new Date());
  d.setDate(d.getDate() + days);
  d.setHours(17, 0, 0, 0);
  return d.toISOString();
}

export function nextMondayOffset(): number {
  const day = new Date().getDay();
  return (8 - day) % 7 || 7;
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}
