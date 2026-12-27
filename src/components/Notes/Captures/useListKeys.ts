'use client';
import {type RefObject, useEffect, useRef} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import {useIsOnTop} from '../shell/Window';

export interface ListKeys {
  /** One step back; false when there is none left, and the window closes */
  back: () => boolean;
  check: () => void;
  checkAll: () => void;
  create: () => void;
  enter: (isDirect: boolean) => void;
  into: () => void;
  out: () => void;
  remove: () => void;
  rename: () => void;
  /** `inField`: the keyboard stays in the search */
  step: (by: number, inField: boolean) => void;
}

/** The keys of a file explorer. Up, down and Enter also work from the search. */
export function useListKeys(search: RefObject<HTMLInputElement>, keys: ListKeys) {
  const isOnTop = useIsOnTop();
  const onKey = (e: KeyboardEvent) => {
    const from = e.target instanceof Element ? e.target : null;
    if (e.defaultPrevented || !isOnTop() || from?.closest('dialog')) return;
    if (e.key === 'Escape') {
      if (keys.back()) e.preventDefault();
      return;
    }
    const isSearching = from === search.current;
    if (isTyping(e.target) && !isSearching) return;
    const isDirect = e.ctrlKey || e.metaKey;
    // Enter and Space press the button that has the keyboard, unless it is a line of the list
    const isOnButton = !!from?.closest('button, a, [role="separator"]') && !from.closest('[data-main]');
    const does: Record<string, (() => void) | false> = {
      ' ': !isSearching && !isOnButton && keys.check,
      '/': !isSearching && (() => search.current?.focus()),
      a: !isSearching && isDirect && keys.checkAll,
      ArrowDown: () => keys.step(1, isSearching),
      ArrowLeft: !isSearching && !isOnButton && keys.out,
      ArrowRight: !isSearching && !isOnButton && keys.into,
      ArrowUp: () => keys.step(-1, isSearching),
      Backspace: !isSearching && keys.remove,
      Delete: !isSearching && keys.remove,
      Enter: !isOnButton && (() => keys.enter(isDirect || isSearching)),
      F2: keys.rename,
      n: !isSearching && !isDirect && keys.create,
    };
    const run = does[e.key];
    if (!run || e.altKey || (isDirect && e.key !== 'a' && e.key !== 'Enter')) return;
    e.preventDefault();
    run();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
