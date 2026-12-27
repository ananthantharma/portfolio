'use client';
import {useCallback, useEffect, useRef} from 'react';

import {notify} from './feedback';

/** As long as "Deleted, Undo" is shown. */
const UNDO_MS = 7000;

export interface Gone<T> {
  /** Where it was in the list */
  at: number;
  item: T;
}
interface Removal<T> {
  gone: Gone<T>[];
  ids: string[];
  timer: ReturnType<typeof setTimeout>;
}

/** Puts things back where they were. */
export function putBack<T>(list: T[], gone: Gone<T>[]) {
  const all = [...list];
  for (const {at, item} of [...gone].sort((a, b) => a.at - b.at)) all.splice(at, 0, item);
  return all;
}

/**
 * Deleting without a question: it leaves the list at once and "Undo" brings it back for a few seconds.
 * Only then, or when the page is left, is it deleted for real.
 */
export function useRemoval<T>({onBack, send}: {onBack: (gone: Gone<T>[]) => void; send: (ids: string[], isLeaving: boolean) => Promise<unknown>}) {
  const latest = useRef({onBack, send});
  latest.current = {onBack, send};
  const waiting = useRef(new Set<Removal<T>>());
  // Everything deleted here: a list that was asked for earlier can't bring it back
  const dead = useRef(new Set<string>());

  const bringBack = useCallback((removal: Removal<T>) => {
    removal.ids.forEach(id => dead.current.delete(id));
    latest.current.onBack(removal.gone);
  }, []);
  const finish = useCallback(
    (removal: Removal<T>, isLeaving = false) => {
      if (!waiting.current.delete(removal)) return;
      clearTimeout(removal.timer);
      latest.current.send(removal.ids, isLeaving).catch(cause => {
        bringBack(removal);
        notify(`Not deleted. ${cause instanceof Error ? cause.message : 'Try again.'}`, {tone: 'error'});
      });
    },
    [bringBack],
  );
  useEffect(() => {
    const all = waiting.current;
    const leave = () => all.forEach(removal => finish(removal, true));
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [finish]);

  /** Call it after taking them out of the list. */
  const remove = useCallback(
    (gone: Gone<T>[], ids: string[], text = 'Deleted') => {
      const removal: Removal<T> = {gone, ids, timer: setTimeout(() => finish(removal), UNDO_MS)};
      ids.forEach(id => dead.current.add(id));
      waiting.current.add(removal);
      notify(text, {
        action: {
          label: 'Undo',
          run: () => {
            if (!waiting.current.delete(removal)) return;
            clearTimeout(removal.timer);
            bringBack(removal);
          },
        },
      });
    },
    [bringBack, finish],
  );
  const isGone = useCallback((id: string) => dead.current.has(id), []);
  return {isGone, remove};
}
