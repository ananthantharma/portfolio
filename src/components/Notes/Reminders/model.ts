import {completedTime, parseQuickLine, startOfDay, subtaskProgress, type Task} from '../../Tasks/types';

/** The note a reminder came from, with where that note is. */
export interface NoteRef {
  _id: string;
  sectionId?: {_id: string; categoryId?: string} | string | null;
  title: string;
}
export const noteOf = (task: Pick<Task, 'sourcePageId'>): NoteRef | null => {
  const note = task.sourcePageId as NoteRef | string | null | undefined;
  return note && typeof note === 'object' && note.title ? note : null;
};
/** Which tab of the note it came from: by its id once the tab has a lasting one, else by its name. */
export const tabOf = ({tabId, tabName}: Task) => (tabId && !/^(new|default)-/.test(tabId) ? tabId : tabName);

export type Priority = Task['priority'];
export const PRIORITIES: {id: Priority; label: string}[] = [
  {id: 'High', label: 'High'},
  {id: 'Medium', label: 'Medium'},
  {id: 'Low', label: 'Low'},
  {id: 'None', label: 'None'},
];
export const priorityOf = (value: unknown): Priority => PRIORITIES.find(p => p.id === value)?.id || 'None';
const rank = (task: Task) => PRIORITIES.findIndex(p => p.id === priorityOf(task.priority));

/** Saved with the exclamation mark (it is what older reminders have), shown without. */
export const CATEGORIES = ['Urgent!', 'Sourcing!', 'Boss!', 'Staff! (Team)', 'Projects!', 'Admin!', 'Personal!'];
export const categoryLabel = (category?: string | null) => (category || '').replace('!', '');

export const COLOURS = [
  {id: 'red' as const, label: 'Red'},
  {id: 'blue' as const, label: 'Blue'},
  {id: 'green' as const, label: 'Green'},
];
/** Red, blue, green, none, and around again. */
export const nextColour = (task: Task) => COLOURS[COLOURS.findIndex(c => c.id === task.neonColor) + 1]?.id || null;

// ─── Columns of the board ────────────────────────────────────────────────────
export type LaneId = 'action-with-others' | 'done' | 'escalation-required' | 'in-progress' | 'todo';
/** The two columns that only this browser knows about, by reminder */
export type Waiting = Record<string, LaneId>;
export interface Lane {
  empty: string;
  id: LaneId;
  label: string;
}
export const LANES: Lane[] = [
  {empty: 'Nothing left to do here.', id: 'todo', label: 'To do'},
  {empty: 'Nothing in progress.', id: 'in-progress', label: 'In progress'},
  {empty: 'Nothing waits for others.', id: 'action-with-others', label: 'Action with others'},
  {empty: 'Nothing needs a push.', id: 'escalation-required', label: 'Escalation required'},
];
export const DONE_LANE: Lane = {empty: 'Nothing completed.', id: 'done', label: 'Done'};
export const isWaitingLane = (lane: string) => lane === 'action-with-others' || lane === 'escalation-required';
/** More than this many at the same time in progress is too many */
export const MANY = 5;

export const isDone = (task: Pick<Task, 'isCompleted' | 'status'>) => task.isCompleted || task.status === 'done';
export function laneOf(task: Task, waiting: Waiting): LaneId {
  if (isDone(task)) return 'done';
  const status = task.status || 'todo';
  if (isWaitingLane(status)) return status as LaneId;
  if (status !== 'in-progress') return 'todo';
  return isWaitingLane(waiting[task._id]) ? waiting[task._id] : 'in-progress';
}
/** Cards lie in the order they were dragged into. */
export const byPlace = (a: Task, b: Task) => (a.order ?? 0) - (b.order ?? 0);
export const lastDone = (a: Task, b: Task) => completedTime(b) - completedTime(a);

// ─── Days ────────────────────────────────────────────────────────────────────
// A reminder is due on a day (yyyy-mm-dd), not at a moment
const two = (n: number) => String(n).padStart(2, '0');
export const dayOf = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const dateOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};
export const today = () => dayOf(new Date());
export const plusDays = (day: string, n: number) => {
  const date = dateOf(day || today());
  date.setDate(date.getDate() + n);
  return dayOf(date);
};
/**
 * The day something is due, or ''. The phone app saves a day as midnight in London: read as a moment, that
 * is the evening before in New York. (Five in the afternoon is how this site saves a day.)
 */
export function dueDay(due?: string | null) {
  // A day already, as AI finds it in an email
  if (due && /^\d{4}-\d\d-\d\d$/.test(due)) return due;
  const at = due ? new Date(due) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return at.getTime() % 86_400_000 === 0 && at.getHours() !== 17 ? at.toISOString().slice(0, 10) : dayOf(at);
}
export const dueOf = (day: string) => (day ? new Date(`${day}T17:00:00`).toISOString() : null);
export const daysLeft = (day: string) => Math.round((dateOf(day).getTime() - startOfDay(new Date()).getTime()) / 86_400_000);
/** "Jan 5", with the year when the nearest January isn't the one that is meant. */
const dateText = (date: Date) => date.toLocaleDateString('en-US', {day: 'numeric', month: 'short', ...(Math.abs(date.getTime() - Date.now()) < 300 * 86_400_000 ? {} : {year: 'numeric'})});

export interface DueText {
  /** The whole story, for the tip */
  long: string;
  text: string;
  tone?: 'late' | 'today';
}
export function dueText(day: string): DueText {
  if (!day) return {long: 'No due date', text: 'No date'};
  const left = daysLeft(day);
  const date = dateOf(day);
  const full = date.toLocaleDateString('en-US', {day: 'numeric', month: 'long', weekday: 'long', ...(date.getFullYear() === new Date().getFullYear() ? {} : {year: 'numeric'})});
  if (left < 0) return {long: `Was due ${full}`, text: left === -1 ? 'Yesterday' : `${-left}d overdue`, tone: 'late'};
  if (left === 0) return {long: `Due today, ${full}`, text: 'Today', tone: 'today'};
  if (left === 1) return {long: `Due ${full}`, text: 'Tomorrow'};
  return {long: `Due ${full}, in ${left} days`, text: left < 7 ? date.toLocaleDateString('en-US', {weekday: 'short'}) : dateText(date)};
}
export const shortDay = (value: number) => dateText(new Date(value));

// ─── The line that adds one ──────────────────────────────────────────────────
const SAID: [RegExp, Priority][] = [
  [/\b(urgent|asap|high priority)\b/i, 'High'],
  [/\bmedium priority\b/i, 'Medium'],
  [/\blow priority\b/i, 'Low'],
];
const SAID_LAST = /[\s,.:;–-]+(urgent|asap|(high|medium|low) priority)[.!]*$/i;
const SOMEWHERE: [RegExp, number][] = [
  [/\btomorrow\b/i, 1],
  [/\btoday\b/i, 0],
  [/\bnext week\b/i, 7],
];
export interface Line {
  /** '' when the line says nothing about a day */
  day: string;
  priority: Priority;
  title: string;
}
/**
 * "Call the printer tomorrow urgent": the day and the priority can be said anywhere. At the end of the line
 * they are left out of the title; in the middle they are part of the sentence.
 */
export function readLine(typed: string): Line {
  const line = typed.replace(/\s+/g, ' ').trim();
  const said = SAID.find(([words]) => words.test(line))?.[1];
  // There are no tags in this window, so a "#" stays in the title
  const read = parseQuickLine(line.replace(SAID_LAST, '').replace(/#/g, '\uE000'));
  const title = read.title.replace(/\uE000/g, '#').replace(SAID_LAST, '');
  const anywhere = SOMEWHERE.find(([words]) => words.test(line));
  return {
    day: read.dueDate ? dayOf(new Date(read.dueDate)) : anywhere ? plusDays('', anywhere[1]) : '',
    priority: read.priority === 'None' ? said || 'None' : read.priority,
    title: title || line,
  };
}

// ─── Finding, sorting and grouping ───────────────────────────────────────────
/** The few words that say most about it: the next step to take, or how its notes begin. */
export const gistOf = ({notes, subtasks}: Task) => (subtasks?.length ? subtasks.find(step => !step.isCompleted)?.title || 'All steps done' : notes?.trim().split('\n')[0].slice(0, 200) || '');
export const stepsText = (task: Task) => {
  const {done, total} = subtaskProgress(task);
  return total ? `${done}/${total}` : '';
};
/** Whether there is more to show than fits on its line. */
export const hasMore = (task: Task) => !!(task.subtasks?.length || task.notes?.trim() || task.attachments?.length);
/**
 * Folded, until it is unfolded in this browser. (What is saved with a reminder can't tell on its own: one
 * that nobody ever touched has the same mark as one that was unfolded.)
 */
export const isUnfolded = (task: Task, here: {has: (id: string) => boolean}) => task.isMinimized === false && here.has(task._id);

export function matches(task: Task, words: string[]) {
  if (!words.length) return true;
  const text = [task.title, task.notes, categoryLabel(task.category), noteOf(task)?.title, task.tabName, ...(task.subtasks || []).map(step => step.title), ...(task.attachments || []).map(file => file.name)].join(' ').toLowerCase();
  return words.every(word => text.includes(word));
}

export type SortBy = 'category' | 'due' | 'priority' | 'title';
export type GroupBy = 'category' | 'due' | 'none' | 'note' | 'priority';
export const SORTS: {id: SortBy; label: string; order: [string, string]}[] = [
  {id: 'due', label: 'Due date', order: ['soonest first', 'latest first']},
  {id: 'priority', label: 'Priority', order: ['high first', 'low first']},
  {id: 'title', label: 'Title', order: ['A to Z', 'Z to A']},
  {id: 'category', label: 'Category', order: ['A to Z', 'Z to A']},
];
export const GROUPS: {id: GroupBy; label: string}[] = [
  {id: 'due', label: 'Due date'},
  {id: 'note', label: 'Note'},
  {id: 'priority', label: 'Priority'},
  {id: 'category', label: 'Category'},
  {id: 'none', label: 'Nothing'},
];
/** What it is sorted by; nothing there always comes last, whichever way round. */
const keyOf = (task: Task, by: SortBy) => (by === 'due' ? dueDay(task.dueDate) : by === 'priority' ? (rank(task) < 3 ? String(rank(task)) : '') : by === 'title' ? task.title : categoryLabel(task.category));
const inOrder = (a: string, b: string) => (a === b ? 0 : a.localeCompare(b, undefined, {numeric: true, sensitivity: 'base'}));
export function sorted(tasks: Task[], by: SortBy, isTurned: boolean) {
  const keys = new Map(tasks.map(task => [task._id, keyOf(task, by)]));
  const due = new Map(tasks.map(task => [task._id, dueDay(task.dueDate) || '9999']));
  return [...tasks].sort((a, b) => {
    const [x, y] = [keys.get(a._id)!, keys.get(b._id)!];
    if (!x !== !y) return x ? -1 : 1;
    return (isTurned ? inOrder(y, x) : inOrder(x, y)) || inOrder(due.get(a._id)!, due.get(b._id)!) || rank(a) - rank(b);
  });
}

export interface Group {
  key: string;
  label: string;
  list: Task[];
  tone?: 'late' | 'today';
}
const DUE: [string, string, (left: number) => boolean, Group['tone']?][] = [
  ['overdue', 'Overdue', left => left < 0, 'late'],
  ['today', 'Today', left => left === 0, 'today'],
  ['tomorrow', 'Tomorrow', left => left === 1],
  ['week', 'Next 7 days', left => left <= 7],
  ['later', 'Later', () => true],
];
/** Which group one belongs to: where that group stands, its key and its name. */
function groupOf(task: Task, by: GroupBy): [string, string, string, Group['tone']?] {
  if (by === 'due') {
    const day = dueDay(task.dueDate);
    const at = day ? DUE.findIndex(([, , isIn]) => isIn(daysLeft(day))) : -1;
    return at < 0 ? ['', 'none', 'No due date'] : [String(at), DUE[at][0], DUE[at][1], DUE[at][3]];
  }
  if (by === 'priority') return rank(task) < 3 ? [String(rank(task)), priorityOf(task.priority), priorityOf(task.priority)] : ['', 'none', 'No priority'];
  if (by === 'category') return task.category ? [categoryLabel(task.category), task.category, categoryLabel(task.category)] : ['', 'none', 'No category'];
  const note = by === 'note' ? noteOf(task) : null;
  return note ? [note.title, note._id, note.title] : ['', 'none', by === 'note' ? 'No note' : ''];
}
/** The sorted list in groups. Turned around only when the groups are what it is sorted by. */
export function grouped(tasks: Task[], by: GroupBy, sort: SortBy, isTurned: boolean): Group[] {
  const groups = new Map<string, Group & {at: string}>();
  tasks.forEach(task => {
    const [at, key, label, tone] = groupOf(task, by);
    const group = groups.get(key) || {at, key: `${by}:${key}`, label, list: [], tone};
    group.list.push(task);
    groups.set(key, group);
  });
  const turn = isTurned && sort === by ? -1 : 1;
  return [...groups.values()].sort((a, b) => (!a.at !== !b.at ? (a.at ? -1 : 1) : inOrder(a.at, b.at) * turn));
}

/** How the window was left, kept in this browser. */
export interface View {
  /** '' for any, '-' for those without one */
  category: string;
  /** Groups of the list that are folded */
  folded: string[];
  group: GroupBy;
  isTurned: boolean;
  /** null: not chosen yet */
  layout: 'board' | 'list' | null;
  onlyStarred: boolean;
  priority: '' | Priority;
  sort: SortBy;
  /** Where new files go */
  storage: Storage;
}
export type Storage = 'blob' | 'drive' | 'local';
export const VIEW_KEY = 'REMINDERS_VIEW_V1';
export const USUAL: View = {category: '', folded: [], group: 'due', isTurned: false, layout: null, onlyStarred: false, priority: '', sort: 'due', storage: 'local'};
