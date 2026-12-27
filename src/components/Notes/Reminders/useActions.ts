'use client';
import {useCallback, useEffect, useMemo, useRef} from 'react';

import {api, subscribeTasks, withOrder} from '../../Tasks/api';
import {saveTaskChanges} from '../../Tasks/taskActions';
import type {Task} from '../../Tasks/types';
import {notify} from '../shell/feedback';
import {putBack, useRemoval} from '../shell/useRemoval';
import {useStable} from '../shell/useStable';
import {useKept} from './kept';
import {byPlace, dueDay, dueOf, isDone, isUnfolded, isWaitingLane, type LaneId, laneOf, nextColour, noteOf, plusDays, type Waiting} from './model';

export type Patch = Partial<Omit<Task, 'dueDate'>> & {dueDate?: string | null};
export type Put = (change: (all: Task[]) => Task[]) => void;

/** What went wrong, as a sentence. */
export const wordsOf = (cause: unknown) => {
  const words = cause instanceof TypeError ? 'You seem to be offline. Try again.' : cause instanceof Error && cause.message ? cause.message : 'Try again.';
  return /[.!?]$/.test(words) ? words : `${words}.`;
};
const sayFailed = (what: string, cause: unknown) => notify(`${what} ${wordsOf(cause)}`, {tone: 'error'});

const NO_STARS: string[] = [];
const NONE_UNFOLDED: string[] = [];
const NONE_WAITING: Waiting = {};
/** Asking for a hundred changes at once would hold up everything else. */
const AT_ONCE = 5;

/**
 * Everything that can be done with reminders, on a list that is kept somewhere: in the window, or on the
 * page that shows the board. A change shows at once and goes back when the server refuses it.
 */
export function useActions({items, name, onReload, put}: {items: Task[]; name: string; onReload: () => void; put: Put}) {
  const now = useRef(items);
  now.current = items;
  const [starred, setStarred] = useKept('todo_starred_ids', NO_STARS);
  const [unfoldedIds, setUnfolded] = useKept('REMINDERS_UNFOLDED_V1', NONE_UNFOLDED);
  const unfolded = useMemo(() => new Set(unfoldedIds), [unfoldedIds]);
  // The server knows "to do", "in progress" and "done". A card in one of the two waiting columns is saved as
  // "in progress"; which of them it lies in is kept here
  const [waiting, setWaiting] = useKept('REMINDERS_WAITING_V1', NONE_WAITING);

  // ─── Changes on their way ──────────────────────────────────────────────────
  // The answer to an earlier change must not take back a later one that is still being saved
  const onTheWay = useRef(new Map<string, Patch[]>());
  const withLater = useCallback((task: Task) => Object.assign({}, task, ...(onTheWay.current.get(task._id) || [])) as Task, []);
  const {isGone, remove: removeSoon} = useRemoval<Task>(name, {
    onBack: gone => put(all => putBack(all, gone)),
    send: (ids, isLeaving) => Promise.all(ids.map(id => (isLeaving ? fetch(`/api/todos/${id}`, {keepalive: true, method: 'DELETE'}) : api.remove(id)))),
  });

  /** What the server or another part of the page says about one. */
  const take = useCallback(
    (all: Task[], next: Task) => {
      const at = all.findIndex(task => task._id === next._id);
      const id = typeof next.sourcePageId === 'string' ? next.sourcePageId : next.sourcePageId?._id;
      // An answer names the note at most; where that note is, only the list says
      const note = id ? (at >= 0 && noteOf(all[at])?._id === id ? all[at] : all.find(task => noteOf(task)?._id === id))?.sourcePageId || next.sourcePageId : null;
      const task = withLater({...(at >= 0 ? all[at] : {}), ...next, sourcePageId: note});
      return at < 0 ? [task, ...all] : all.map((each, i) => (i === at ? task : each));
    },
    [withLater],
  );
  const reload = useRef(onReload);
  reload.current = onReload;
  useEffect(
    () =>
      subscribeTasks(change => {
        if (change.type === 'upsert') put(all => (isGone(change.task._id) ? all : take(all, change.task)));
        else if (change.type === 'remove') put(all => all.filter(task => task._id !== change.id));
        else if (change.type === 'order') put(all => withOrder(all, change.updates));
        else reload.current();
      }),
    [isGone, put, take],
  );
  /** A list that just came from the server, with what was changed since. */
  const fresh = useCallback(
    (list: Task[]) => {
      const tasks = list.filter(task => !isGone(task._id)).map(withLater);
      // What is no longer in progress has no place in a waiting column either
      const inProgress = new Set(tasks.filter(task => task.status === 'in-progress').map(task => task._id));
      setWaiting(all => (Object.keys(all).every(id => inProgress.has(id)) ? all : Object.fromEntries(Object.entries(all).filter(([id]) => inProgress.has(id)))));
      const known = new Set(tasks.map(task => task._id));
      setUnfolded(ids => (ids.every(id => known.has(id)) ? ids : ids.filter(id => known.has(id))));
      return tasks;
    },
    [isGone, setUnfolded, setWaiting, withLater],
  );

  /** Shows a change and saves it. Throws when it couldn't be saved; it is as it was then. */
  const change = async <T extends {task: Task}>(task: Task, patch: Patch, send: () => Promise<T>) => {
    const list = onTheWay.current;
    const keys = Object.keys(patch) as (keyof Task)[];
    const only = (from: Task) => Object.fromEntries(keys.map(key => [key, from[key]]));
    const settle = (from: Task) => {
      const left = (list.get(task._id) || []).filter(each => each !== patch);
      if (left.length) list.set(task._id, left);
      else list.delete(task._id);
      put(all => all.map(each => (each._id === task._id ? withLater({...each, ...only(from)}) : each)));
    };
    list.set(task._id, [...(list.get(task._id) || []), patch]);
    put(all => all.map(each => (each._id === task._id ? ({...each, ...patch} as Task) : each)));
    try {
      const answer = await send();
      // As the server has it: new steps, for one, have got their ids
      settle(answer.task);
      return answer;
    } catch (cause) {
      settle(task);
      throw cause;
    }
  };
  const save = (task: Task, patch: Patch) => change(task, patch, async () => ({task: await api.update(task._id, patch)}));
  /** Whether it was saved; if not, that has been said. */
  const trySave = async (task: Task, patch: Patch) => {
    try {
      await save(task, patch);
      return true;
    } catch (cause) {
      sayFailed(`“${task.title}” wasn’t saved.`, cause);
      return false;
    }
  };

  // ─── Done, and which column ────────────────────────────────────────────────
  const setLane = (id: string, lane: LaneId | null) =>
    setWaiting(({[id]: before, ...others}) => (lane && isWaitingLane(lane) ? {...others, [id]: lane} : before ? others : {...others}));
  const undoFinish = async (id: string, status: string, repeatId?: string) => {
    const task = now.current.find(each => each._id === id);
    if (!task) return;
    // The next turn it made goes with it
    const repeat = now.current.find(each => each._id === repeatId);
    if (repeat) put(all => all.filter(each => each !== repeat));
    try {
      await save(task, {isCompleted: false, status});
      if (repeatId) await api.remove(repeatId);
    } catch (cause) {
      if (repeat) put(all => (all.some(each => each._id === repeatId) ? all : [...all, repeat]));
      sayFailed(`“${task.title}” wasn’t reopened.`, cause);
    }
  };
  const finish = async (task: Task) => {
    const patch = {isCompleted: true, status: 'done'};
    try {
      const {created, warning} = await change(task, patch, () => saveTaskChanges(task, patch));
      if (warning) return notify(`Completed “${task.title}”, but its next turn couldn’t be made. Add it yourself.`, {tone: 'error'});
      notify(`Completed “${task.title}”`, {action: {label: 'Undo', run: () => void undoFinish(task._id, task.status || 'todo', created?._id)}});
    } catch (cause) {
      sayFailed(`“${task.title}” wasn’t saved.`, cause);
    }
  };
  const moveTo = (task: Task, lane: LaneId) => {
    if (lane === laneOf(task, waiting)) return;
    if (lane === 'done') return void finish(task);
    const before = waiting[task._id] || null;
    setLane(task._id, lane);
    const status = lane === 'todo' ? 'todo' : 'in-progress';
    // From one of the columns "in progress" to another: nothing the server needs to know
    if (task.status === status && !isDone(task)) return;
    void trySave(task, isDone(task) ? {isCompleted: false, status} : {status}).then(isSaved => !isSaved && setLane(task._id, before));
  };

  const actions = useStable({
    addDays: (task: Task, days: number) => void trySave(task, {dueDate: dueOf(plusDays(dueDay(task.dueDate), days))}),
    /** Folds or unfolds all of these */
    foldAll: async (some: Task[], folded: boolean) => {
      const ids = new Set(some.map(task => task._id));
      setUnfolded(before => [...before.filter(id => !ids.has(id)), ...(folded ? [] : ids)]);
      const left = some.filter(task => task.isMinimized !== folded);
      let failed = 0;
      const work = async () => {
        for (let task = left.shift(); task; task = left.shift()) await save(task, {isMinimized: folded}).catch(() => (failed += 1));
      };
      put(all => all.map(task => (ids.has(task._id) ? {...task, isMinimized: folded} : task)));
      await Promise.all(Array.from({length: AT_ONCE}, work));
      if (failed) notify(`${failed} of them couldn’t be ${folded ? 'folded' : 'unfolded'}. Try again.`, {tone: 'error'});
    },
    /** Puts one in the place of another in the same column. */
    moveBeside: async (id: string, otherId: string) => {
      const task = now.current.find(each => each._id === id);
      if (!task) return;
      const lane = laneOf(task, waiting);
      const list = now.current.filter(each => laneOf(each, waiting) === lane).sort(byPlace);
      const [from, to] = [list.findIndex(each => each._id === id), list.findIndex(each => each._id === otherId)];
      if (from < 0 || to < 0 || from === to) return;
      list.splice(to, 0, ...list.splice(from, 1));
      const before = now.current.map(each => ({id: each._id, order: each.order ?? 0}));
      const updates = list.map((each, order) => ({id: each._id, order}));
      put(all => withOrder(all, updates));
      try {
        await api.reorder(updates);
      } catch (cause) {
        put(all => withOrder(all, before));
        sayFailed('The new order wasn’t saved.', cause);
      }
    },
    moveTo,
    nextColour: (task: Task) => void trySave(task, {neonColor: nextColour(task)}),
    remove: (task: Task) => {
      const at = now.current.findIndex(each => each._id === task._id);
      if (at < 0) return;
      put(all => all.filter(each => each._id !== task._id));
      removeSoon([{at, item: task}], [task._id], `Deleted “${task.title}”`);
    },
    /** For a form: throws when it couldn't be saved */
    save,
    set: (task: Task, patch: Patch) => void trySave(task, patch),
    /** Done, or open again */
    toggle: (task: Task) => (isDone(task) ? moveTo(task, 'todo') : void finish(task)),
    toggleFold: (task: Task) => {
      const folded = isUnfolded(task, unfolded);
      setUnfolded(ids => (folded ? ids.filter(id => id !== task._id) : [...ids, task._id]));
      if (task.isMinimized !== folded) void trySave(task, {isMinimized: folded});
    },
    toggleStar: (task: Task) => setStarred(ids => (ids.includes(task._id) ? ids.filter(id => id !== task._id) : [...ids, task._id])),
  });
  return {actions, fresh, starred, unfolded, waiting};
}
export type Actions = ReturnType<typeof useActions>['actions'];
