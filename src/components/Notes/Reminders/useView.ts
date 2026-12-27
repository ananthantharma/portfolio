'use client';
import {useCallback, useMemo} from 'react';

import {useKept} from './kept';
import {CATEGORIES, GROUPS, PRIORITIES, SORTS, USUAL, type View, VIEW_KEY} from './model';

const NOTHING_KEPT: Partial<View> = {};
const oneOf = <T,>(value: T | undefined, known: readonly T[], usual: T) => (known.includes(value as T) ? (value as T) : usual);

/** How the list or the board was left: filters, order, groups. Kept in this browser. */
export function useView(): [View, (change: Partial<View>) => void] {
  const [kept, setKept] = useKept(VIEW_KEY, NOTHING_KEPT);
  const view = useMemo<View>(
    () => ({
      category: oneOf(kept.category, ['', '-', ...CATEGORIES], USUAL.category),
      folded: Array.isArray(kept.folded) ? kept.folded : USUAL.folded,
      group: oneOf(kept.group, GROUPS.map(g => g.id), USUAL.group),
      isTurned: !!kept.isTurned,
      layout: oneOf(kept.layout, ['board', 'list', null], USUAL.layout),
      onlyStarred: !!kept.onlyStarred,
      priority: oneOf(kept.priority, ['', ...PRIORITIES.map(p => p.id)], USUAL.priority),
      sort: oneOf(kept.sort, SORTS.map(s => s.id), USUAL.sort),
      storage: oneOf(kept.storage, ['blob', 'drive', 'local'], USUAL.storage),
    }),
    [kept],
  );
  const change = useCallback((with_: Partial<View>) => setKept(now => ({...now, ...with_})), [setKept]);
  return [view, change];
}
