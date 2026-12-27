import {notify} from './feedback';
import {type Keeper, lookAfter} from './unsaved';

/** As long as "Deleted, Undo" is shown. */
const UNDO_MS = 7000;

export interface Gone<T> {
  /** Where it was in the list */
  at: number;
  item: T;
}
/** A list on the screen. */
export interface List<T> {
  /** Shows them again */
  onBack: (gone: Gone<T>[]) => void;
  /** Deletes them for real. It may be called after the list was closed */
  send: (ids: string[], isLeaving: boolean) => Promise<unknown>;
}
interface Removal<T> {
  from: List<T>;
  gone: Gone<T>[];
  ids: string[];
  isBack?: boolean;
  timer: ReturnType<typeof setTimeout>;
}
export interface Removals<T> extends Keeper {
  /** Deleted here: a list that was asked for earlier can't bring it back */
  isGone: (id: string) => boolean;
  /** The list is on the screen. Returns what to call when it no longer is. */
  join: (list: List<T>) => () => void;
  /** Call it after taking them out of the list. */
  remove: (from: List<T>, gone: Gone<T>[], ids: string[], text?: string) => void;
  /** Brings it back as "Undo" does; false when it is too late for that */
  undo: (id: string) => boolean;
}

/** Puts things back where they were. */
export function putBack<T>(list: T[], gone: Gone<T>[]) {
  const all = [...list];
  for (const {at, item} of [...gone].sort((a, b) => a.at - b.at)) all.splice(at, 0, item);
  return all;
}

function createRemovals<T>(): Removals<T> {
  const dead = new Set<string>();
  const shown = new Set<List<T>>();
  const waiting = new Set<Removal<T>>();

  const bringBack = (removal: Removal<T>) => {
    const {from, gone, ids} = removal;
    removal.isBack = true;
    ids.forEach(id => dead.delete(id));
    from.onBack(gone);
    // Closed since, and opened again: that is the one to look at now
    if (!shown.has(from)) shown.forEach(list => list.onBack(gone));
  };
  const finish = (removal: Removal<T>, isLeaving = false) => {
    if (!waiting.delete(removal)) return;
    clearTimeout(removal.timer);
    removal.from.send(removal.ids, isLeaving).catch(cause => {
      bringBack(removal);
      notify(`Not deleted. ${cause instanceof Error ? cause.message : 'Try again.'}`, {tone: 'error'});
    });
  };
  const undo = (removal?: Removal<T>) => {
    if (!removal || !waiting.delete(removal)) return false;
    clearTimeout(removal.timer);
    bringBack(removal);
    return true;
  };
  return {
    isGone: id => dead.has(id),
    isSafeToLeave: () => true,
    join: list => {
      shown.add(list);
      return () => void shown.delete(list);
    },
    leave: () => waiting.forEach(removal => finish(removal, true)),
    remove: (from, gone, ids, text = 'Deleted') => {
      const removal: Removal<T> = {from, gone, ids, timer: setTimeout(() => finish(removal), UNDO_MS)};
      ids.forEach(id => dead.add(id));
      waiting.add(removal);
      const run = () => {
        if (!undo(removal) && !removal.isBack) notify('That was too late: it’s deleted.', {tone: 'error'});
      };
      notify(text, {action: {label: 'Undo', run}});
    },
    save: () => undefined,
    undo: id => undo(Array.from(waiting).find(removal => removal.ids.includes(id))),
  };
}

const lists = new Map<string, Removals<never>>();
/** What was deleted from the list with this name. It outlives the list, so "Undo" still works after a window was closed or another page opened. */
export function listCalled<T>(name: string): Removals<T> {
  const known = lists.get(name) as Removals<T> | undefined;
  if (known) return known;
  const made = createRemovals<T>();
  lists.set(name, made as unknown as Removals<never>);
  lookAfter(lists);
  return made;
}
