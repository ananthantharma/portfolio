'use client';
import {useMemo, useRef, useState} from 'react';

import type {Capture} from './captures';
import {findRow, isNested, keyOf, type Row, rowsOf, type Sort, type SortBy} from './tree';
import {read, write} from './useScrollCapture';

const SORT_KEY = 'SCROLL_CAPTURES_SORT';
const NONE: Capture[] = [];

function readSort(): Sort {
  try {
    const was = JSON.parse(read(SORT_KEY) || '') as Sort;
    if (['date', 'name', 'size'].includes(was.by)) return {by: was.by, isUp: !!was.isUp};
  } catch {
    // nothing kept
  }
  return {by: 'date', isUp: false};
}
const change = (set: ReadonlySet<string>, id: string, isIn: boolean) => {
  const next = new Set(set);
  if (isIn) next.add(id);
  else next.delete(id);
  return next;
};

/** What of the list is shown: search, order, open folders, the line that is chosen, and the ticked ones. */
export function useTree(list: Capture[] | null) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(readSort);
  // Until one is picked, the newest is shown (also when a newer one arrives), with its folder open
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string> | null>(null);
  // A search opens every folder to show what it found, except those closed by hand since
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const lines = useRef<HTMLDivElement>(null);

  const all = list || NONE;
  const newest = all[0];
  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const isSearching = words.length > 0;
  const open = useMemo(() => opened || new Set(newest ? [newest.id] : []), [newest, opened]);
  const rows = useMemo(
    () => rowsOf(all, {isOpen: id => (isSearching ? !shut.has(id) : open.has(id)), sort, words}),
    [all, isSearching, open, shut, sort, words],
  );
  /** One in a closed folder gives way to the folder, one that isn't found to the first that is. */
  const current = useMemo(() => {
    const shown = (key: string | null) => rows.find(row => row.key === key);
    const want = findRow(all, picked);
    return shown(picked) || (want && shown(keyOf(want.capture))) || (!isSearching && newest && shown(keyOf(newest))) || rows[0] || null;
  }, [all, isSearching, newest, picked, rows]);
  const chosen = useMemo(() => [...checked].map(key => findRow(all, key)).filter((row): row is Row => !!row), [all, checked]);

  const lineOf = (key: string) => lines.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  const placeOf = (key?: string) => rows.findIndex(row => row.key === key);
  const pick = (key: string) => {
    setPicked(key);
    requestAnimationFrame(() => lineOf(key)?.scrollIntoView({block: 'nearest'}));
  };
  return {
    check: (key: string) => setChecked(change(checked, key, !checked.has(key))),
    /** Whole captures: what is in a folder goes with it */
    checkAll: () => setChecked(new Set(rows.filter(row => !isNested(row)).map(row => row.key))),
    /** From the chosen line to this one */
    checkTo: (key: string) => {
      const [from, to] = [placeOf(current?.key), placeOf(key)].sort((a, b) => a - b);
      setChecked(new Set([...checked, ...rows.slice(Math.max(0, from), to + 1).map(row => row.key)]));
    },
    checked,
    chosen,
    clearChecks: () => setChecked(new Set()),
    current,
    find: (key: string) => rows.find(row => row.key === key) || findRow(all, key),
    fold: (row: Row, isOpen = !row.isOpen) => {
      if (row.file) return;
      if (isSearching) setShut(change(shut, row.capture.id, !isOpen));
      else setOpened(change(open, row.capture.id, isOpen));
    },
    foldAll: (isOpen: boolean) => {
      const ids = new Set(all.map(c => c.id));
      if (isSearching) setShut(isOpen ? new Set() : ids);
      else setOpened(isOpen ? ids : new Set());
    },
    lines,
    /** Before some are taken away: the one after them is chosen next, else the one before. */
    makeWay: (going: Row[]) => {
      const keys = new Set(going.map(row => row.key));
      const isGoing = (row: Row) => keys.has(row.key) || keys.has(keyOf(row.capture));
      const i = placeOf(current?.key);
      const next = [...rows.slice(i + 1), ...rows.slice(0, Math.max(0, i)).reverse()].find(row => !isGoing(row));
      if (current && isGoing(current)) setPicked(next?.key || null);
      setChecked(new Set([...checked].filter(key => !keys.has(key))));
    },
    /** On this computer a new name is a new place, and so another key. */
    moved: (row: Row, id: string) => {
      const key = `${row.file ? 'f' : 'c'}:${id}`;
      if (key === row.key) return;
      setPicked(now => (now === row.key ? key : now));
      if (!row.file) setOpened(now => now && new Set([...now].map(each => (each === row.capture.id ? id : each))));
    },
    pick,
    query,
    /** For another place: from the start, but still looking for the same */
    reset: () => {
      setPicked(null);
      setOpened(null);
      setShut(new Set());
      setChecked(new Set());
    },
    rows,
    search: (text: string) => {
      setQuery(text);
      setShut(new Set());
    },
    sort,
    sortBy: (by: SortBy) => {
      const next = {by, isUp: sort.by === by ? !sort.isUp : by === 'name'};
      setSort(next);
      write(SORT_KEY, JSON.stringify(next));
    },
    /** Up or down. The keyboard goes along, except when it is `inField`. */
    step: (by: number, inField: boolean) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, placeOf(current?.key) + by))];
      if (!next) return;
      pick(next.key);
      if (!inField) lineOf(next.key)?.querySelector<HTMLElement>('[data-main]')?.focus({preventScroll: true});
    },
  };
}
export type Tree = ReturnType<typeof useTree>;
