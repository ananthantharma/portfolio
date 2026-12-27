'use client';
import {useCallback, useDeferredValue, useMemo, useRef, useState} from 'react';

import {notify} from '../../Notes/shell/feedback';
import {api} from '../api';
import {addFromLine, saveTaskChanges, undoCompletion} from '../taskActions';
import {useTaskCategories, useTaskGroups, useVendorOptions} from '../TaskExtras';
import {useTaskCollection} from '../TaskProvider';
import {bucketOf, categoryOf, defaultBucket, statusOf, Task, TaskBucket} from '../types';
import {
  asScope,
  BoardBy,
  ColumnLayout,
  columnsFor,
  FOCUS,
  FocusKey,
  foldKey,
  Group,
  GROUP_BY,
  GroupBy,
  groupKeyOf,
  groupOf,
  groupsOf,
  isDoneScope,
  isDueNow,
  isInScope,
  isOpenTask,
  laneKeyOf,
  lanesFor,
  matches,
  Mode,
  moveLane,
  namesFrom,
  patchFor,
  read,
  Scope,
  scopeId,
  Side,
  SMART,
  SortKey,
  SORTS,
  sortTasks,
  withCount,
  write,
} from './model';

export type CategoryTab = TaskBucket | 'all';
type Shown = {boardBy: BoardBy; mode: Mode; scope: Scope};

const KEYS = {
  category: 'TASKS_CATEGORY_TAB',
  checklists: 'TASKS_EXPANDED',
  columns: 'TASKS_LIST_COLUMNS_V1',
  folded: 'TASKS_COLLAPSED_V1',
  groupings: 'TASKS_WINDOW_GROUPBY_V2',
  shown: 'TASKS_TAB_VIEW',
  sort: 'TASKS_SORT',
};
const ONE_COLUMN: ColumnLayout = {cols: {}, count: 1};
const add = <T>(list: T[], items: T[]) => Array.from(new Set([...list, ...items]));

/** A setting that stays as you left it in this browser. */
export function useSaved<T>(key: string, usual: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => read(key, usual));
  const save = useCallback(
    (next: T) => {
      setValue(next);
      write(key, next);
    },
    [key],
  );
  return [value, save];
}

/**
 * Everything the Tasks view knows: which tasks show, how they are grouped, and what can be done with them.
 * `isTab`: the Tasks view of the notes page, which comes back as you left it; the pop-out always opens
 * all tasks as a board. While the view is hidden (`isActive` false) it doesn't work anything out.
 */
export function useTasksView({isActive, isPhone, isTab}: {isActive: boolean; isPhone: boolean; isTab: boolean}) {
  const {busy, drafts, error, loading, loadOlderDone, olderDone, refresh, run, tasks: latestTasks} = useTaskCollection();
  const held = useRef(latestTasks);
  if (isActive) held.current = latestTasks;
  const tasks = held.current;

  const links = useVendorOptions();
  const myGroups = useTaskGroups();
  // A live list: the tasks are sorted into categories again when it loads or changes
  const categories = useTaskCategories();
  const names = useMemo(() => namesFrom(links, myGroups), [links, myGroups]);

  // ─── What to show, as you left it ───
  const [{boardBy, mode, scope}, setShown] = useState<Shown>(() => {
    const saved = isTab ? read<Partial<Shown>>(KEYS.shown, {}) : {};
    return {boardBy: saved.boardBy || 'project', mode: saved.mode || (isTab ? 'list' : 'board'), scope: asScope(saved.scope)};
  });
  const show = useCallback(
    (change: Partial<Shown>) =>
      setShown(now => {
        const next = {...now, ...change};
        if (isTab) write(KEYS.shown, next);
        return next;
      }),
    [isTab],
  );
  const [savedCategory, setCategory] = useSaved<CategoryTab>(KEYS.category, 'work');
  const category = savedCategory === 'all' || categoryOf(savedCategory) ? savedCategory : defaultBucket();
  const [savedSort, setSort] = useSaved<SortKey>(KEYS.sort, 'smart');
  const sort = SORTS.some(s => s.key === savedSort) ? savedSort : 'smart';
  const [groupings, setGroupings] = useSaved<Record<string, GroupBy>>(KEYS.groupings, {});
  const [folded, setFolded] = useSaved<string[]>(KEYS.folded, []);
  const [openChecklists, setOpenChecklists] = useSaved<string[]>(KEYS.checklists, []);
  const [savedLayout, setLayout] = useSaved<ColumnLayout>(KEYS.columns, {cols: {}, count: 0});
  const layout = isPhone ? ONE_COLUMN : savedLayout;
  const [focus, setFocus] = useState<FocusKey | null>(null);
  const [typed, setTyped] = useState('');
  // The field answers at once; the list follows
  const query = useDeferredValue(typed);

  const isDone = isDoneScope(scope);
  const chosen = groupings[scopeId(scope)];
  const groupBy: GroupBy = GROUP_BY.some(g => g.key === chosen) ? chosen : isDone ? 'none' : scope.kind === 'group' ? 'category' : 'project';

  // ─── The tasks ───
  const live = useMemo(() => tasks.filter(task => !task.isTemplate), [tasks]);
  const groups = useMemo(() => {
    const all = groupsOf(live, names);
    // The open one stays in the list after its last task is done
    return scope.kind === 'smart' || all.some(g => g.key === scope.key) ? all : [...all, groupOf(scope.key, names)];
  }, [live, names, scope]);
  const {counts, inTab} = useMemo(() => {
    const found: Record<string, number> = {};
    const count = (key: string) => (found[key] = (found[key] || 0) + 1);
    const inside = live.filter(task => {
      const isInside = category === 'all' || bucketOf(task) === category;
      if (!isOpenTask(task)) return isInside;
      count(`category:${bucketOf(task)}`);
      count('category:all');
      if (!isInside) return false;
      count('smart:open');
      if (isDueNow(task)) count('smart:today');
      if (task.assignedTo?.name) count('smart:waiting');
      count(`group:${groupKeyOf(task, names)}`);
      return true;
    });
    return {counts: found, inTab: inside};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- categories: bucketOf reads the live list
  }, [live, names, category, categories]);
  // Before a quick filter narrows it: the filters count from this
  const inView = useMemo(() => inTab.filter(task => isInScope(task, scope, names) && matches(task, query, names)), [inTab, names, query, scope]);
  const focusCounts = useMemo(() => FOCUS.map(f => ({...f, count: isDone ? 0 : inView.filter(f.test).length})).filter(f => f.count), [inView, isDone]);
  // A quick filter with nothing left in it lets go
  const narrowed = focusCounts.find(f => f.key === focus);
  const visible = useMemo(() => sortTasks(narrowed ? inView.filter(narrowed.test) : inView, sort, scope), [inView, narrowed, scope, sort]);

  const lanes = useMemo(
    () => (mode === 'list' ? lanesFor(groupBy, visible, names) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- categories: their names and order are read from the live list
    [categories, groupBy, mode, names, visible],
  );
  const columns = useMemo(
    () => (mode === 'list' ? columnsFor(groupBy, lanes, layout, scope.kind === 'smart', visible, names) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [categories, groupBy, lanes, layout, mode, names, scope, visible],
  );
  const board = useMemo(() => {
    if (mode !== 'board') return [];
    // The Done column needs what is done; the other boards show what the list would
    const shown = boardBy !== 'status' || isDone ? visible : sortTasks(inTab.filter(t => !t.isArchived && (scope.kind === 'smart' || groupKeyOf(t, names) === scope.key) && matches(t, query, names)), sort, scope);
    return lanesFor(boardBy, shown, names, true, groups).filter(lane => (boardBy === 'category' ? category === 'all' || lane.key === category : boardBy !== 'project' || scope.kind === 'smart' || lane.key === scope.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [boardBy, categories, category, groups, inTab, isDone, mode, names, query, scope, sort, visible]);

  // ─── Folding ───
  const boardFold = (key: string) => `board|${boardBy}|${key}`;
  const listFold = (side: Side, key: string) => foldKey(scope, groupBy, side, key);
  const foldable = mode === 'board' ? board.map(lane => boardFold(lane.key)) : columns.flatMap(c => c.lanes.filter(lane => lane.label).map(lane => listFold(c.side, lane.key)));
  const isAllFolded = foldable.length > 0 && foldable.every(key => folded.includes(key));

  // ─── What can be done. These never change, so a task's row is only drawn again when its task does ───
  const execute = async (key: string, action: () => Promise<unknown>) => {
    try {
      await run(key, action);
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That wasn’t saved. Try again.', {tone: 'error'});
      return false;
    }
  };
  const setStatus = (task: Task, status: string) => {
    if (statusOf(task) === status) return;
    void execute(task._id, async () => {
      const result = await saveTaskChanges(task, {isCompleted: status === 'done', status});
      if (result.warning) return notify(result.warning, {tone: 'error'});
      if (status !== 'done') return notify(status === 'todo' ? 'Task reopened' : 'Marked as in progress');
      notify('Task completed', {action: {label: 'Undo', run: () => void execute(task._id, () => undoCompletion(task, result.created?._id))}});
    });
  };
  const place = (by: BoardBy | GroupBy, key: string): Partial<Task> => (isDone ? {} : patchFor(by, key) || {});
  const newDefaults: Partial<Task> = {bucket: category === 'all' ? defaultBucket() : category, ...(scope.kind === 'group' ? place('project', scope.key) : {})};
  const work = {
    addLine: (line: string, fields: Partial<Task>, where: string) => execute(`quick-${Date.now()}`, async () => notify(await addFromLine(line, {...newDefaults, ...fields}, where, true))),
    drop: (id: string, by: BoardBy | GroupBy, group: Group) => {
      const task = tasks.find(t => t._id === id);
      const patch = patchFor(by, group.key);
      if (!task || !patch || laneKeyOf(by, task, names) === group.key) return;
      if (by === 'status') return setStatus(task, group.key);
      void execute(id, async () => {
        await api.change(task, patch);
        notify(by === 'priority' ? group.label : group.key === 'none' ? 'Taken out of its group' : `Moved to ${group.label}`);
      });
    },
    foldAll: () => setFolded(isAllFolded ? folded.filter(key => !foldable.includes(key)) : add(folded, foldable)),
    loadOlder: () => void execute('older-done', loadOlderDone),
    move: (key: string, to: number, before: string | null) => setLayout(moveLane(savedLayout, groupBy, lanes, key, to, before)),
    // Only the newest are kept, so the list can't grow forever
    setChecklists: (open: boolean) => setOpenChecklists(open ? add(openChecklists, visible.map(t => t._id)).slice(-300) : openChecklists.filter(id => !visible.some(t => t._id === id))),
    toggle: (task: Task) => setStatus(task, statusOf(task) === 'done' ? 'todo' : 'done'),
    toggleChecklist: (id: string) => setOpenChecklists(openChecklists.includes(id) ? openChecklists.filter(x => x !== id) : [...openChecklists, id].slice(-300)),
    toggleFold: (key: string) => setFolded(folded.includes(key) ? folded.filter(x => x !== key) : [...folded, key]),
  };
  const latest = useRef(work);
  latest.current = work;
  const actions = useMemo(
    () => ({
      addLine: (...a: Parameters<typeof work.addLine>) => latest.current.addLine(...a),
      drop: (...a: Parameters<typeof work.drop>) => latest.current.drop(...a),
      foldAll: () => latest.current.foldAll(),
      loadOlder: () => latest.current.loadOlder(),
      move: (...a: Parameters<typeof work.move>) => latest.current.move(...a),
      setChecklists: (open: boolean) => latest.current.setChecklists(open),
      toggle: (task: Task) => latest.current.toggle(task),
      toggleChecklist: (id: string) => latest.current.toggleChecklist(id),
      toggleFold: (key: string) => latest.current.toggleFold(key),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `work` is only used for its types
    [],
  );
  const setScope = useCallback((next: Scope) => show({scope: next}), [show]);
  // The line at the top. In "Today" a task without a date is for today, or it would vanish from the list
  const isToday = scope.kind === 'smart' && scope.key === 'today';
  const title = scope.kind === 'smart' ? (SMART.find(s => s.key === scope.key) || SMART[0]).label : groupOf(scope.key, names).label;
  const where = scope.kind === 'group' ? title : category === 'all' ? 'your tasks' : categoryOf(category)?.label || 'your tasks';
  const addHere = useCallback(
    (line: string) => latest.current.addLine(line, isToday ? {dueDate: new Date(new Date().setHours(17, 0, 0, 0)).toISOString()} : {}, where),
    [isToday, where],
  );

  return {
    actions,
    addHere,
    board,
    boardBy,
    boardFold,
    busy,
    canFold: foldable.length > 1,
    categories,
    category,
    columns,
    counts,
    drafts,
    error,
    focusCounts,
    folded,
    groupBy,
    groups,
    isAllFolded,
    isDone,
    isLoading: loading && !tasks.length,
    layout,
    listFold,
    mode,
    names,
    narrowed: narrowed?.key || null,
    newDefaults,
    olderDone: scope.kind === 'smart' && scope.key === 'done' && !olderDone.loaded ? olderDone.hidden : 0,
    openChecklists,
    place,
    query,
    refresh,
    scope,
    setBoardBy: (by: BoardBy) => show({boardBy: by}),
    setCategory,
    setColumnCount: (count: number) => setLayout(withCount(savedLayout, count)),
    setFocus,
    setGroupBy: (by: GroupBy) => setGroupings({...groupings, [scopeId(scope)]: by}),
    setMode: (next: Mode) => show({mode: next}),
    setScope,
    setSort,
    setTyped,
    shownCount: mode === 'board' ? board.reduce((sum, lane) => sum + lane.tasks.length, 0) : visible.length,
    sort,
    tasks,
    title,
    typed,
  };
}
export type TasksView = ReturnType<typeof useTasksView>;
