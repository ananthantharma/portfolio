'use client';
import {useCallback, useEffect, useMemo, useRef} from 'react';

import {type Gone, type List, listCalled} from './removals';

export {type Gone, putBack} from './removals';

/**
 * Deleting without a question: it leaves the list at once and "Undo" brings it back for a few seconds,
 * also when the list was closed meanwhile. Only then, or when the browser is closed, is it deleted for real.
 */
export function useRemoval<T>(name: string, {onBack, send}: List<T>) {
  const list = useRef<List<T>>({onBack, send}).current;
  list.onBack = onBack;
  list.send = send;
  const removals = useMemo(() => listCalled<T>(name), [name]);
  useEffect(() => removals.join(list), [list, removals]);
  /** Call it after taking them out of the list. */
  const remove = useCallback((gone: Gone<T>[], ids: string[], text?: string) => removals.remove(list, gone, ids, text), [list, removals]);
  return {isGone: removals.isGone, remove};
}
