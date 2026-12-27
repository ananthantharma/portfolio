/*
 * What the Tasks view shows and where: which tasks are in a list, how they are grouped, and which
 * column a group sits in. No React in here.
 */
import type {TaskGroupOption, VendorOption} from '../TaskExtras';
import {bucketOf, categoryOf, completedTime, daysUntil, DUE_GROUPS, dueGroupOf, extraLinksOf, linkIdsOf, PRIORITY_META, smartCompare, statusOf, Task, TASK_BUCKETS, vendorIdOf, vendorOf} from '../types';

export type SmartKey = 'archive' | 'done' | 'open' | 'today' | 'waiting';
export type Scope = {key: SmartKey; kind: 'smart'} | {key: string; kind: 'group'};
export type GroupBy = 'category' | 'due' | 'none' | 'priority' | 'project';
export type BoardBy = 'category' | 'project' | 'status';
export type SortKey = 'due' | 'newest' | 'oldest' | 'priority' | 'smart' | 'title' | 'updated';
export type Mode = 'board' | 'list';
export type FocusKey = 'files' | 'high' | 'nodate' | 'overdue' | 'today' | 'week';

/** What kind of heading a group has: its icon and colour. */
export type LaneKind = 'category' | 'due' | 'mine' | 'none' | 'person' | 'priority' | 'project' | 'status' | 'vendor';
export type Group = {key: string; kind: LaneKind; label: string};
export type Lane = Group & {color?: string; tasks: Task[]};

export const SMART: {key: SmartKey; label: string}[] = [
  {key: 'open', label: 'All tasks'},
  {key: 'today', label: 'Today & overdue'},
  {key: 'waiting', label: 'Waiting on others'},
  {key: 'done', label: 'Completed'},
  {key: 'archive', label: 'Archive'},
];
export const GROUP_BY: {key: GroupBy; label: string}[] = [
  {key: 'project', label: 'Project or group'},
  {key: 'category', label: 'Category'},
  {key: 'priority', label: 'Priority'},
  {key: 'due', label: 'Due date'},
  {key: 'none', label: 'No grouping'},
];
export const BOARD_BY: {key: BoardBy; label: string}[] = [
  {key: 'category', label: 'Categories'},
  {key: 'project', label: 'Projects and groups'},
  {key: 'status', label: 'Status'},
];
export const SORTS: {key: SortKey; label: string}[] = [
  {key: 'smart', label: 'Due date, then priority'},
  {key: 'due', label: 'Due date'},
  {key: 'priority', label: 'Priority'},
  {key: 'newest', label: 'Newest first'},
  {key: 'oldest', label: 'Oldest first'},
  {key: 'updated', label: 'Recently changed'},
  {key: 'title', label: 'Title A–Z'},
];
const STATUS_LANES = [
  {key: 'todo', label: 'To do'},
  {key: 'in-progress', label: 'In progress'},
  {key: 'done', label: 'Done'},
];
const PRIORITIES: Task['priority'][] = ['High', 'Medium', 'Low', 'None'];
const KINDS: LaneKind[] = ['project', 'vendor', 'person', 'mine', 'none'];

// ─── Which tasks ─────────────────────────────────────────────────────────────

export const HOME: Scope = {key: 'open', kind: 'smart'};
export const scopeId = (scope: Scope) => `${scope.kind}:${scope.key}`;
/** A remembered list, if it still means something. */
export function asScope(saved: unknown): Scope {
  const scope = saved as Scope | null;
  if (scope?.kind === 'group' && scope.key) return scope;
  return scope?.kind === 'smart' && SMART.some(s => s.key === scope.key) ? scope : HOME;
}
export const isDoneScope = (scope: Scope) => scope.kind === 'smart' && (scope.key === 'done' || scope.key === 'archive');
export const isOpenTask = (task: Task) => !task.isArchived && statusOf(task) !== 'done';
export const isDueNow = (task: Task) => (daysUntil(task.dueDate) ?? 1) <= 0;

export function isInScope(task: Task, scope: Scope, names: Names) {
  if (scope.kind === 'smart' && scope.key === 'archive') return !!task.isArchived;
  if (scope.kind === 'smart' && scope.key === 'done') return !task.isArchived && statusOf(task) === 'done';
  if (!isOpenTask(task)) return false;
  if (scope.kind === 'group') return groupKeyOf(task, names) === scope.key;
  if (scope.key === 'today') return isDueNow(task);
  if (scope.key === 'waiting') return !!task.assignedTo?.name;
  return true;
}

/** Every word is somewhere in the task: its title, text, people, links, email subject or tags. */
export function matches(task: Task, query: string, names: Names) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [
    task.title,
    task.notes,
    task.category,
    task.assignedTo?.name,
    task.emailSubject,
    vendorOf(task)?.name,
    ...extraLinksOf(task).map(link => link.name),
    ...linkIdsOf(task).map(id => names.links.get(id)?.name),
    ...(task.tags || []),
  ]
    .join(' ')
    .toLowerCase();
  return words.every(word => text.includes(word));
}

/** One-click narrowing of whatever list is showing. */
export const FOCUS: {key: FocusKey; label: string; test: (task: Task) => boolean; tone: 'danger' | 'info' | 'plain' | 'warn'}[] = [
  {key: 'overdue', label: 'Overdue', test: t => (daysUntil(t.dueDate) ?? 1) < 0, tone: 'danger'},
  {key: 'today', label: 'Due today', test: t => daysUntil(t.dueDate) === 0, tone: 'warn'},
  {
    key: 'week',
    label: 'Next 7 days',
    test: t => {
      const days = daysUntil(t.dueDate);
      return days !== null && days > 0 && days <= 7;
    },
    tone: 'info',
  },
  {key: 'high', label: 'High priority', test: t => t.priority === 'High', tone: 'danger'},
  {key: 'nodate', label: 'No date', test: t => !t.dueDate, tone: 'plain'},
  {key: 'files', label: 'Has files', test: t => !!t.attachments?.length, tone: 'plain'},
];

const time = (value?: string | null) => (value ? new Date(value).getTime() : 0);
const COMPARE: Record<SortKey, (a: Task, b: Task) => number> = {
  due: (a, b) => (a.dueDate ? (b.dueDate ? time(a.dueDate) - time(b.dueDate) : -1) : b.dueDate ? 1 : smartCompare(a, b)),
  newest: (a, b) => time(b.createdAt) - time(a.createdAt),
  oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
  priority: (a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight || smartCompare(a, b),
  smart: smartCompare,
  title: (a, b) => a.title.localeCompare(b.title, undefined, {numeric: true, sensitivity: 'base'}),
  updated: (a, b) => time(b.updatedAt) - time(a.updatedAt),
};
/** Completed and Archive read best newest first, unless another order was chosen. */
export function sortTasks(tasks: Task[], sort: SortKey, scope: Scope) {
  const isUsual = sort === 'smart' && scope.kind === 'smart';
  if (isUsual && scope.key === 'done') return [...tasks].sort((a, b) => completedTime(b) - completedTime(a));
  if (isUsual && scope.key === 'archive') return [...tasks].sort(COMPARE.updated);
  return [...tasks].sort(COMPARE[sort]);
}

// ─── Groups ──────────────────────────────────────────────────────────────────

/** Names of everything a task can belong to. */
export type Names = {groups: Map<string, string>; links: Map<string, {kind: VendorOption['kind']; name: string; notebookId?: string}>};
export const namesFrom = (links: VendorOption[] | null, groups: TaskGroupOption[] | null): Names => ({
  groups: new Map((groups || []).map(g => [g._id, g.name])),
  links: new Map((links || []).map(v => [v._id, {kind: v.kind, name: v.name, notebookId: v.categoryId}])),
});

/** What a task belongs to: "v:…" a project, vendor or person; "g:…" one of your groups; or "none". */
export function groupKeyOf(task: Task, names: Names) {
  const link = vendorIdOf(task);
  if (link) return `v:${link}`;
  return task.taskGroupId && names.groups.has(task.taskGroupId) ? `g:${task.taskGroupId}` : 'none';
}
/** A group's name and kind. A link the list doesn't know yet has the name saved with the task. */
export function groupOf(key: string, names: Names, savedName?: string): Group {
  const id = key.slice(2);
  if (key.startsWith('v:')) {
    const link = names.links.get(id);
    return {key, kind: link?.kind || 'vendor', label: link?.name || savedName || 'Linked'};
  }
  if (key.startsWith('g:')) return {key, kind: 'mine', label: names.groups.get(id) || 'Group'};
  return {key: 'none', kind: 'none', label: 'No group'};
}
const byKindAndName = (a: Group, b: Group) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.label.localeCompare(b.label);

/** The projects, vendors and people with open tasks, and all of your own groups. */
export function groupsOf(tasks: Task[], names: Names): Group[] {
  const groups = new Map<string, Group>();
  tasks.forEach(task => {
    const key = groupKeyOf(task, names);
    if (key !== 'none' && !groups.has(key) && isOpenTask(task)) groups.set(key, groupOf(key, names, vendorOf(task)?.name));
  });
  names.groups.forEach((_, id) => groups.set(`g:${id}`, groupOf(`g:${id}`, names)));
  return Array.from(groups.values()).sort(byKindAndName);
}

/** The heading a task is under. */
export function laneKeyOf(by: BoardBy | GroupBy, task: Task, names: Names): string {
  if (by === 'project') return groupKeyOf(task, names);
  if (by === 'category') return bucketOf(task);
  if (by === 'priority') return task.priority || 'None';
  if (by === 'status') return statusOf(task);
  return by === 'due' ? dueGroupOf(task) : 'all';
}
function headingOf(by: BoardBy | GroupBy, key: string, names: Names, savedName?: string): Omit<Lane, 'tasks'> {
  if (by === 'project') return groupOf(key, names, savedName);
  if (by === 'category') return {color: categoryOf(key)?.color, key, kind: 'category', label: categoryOf(key)?.label || 'Category'};
  if (by === 'priority') return {key, kind: 'priority', label: key === 'None' ? 'No priority' : `${key} priority`};
  if (by === 'status') return {key, kind: 'status', label: STATUS_LANES.find(s => s.key === key)!.label};
  if (by === 'due') return {key, kind: 'due', label: DUE_GROUPS.find(g => g.key === key)!.label};
  return {key, kind: 'none', label: ''};
}

/** Tasks under their headings, in order. A board also asks for the headings with nothing under them. */
export function lanesFor(by: BoardBy | GroupBy, tasks: Task[], names: Names, withEmpty = false, groups: Group[] = []): Lane[] {
  const lanes = new Map<string, Lane>();
  const order = by === 'category' ? TASK_BUCKETS.map(c => c.key) : by === 'status' ? STATUS_LANES.map(s => s.key) : by === 'priority' ? PRIORITIES : by === 'due' ? DUE_GROUPS.map(g => g.key) : [];
  if (withEmpty) {
    if (by === 'project') [...groups, groupOf('none', names)].forEach(group => lanes.set(group.key, {...group, tasks: []}));
    else order.forEach(key => lanes.set(key, {...headingOf(by, key, names), tasks: []}));
  }
  tasks.forEach(task => {
    const key = laneKeyOf(by, task, names);
    const lane = lanes.get(key);
    if (lane) lane.tasks.push(task);
    else lanes.set(key, {...headingOf(by, key, names, vendorOf(task)?.name), tasks: [task]});
  });
  const all = Array.from(lanes.values());
  return by === 'project' ? all.sort(byKindAndName) : all.sort((a, b) => (order as string[]).indexOf(a.key) - (order as string[]).indexOf(b.key));
}

/** What to save to put a task under a heading; null where that has no meaning (a due date, no grouping). */
export function patchFor(by: BoardBy | GroupBy, key: string): Partial<Task> | null {
  if (by === 'project') return {taskGroupId: key.startsWith('g:') ? key.slice(2) : null, vendorSectionId: key.startsWith('v:') ? key.slice(2) : null};
  if (by === 'category') return {bucket: key};
  if (by === 'priority') return {priority: key as Task['priority']};
  if (by === 'status') return {isCompleted: key === 'done', status: key};
  return null;
}

// ─── Columns of the list ─────────────────────────────────────────────────────

/**
 * 0 columns = "Mine | Linked"; 1 to 4 = your own columns. `cols`: where each group sits;
 * `moved`: the groups you placed yourself (the rest follow their home column).
 */
export type ColumnLayout = {cols: Partial<Record<GroupBy, string[][]>>; count: number; moved?: Partial<Record<GroupBy, string[]>>};
export type Side = 'all' | 'linked' | 'mine';
export type Column = {lanes: Lane[]; side: Side; title: string};
export const LAYOUTS: {count: number; hint: string; label: string}[] = [
  {count: 0, hint: 'Your own tasks on the left; tasks linked to a project, vendor or person on the right.', label: 'Mine | Linked'},
  {count: 1, hint: 'Everything in one column.', label: '1'},
  {count: 2, hint: 'Your own tasks, then everything linked.', label: '2'},
  {count: 3, hint: 'Your own tasks, projects, then vendors and people.', label: '3'},
  {count: 4, hint: 'Your own tasks, projects, vendors, people.', label: '4'},
];
/** Remembered per list, grouping and side, so a folded group stays folded. */
export const foldKey = (scope: Scope, by: GroupBy, side: Side, key: string) => `${scopeId(scope)}|${by}|${side}|${key}`;

/** Where a group goes until you move it. */
function homeColumn(kind: LaneKind, count: number) {
  if (kind === 'mine' || kind === 'none') return 0;
  if (count === 2 || kind === 'project') return 1;
  return count === 4 && kind === 'person' ? 3 : 2;
}
function arrange(by: GroupBy, lanes: Lane[], count: number, placed: string[][] = []) {
  const columns: Lane[][] = Array.from({length: count}, () => []);
  const waiting = new Map(lanes.map(lane => [lane.key, lane]));
  placed.forEach((keys, i) =>
    keys.forEach(key => {
      const lane = waiting.get(key);
      if (!lane) return;
      columns[Math.min(i, count - 1)].push(lane);
      waiting.delete(key);
    }),
  );
  const size = (column: Lane[]) => column.reduce((sum, lane) => sum + lane.tasks.length + 2, 0);
  waiting.forEach(lane => {
    const shortest = columns.reduce((best, column, i) => (size(column) < size(columns[best]) ? i : best), 0);
    columns[count === 1 ? 0 : by === 'project' ? homeColumn(lane.kind, count) : shortest].push(lane);
  });
  return columns;
}

/** "My tasks", "Projects & vendors": what a column holds, when it's grouped by project. */
export function columnTitle(lanes: Lane[]) {
  const names = ['My tasks', 'Projects', 'Vendors', 'People'];
  const of: Partial<Record<LaneKind, string>> = {mine: names[0], none: names[0], person: names[3], project: names[1], vendor: names[2]};
  const found = names.filter(name => lanes.some(lane => of[lane.kind] === name));
  if (found.length === 3 && found[0] !== names[0]) return 'Vendors, projects & people';
  if (!found.length || found.length > 2) return '';
  return found.length === 1 ? found[0] : `${found[0]} & ${found[1].toLowerCase()}`;
}

/** The columns of the list. `canSplit`: false inside one project, where everything is linked or nothing is. */
export function columnsFor(by: GroupBy, lanes: Lane[], layout: ColumnLayout, canSplit: boolean, tasks?: Task[], names?: Names): Column[] {
  if (layout.count) return arrange(by, lanes, layout.count, layout.cols[by]).map(column => ({lanes: column, side: 'all', title: by === 'project' ? columnTitle(column) : ''}));
  if (!canSplit) return [{lanes, side: 'all', title: ''}];
  const isMine = (lane: Lane) => lane.kind === 'mine' || lane.kind === 'none';
  // By project every group is on one side; any other heading can have tasks on both
  const [mine, linked] =
    by === 'project' || !tasks || !names
      ? [lanes.filter(isMine), lanes.filter(lane => !isMine(lane))]
      : [lanesFor(by, tasks.filter(t => !vendorIdOf(t)), names), lanesFor(by, tasks.filter(t => !!vendorIdOf(t)), names)];
  return [
    {lanes: mine, side: 'mine', title: 'My tasks'},
    {lanes: linked, side: 'linked', title: 'Vendors, projects & people'},
  ];
}

/** Puts a group in a column, above `before` or at the end. Groups not showing right now keep their place. */
export function moveLane(layout: ColumnLayout, by: GroupBy, lanes: Lane[], key: string, to: number, before: string | null): ColumnLayout {
  if (before === key) return layout;
  // The first move out of "Mine | Linked" makes two columns of your own
  const count = layout.count || 2;
  const saved = layout.count ? layout.cols[by] || [] : [];
  const next = arrange(by, lanes, count, saved).map(column => column.map(lane => lane.key).filter(k => k !== key));
  const at = before ? next[to].indexOf(before) : -1;
  next[to].splice(at < 0 ? next[to].length : at, 0, key);
  saved.forEach((keys, i) =>
    keys.forEach(k => {
      if (!next.some(column => column.includes(k))) next[Math.min(i, count - 1)].push(k);
    }),
  );
  const moved = Array.from(new Set([...(layout.moved?.[by] || []), key]));
  return {cols: {...layout.cols, [by]: next}, count, moved: {...layout.moved, [by]: moved}};
}

/** Another number of columns: the groups you moved keep their place, the rest go to their home column. */
export function withCount(layout: ColumnLayout, count: number): ColumnLayout {
  const cols: ColumnLayout['cols'] = {};
  (Object.keys(layout.cols) as GroupBy[]).forEach(by => {
    const kept = layout.moved?.[by] || [];
    if (kept.length) cols[by] = (layout.cols[by] || []).map(column => column.filter(key => kept.includes(key)));
  });
  return {cols, count, moved: layout.moved};
}

// ─── Remembered in this browser ──────────────────────────────────────────────

export function read<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : (JSON.parse(saved) as T);
  } catch {
    return fallback;
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}
