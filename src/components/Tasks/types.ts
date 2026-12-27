// Client-side types + helpers for Ananthan's Tasks app (/tasks).
// Mirrors the ToDo mongoose model without importing mongoose into the client.

import {dayText, weekday} from '../Notes/shell/time';

export interface Subtask {
  _id?: string;
  title: string;
  isCompleted: boolean;
}

export interface Attachment {
  _id?: string;
  name: string;
  type: string;
  /** Google Drive file id (files stored in Drive) */
  fileId?: string;
  data?: string; // base64 data URL — set for pasted images and local file uploads
  webViewLink?: string;
  storageType?: 'local' | 'drive' | 'blob';
  size: number;
}

export type RecurrenceFreq = 'none' | 'daily' | 'weekly' | 'monthly' | 'weekdays';

export interface Recurrence {
  freq: RecurrenceFreq;
  interval?: number;
}

export interface Task {
  _id: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low' | 'None';
  dueDate?: string;
  category?: string;
  notes?: string;
  isCompleted: boolean;
  status?: string; // 'todo' | 'in-progress' | 'done'
  subtasks?: Subtask[];
  estimatedTime?: number; // minutes
  tags?: string[];
  attachments?: Attachment[];
  sourcePageId?: {_id: string; title: string} | string | null;
  // Vendor = a section in a vendor notebook; populated with its name when loaded from the API
  vendorSectionId?: TaskVendor | string | null;
  /** More vendors, projects or people it's linked to; vendorSectionId is the main one (it groups the task) */
  alsoLinkedTo?: (TaskVendor | string)[] | null;
  /** The note's tab it was made from */
  tabId?: string;
  tabName?: string;
  order?: number;
  aiGenerated?: boolean;
  isArchived?: boolean;
  isTemplate?: boolean;
  recurrence?: Recurrence | null;
  blockedBy?: string[];
  actualMinutes?: number;
  hasNeonBorder?: boolean;
  neonColor?: 'red' | 'blue' | 'green' | null;
  /** Colour code (the row is tinted with it) */
  color?: TaskColor | null;
  isMinimized?: boolean;
  bucket?: TaskBucket | 'follow-up' | null;
  /** Your own group (only used when the task isn't linked to a project or vendor) */
  taskGroupId?: string | null;
  /** Subject of the email chain this task came from, for finding it in Outlook */
  emailSubject?: string;
  /** Its private page has something written on it */
  hasPage?: boolean;
  /** The staff member you handed this to (follow-up tasks) */
  assignedTo?: TaskAssignee | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}
/** Your tasks, and how many that were completed longer ago were left out */
export interface TaskList {
  doneWindowDays: number;
  olderDoneCount: number;
  tasks: Task[];
}

export interface TaskVendor {
  _id: string;
  name: string;
  categoryId?: string;
}

/** The vendor a task is linked to, when its name is known. */
export function vendorOf(task: Pick<Task, 'vendorSectionId'>): TaskVendor | null {
  const v = task.vendorSectionId;
  return v && typeof v === 'object' && v._id ? v : null;
}

export function vendorIdOf(task: Pick<Task, 'vendorSectionId'>): string | null {
  const v = task.vendorSectionId;
  if (!v) return null;
  return typeof v === 'string' ? v : v._id || null;
}

/** The other vendors, projects or people a task is linked to (not the main one), with names when loaded. */
export function extraLinksOf(task: Pick<Task, 'alsoLinkedTo' | 'vendorSectionId'>): TaskVendor[] {
  const main = vendorIdOf(task);
  return (task.alsoLinkedTo || [])
    .map(v => (typeof v === 'string' ? {_id: v, name: ''} : v))
    .filter((v): v is TaskVendor => !!v?._id && v._id !== main);
}
/** Every vendor, project or person id a task is linked to, the main one first. */
export const linkIdsOf = (task: Pick<Task, 'alsoLinkedTo' | 'vendorSectionId'>) => {
  const main = vendorIdOf(task);
  return [...(main ? [main] : []), ...extraLinksOf(task).map(v => v._id)];
};
/** Linked to this vendor, project or person, as the main link or another one. */
export const isLinkedTo = (task: Pick<Task, 'alsoLinkedTo' | 'vendorSectionId'>, id: string) => linkIdsOf(task).includes(id);

// Sidebar category tabs. Tasks saved before categories existed count as Work.
export interface TaskAssignee {
  staffId?: string | null;
  name: string;
  email?: string;
}

/** A category's key: one of the four built in ('work', …) or one you added. */
export type TaskBucket = string;
export interface TaskCategory {
  key: TaskBucket;
  label: string;
  short: string;
  color: string;
}
export const DEFAULT_CATEGORIES: TaskCategory[] = [
  {key: 'work', label: 'Work', short: 'Work', color: '#46674d'},
  {key: 'personal-short', label: 'Personal – short term', short: 'Personal ST', color: '#3c7a9e'},
  {key: 'personal-long', label: 'Personal – long term', short: 'Personal LT', color: '#6a5ca8'},
  {key: 'career', label: 'Career', short: 'Career', color: '#a5603c'},
];
/**
 * Your categories, in order (the first is the default for new tasks). A live list: it starts as the four
 * built-in ones and is replaced in place when your own list loads or changes (useTaskCategories re-renders).
 */
// eslint-disable-next-line react-memo/require-memo
export const TASK_BUCKETS: TaskCategory[] = DEFAULT_CATEGORIES.map(c => ({...c}));
export const defaultBucket = (): TaskBucket => TASK_BUCKETS[0]?.key || 'work';
export const categoryOf = (key: TaskBucket) => TASK_BUCKETS.find(c => c.key === key);
export const categoryColor = (key: TaskBucket) => categoryOf(key)?.color || '#94a3b8';
// Tasks saved in the short-lived "follow-up" category, without one, or in one that no longer exists count as Work
// (or your first category if Work is gone)
export const bucketOf = (task: Pick<Task, 'bucket'>): TaskBucket => {
  const b = task.bucket && task.bucket !== 'follow-up' ? task.bucket : 'work';
  return categoryOf(b) ? b : defaultBucket();
};

/** Newest completion first; older tasks without a completion time fall back to their last update. */
export const completedTime = (task: Pick<Task, 'completedAt' | 'updatedAt'>) =>
  new Date(task.completedAt || task.updatedAt || 0).getTime();

export type ViewMode = 'list' | 'board' | 'matrix' | 'calendar' | 'insights';
export type Status = 'todo' | 'in-progress' | 'done';

export const STATUSES: {key: Status; label: string}[] = [
  {key: 'todo', label: 'To Do'},
  {key: 'in-progress', label: 'In Progress'},
  {key: 'done', label: 'Done'},
];

export const PRIORITY_META: Record<
  Task['priority'],
  {label: string; dot: string; chip: string; gradient: string; weight: number}
> = {
  High: {
    label: 'High',
    dot: 'bg-rose-500',
    chip: 'bg-rose-50 text-rose-700 ring-rose-200',
    gradient: 'from-rose-400 to-rose-500',
    weight: 3,
  },
  Medium: {
    label: 'Medium',
    dot: 'bg-amber-500',
    chip: 'bg-amber-50 text-amber-700 ring-amber-200',
    gradient: 'from-amber-400 to-amber-500',
    weight: 2,
  },
  Low: {
    label: 'Low',
    dot: 'bg-sky-500',
    chip: 'bg-sky-50 text-sky-700 ring-sky-200',
    gradient: 'from-sky-400 to-sky-500',
    weight: 1,
  },
  None: {
    label: 'None',
    dot: 'bg-slate-300',
    chip: 'bg-slate-100 text-slate-500 ring-slate-200',
    gradient: 'from-slate-300 to-slate-400',
    weight: 0,
  },
};

export function statusOf(task: Task): Status {
  if (task.isCompleted || task.status === 'done') return 'done';
  if (task.status === 'in-progress') return 'in-progress';
  return 'todo';
}

// ── Date helpers ──────────────────────────────────────────────────────────────

export function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/**
 * A due date is a day. This site saves five in the afternoon of it. Older tasks from the phone app have midnight in
 * London, which is the evening before in America: those are put at five on the day that was meant.
 */
export function withDay<T extends {dueDate?: string | null}>(task: T): T {
  const at = new Date(task.dueDate || NaN);
  // Five in the afternoon can be midnight in London too, on the west coast in summer
  if (at.getTime() % 86_400_000 !== 0 || at.getHours() === 17) return task;
  return {...task, dueDate: new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), 17).toISOString()};
}

export function daysUntil(due: string | undefined): number | null {
  if (!due) return null;
  const today = startOfDay(new Date()).getTime();
  const target = startOfDay(new Date(due)).getTime();
  return Math.round((target - today) / 86400000);
}

export type DueGroup = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export const DUE_GROUPS: {key: DueGroup; label: string}[] = [
  {key: 'overdue', label: 'Overdue'},
  {key: 'today', label: 'Today'},
  {key: 'tomorrow', label: 'Tomorrow'},
  {key: 'week', label: 'Next 7 days'},
  {key: 'later', label: 'Later'},
  {key: 'none', label: 'No due date'},
];

export function dueGroupOf(task: Task): DueGroup {
  const d = daysUntil(task.dueDate);
  if (d === null) return 'none';
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d <= 7) return 'week';
  return 'later';
}

export function formatDue(due: string | undefined): string {
  if (!due) return '';
  const d = daysUntil(due);
  if (d === null) return '';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d}d overdue`;
  const date = new Date(due);
  return d <= 7 ? weekday(date).slice(0, 3) : dayText(date);
}

export function formatMinutes(min: number | undefined): string {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function subtaskProgress(task: Task): {done: number; total: number} {
  const total = task.subtasks?.length || 0;
  const done = task.subtasks?.filter(s => s.isCompleted).length || 0;
  return {done, total};
}

/** Default smart sort: overdue/soonest due first, then priority, then newest. */
export function smartCompare(a: Task, b: Task): number {
  const da = daysUntil(a.dueDate);
  const db = daysUntil(b.dueDate);
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  }
  const pw = PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight;
  if (pw !== 0) return pw;
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

// ── Quick-add natural language parser ────────────────────────────────────────
// Supported tokens: !high !med !low · #tag · @category · today/tomorrow/tmr ·
// weekday names (next occurrence) · "in 3d" / "in 2w" · ~30m / ~2h (estimate)

export interface ParsedQuickAdd {
  title: string;
  priority: Task['priority'];
  dueDate: string | null;
  tags: string[];
  category: string | null;
  estimatedTime: number | null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function parseQuickAdd(input: string): ParsedQuickAdd {
  let text = ` ${input.trim()} `;
  const out: ParsedQuickAdd = {
    title: '',
    priority: 'None',
    dueDate: null,
    tags: [],
    category: null,
    estimatedTime: null,
  };

  // Priority
  text = text.replace(/\s!(high|hi|h)\b/i, () => ((out.priority = 'High'), ' '));
  text = text.replace(/\s!(medium|med|m)\b/i, () => ((out.priority = 'Medium'), ' '));
  text = text.replace(/\s!(low|lo|l)\b/i, () => ((out.priority = 'Low'), ' '));

  // Tags (repeatable)
  text = text.replace(/\s#([\w-]+)/g, (_, tag: string) => {
    out.tags.push(tag);
    return ' ';
  });

  // Category
  text = text.replace(/\s@([\w-]+)/, (_, cat: string) => {
    out.category = cat;
    return ' ';
  });

  // Estimate: ~30m, ~2h, ~1h30m
  text = text.replace(/\s~(?:(\d+)h)?(?:(\d+)m)?\b/i, (m, h: string, min: string) => {
    const total = (h ? parseInt(h) * 60 : 0) + (min ? parseInt(min) : 0);
    if (!total) return m; // not a real estimate token
    out.estimatedTime = total;
    return ' ';
  });

  const setDue = (daysFromToday: number) => {
    const d = startOfDay(new Date());
    d.setDate(d.getDate() + daysFromToday);
    d.setHours(17, 0, 0, 0); // default 5pm
    out.dueDate = d.toISOString();
  };

  // Relative dates
  text = text.replace(/\s(today|tod)\b/i, () => (setDue(0), ' '));
  text = text.replace(/\s(tomorrow|tmr|tom)\b/i, () => (setDue(1), ' '));
  text = text.replace(/\sin (\d+)\s*d(ays?)?\b/i, (_, n: string) => (setDue(parseInt(n)), ' '));
  text = text.replace(/\sin (\d+)\s*w(eeks?)?\b/i, (_, n: string) => (setDue(parseInt(n) * 7), ' '));
  text = text.replace(/\snext week\b/i, () => (setDue(7), ' '));

  // Weekday names → next occurrence (skip if already consumed a date)
  if (!out.dueDate) {
    text = text.replace(
      /\s(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\b/i,
      (m, day: string) => {
        const target = WEEKDAYS.findIndex(w => w.startsWith(day.toLowerCase().slice(0, 3)));
        if (target === -1) return m;
        const now = new Date();
        let delta = (target - now.getDay() + 7) % 7;
        if (delta === 0) delta = 7; // "fri" on a Friday = next Friday
        setDue(delta);
        return ' ';
      },
    );
  }

  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}

/**
 * One typed line: understands "!high / !med / !low", "#tags", and a date at the very end ("… tomorrow",
 * "… fri", "… next week", "… in 3 days"). Words inside the title are left alone. `hasExtras`: also
 * "@category" and "~30m", as in the Tasks view (beside a note, "@name" is just part of the title).
 */
export function parseQuickLine(input: string, hasExtras = false): ParsedQuickAdd {
  const out: ParsedQuickAdd = {category: null, dueDate: null, estimatedTime: null, priority: 'None', tags: [], title: ''};
  let text = ` ${input}`
    .replace(/\s!(high|hi|h|medium|med|m|low|lo|l)\b/i, (_, p: string) => {
      out.priority = /^h/i.test(p) ? 'High' : /^m/i.test(p) ? 'Medium' : 'Low';
      return ' ';
    })
    .replace(/\s#([\w-]+)/g, (_, tag: string) => {
      out.tags.push(tag);
      return ' ';
    });
  if (hasExtras) {
    text = text
      .replace(/\s@([\w-]+)/, (_, name: string) => {
        out.category = name;
        return ' ';
      })
      .replace(/\s~(?:(\d+)h)?(?:(\d+)m)?\b/i, (all, hours: string, minutes: string) => {
        out.estimatedTime = Number(hours || 0) * 60 + Number(minutes || 0) || null;
        return out.estimatedTime ? ' ' : all;
      });
  }
  text = text.trim();
  // The date is looked for last, so it counts before "!high #tag" as well as after it
  const tail = text.match(/(?:\s(?:due|by|on)){0,2}\s(today|tomorrow|tmr|next week|in \d+\s*d(?:ays?)?|in \d+\s*w(?:eeks?)?|sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)$/i);
  if (tail && tail.index) {
    const parsed = parseQuickAdd(`x ${tail[1]}`);
    if (parsed.dueDate) {
      out.dueDate = parsed.dueDate;
      text = text.slice(0, tail.index);
    }
  }
  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}

// ── Recurrence ────────────────────────────────────────────────────────────────

export const RECURRENCE_META: Record<RecurrenceFreq, string> = {
  none: 'Does not repeat',
  daily: 'Repeats daily',
  weekly: 'Repeats weekly',
  monthly: 'Repeats monthly',
  weekdays: 'Repeats on weekdays',
};

/** The next due date after completing a recurring task, or null if it doesn't repeat. */
export function nextOccurrence(task: Task): string | null {
  const freq = task.recurrence?.freq;
  if (!freq || freq === 'none' || !task.dueDate) return null;
  const interval = Math.max(1, task.recurrence?.interval || 1);
  const d = new Date(task.dueDate);
  if (freq === 'daily') d.setDate(d.getDate() + interval);
  else if (freq === 'weekly') d.setDate(d.getDate() + 7 * interval);
  else if (freq === 'monthly') d.setMonth(d.getMonth() + interval);
  else if (freq === 'weekdays') {
    let added = 0;
    while (added < interval) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 0 && d.getDay() !== 6) added++;
    }
  }
  return d.toISOString();
}

// ── Sorting ───────────────────────────────────────────────────────────────────

export type SortMode = 'smart' | 'due' | 'priority' | 'created' | 'alpha' | 'manual';

export const SORT_MODES: {key: SortMode; label: string}[] = [
  {key: 'smart', label: 'Smart'},
  {key: 'due', label: 'Due date'},
  {key: 'priority', label: 'Priority'},
  {key: 'created', label: 'Date created'},
  {key: 'alpha', label: 'Alphabetical'},
  {key: 'manual', label: 'Manual order'},
];

export function compareBy(mode: SortMode): (a: Task, b: Task) => number {
  switch (mode) {
    case 'due': {
      return (a, b) => {
        const da = daysUntil(a.dueDate);
        const db = daysUntil(b.dueDate);
        if (da === db) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db;
      };
    }
    case 'priority':
      return (a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight;
    case 'created':
      return (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    case 'alpha':
      return (a, b) => a.title.localeCompare(b.title);
    case 'manual':
      return (a, b) => (a.order ?? 0) - (b.order ?? 0);
    case 'smart':
    default:
      return smartCompare;
  }
}

// ── Tag colors ────────────────────────────────────────────────────────────────

const TAG_COLORS = ['#8b5cf6', '#0ea5e9', '#f59e0b', '#ef4444', '#10b981', '#ec4899', '#6366f1', '#14b8a6'];

/** Deterministic color per tag/category name so recurring labels stay visually consistent. */
export function colorForLabel(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length];
}

// ── Staleness ─────────────────────────────────────────────────────────────────

/** Days since a task was last touched — surfaces tasks quietly rotting in the backlog. */
export function staleDays(task: Task): number {
  return Math.floor((Date.now() - new Date(task.updatedAt).getTime()) / 86400000);
}

// ── Dependencies / blocking ───────────────────────────────────────────────────

export function isBlocked(task: Task, allTasks: Task[]): boolean {
  if (!task.blockedBy?.length) return false;
  const byId = new Map(allTasks.map(t => [t._id, t]));
  return task.blockedBy.some(id => {
    const blocker = byId.get(id);
    return blocker ? !blocker.isCompleted : false;
  });
}

// ── Pin / highlight (repurposes the existing hasNeonBorder + neonColor fields) ─

export const NEON_COLORS: {key: NonNullable<Task['neonColor']>; label: string; ring: string; dot: string}[] = [
  {key: 'red', label: 'Red', ring: 'ring-rose-400', dot: 'bg-rose-500'},
  {key: 'blue', label: 'Blue', ring: 'ring-sky-400', dot: 'bg-sky-500'},
  {key: 'green', label: 'Green', ring: 'ring-emerald-400', dot: 'bg-emerald-500'},
];

export function isPinned(task: Task): boolean {
  return !!task.hasNeonBorder;
}

/** The neon glow colour a task card shows, if any (same fields as the legacy highlight). */
export type TaskColor = 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink';
/** Row tint, text on that tint, and the solid colour for dots. */
export const TASK_COLORS: Record<TaskColor, {label: string; bg: string; ink: string; dot: string}> = {
  red: {label: 'Red', bg: '#fcebeb', ink: '#791f1f', dot: '#e24b4a'},
  orange: {label: 'Orange', bg: '#faece7', ink: '#712b13', dot: '#d85a30'},
  yellow: {label: 'Yellow', bg: '#faeeda', ink: '#633806', dot: '#ef9f27'},
  green: {label: 'Green', bg: '#eaf3de', ink: '#27500a', dot: '#639922'},
  teal: {label: 'Teal', bg: '#e1f5ee', ink: '#085041', dot: '#1d9e75'},
  blue: {label: 'Blue', bg: '#e6f1fb', ink: '#0c447c', dot: '#378add'},
  purple: {label: 'Purple', bg: '#eeedfe', ink: '#3c3489', dot: '#7f77dd'},
  pink: {label: 'Pink', bg: '#fbeaf0', ink: '#72243e', dot: '#d4537e'},
};
export const TASK_COLOR_KEYS = Object.keys(TASK_COLORS) as TaskColor[];
/** A task's colour; tasks highlighted with the older glow keep that colour. */
export function colorOf(task: Pick<Task, 'color' | 'hasNeonBorder' | 'neonColor'>): TaskColor | null {
  if (task.color && TASK_COLORS[task.color]) return task.color;
  return task.hasNeonBorder && task.neonColor ? task.neonColor : null;
}
/** The update that sets (or clears) a colour, retiring the old glow at the same time. */
export const colorPatch = (color: TaskColor | null) => ({color, hasNeonBorder: false, neonColor: null});

export function glowOf(task: Pick<Task, 'hasNeonBorder' | 'neonColor'>): NonNullable<Task['neonColor']> | null {
  return task.hasNeonBorder && task.neonColor ? task.neonColor : null;
}

// Bright, clearly different neons so each highlight is recognisable at a glance
export const NEON_GLOW: Record<NonNullable<Task['neonColor']>, {hex: string; label: string}> = {
  red: {hex: '#ff2d6f', label: 'Red'},
  blue: {hex: '#00d4ff', label: 'Blue'},
  green: {hex: '#39ff14', label: 'Green'},
};

// ── Streak ────────────────────────────────────────────────────────────────────

/** Consecutive days (ending yesterday or today) with zero overdue/backlog left over. */
export function completionStreak(tasks: Task[]): number {
  const doneDates = new Set(tasks.filter(t => t.isCompleted).map(t => startOfDay(new Date(t.updatedAt)).getTime()));
  let streak = 0;
  const cursor = startOfDay(new Date());
  while (doneDates.has(cursor.getTime())) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// ── Saved smart views ─────────────────────────────────────────────────────────

export interface SavedView {
  id: string;
  name: string;
  search: string;
  priority: Task['priority'] | null;
  tag: string | null;
  category: string | null;
}

// ── Export / import ───────────────────────────────────────────────────────────

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function tasksToCsv(tasks: Task[]): string {
  const header = ['title', 'status', 'priority', 'dueDate', 'category', 'tags', 'notes', 'estimatedTime'];
  const rows = tasks.map(t =>
    [
      t.title,
      statusOf(t),
      t.priority,
      t.dueDate || '',
      t.category || '',
      (t.tags || []).join('|'),
      t.notes || '',
      String(t.estimatedTime || ''),
    ]
      .map(csvEscape)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

export interface ImportedTask {
  title: string;
  status?: string;
  priority?: Task['priority'];
  dueDate?: string;
  category?: string;
  tags?: string[];
  notes?: string;
  estimatedTime?: number;
}

export function parseTasksCsv(text: string): ImportedTask[] {
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase());
  return lines.slice(1).map(line => {
    const cells = splitCsvLine(line);
    const get = (key: string) => cells[header.indexOf(key)] || '';
    const priority = get('priority');
    return {
      title: get('title'),
      status: get('status') || 'todo',
      priority: (['High', 'Medium', 'Low', 'None'] as const).includes(priority as Task['priority'])
        ? (priority as Task['priority'])
        : 'None',
      dueDate: get('duedate') || undefined,
      category: get('category') || undefined,
      tags: get('tags') ? get('tags').split('|').filter(Boolean) : [],
      notes: get('notes') || undefined,
      estimatedTime: get('estimatedtime') ? Number(get('estimatedtime')) : undefined,
    };
  });
}
