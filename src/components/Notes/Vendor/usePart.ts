'use client';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';

import styles from './page.module.css';
import {ActivityItem, fetchActivity} from './vendorApi';

/** Which part of a page is open, and the search over all of them. The part is remembered for the page that was open last. */
export function usePart<T extends string>(storageKey: string, sectionId: string, first: T) {
  const [part, setPart] = useState<T>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      return saved?.sectionId === sectionId && saved.tab ? saved.tab : first;
    } catch {
      return first;
    }
  });
  const [query, setQuery] = useState('');
  /** Something in a part that was asked for from somewhere else */
  const [focus, setFocus] = useState<{id: string} | null>(null);
  const body = useRef<HTMLDivElement>(null);

  const go = useCallback(
    (next: T, focusId?: string) => {
      setQuery('');
      setPart(next);
      setFocus(focusId ? {id: focusId} : null);
      try {
        localStorage.setItem(storageKey, JSON.stringify({sectionId, tab: next}));
      } catch {
        // storage unavailable
      }
    },
    [sectionId, storageKey],
  );

  // Another part starts at its top, even when this one was scrolled down
  const shown = useRef(part);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || shown.current === part) return;
    shown.current = part;
    const under = el.previousElementSibling?.getBoundingClientRect().bottom ?? 0;
    if (el.getBoundingClientRect().top < under) el.scrollIntoView({block: 'start'});
  }, [part]);

  // Comes to what was asked for and lights it up. A list that is still loading gets a moment
  useEffect(() => {
    if (!focus) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const come = () => {
      const el = document.getElementById(focus.id);
      if (!el) {
        if (tries++ < 25) timer = setTimeout(come, 80);
        return;
      }
      el.scrollIntoView({block: 'center'});
      el.classList.add(styles.flash);
      timer = setTimeout(() => el.classList.remove(styles.flash), 1700);
    };
    timer = setTimeout(come);
    return () => {
      clearTimeout(timer);
      document.getElementById(focus.id)?.classList.remove(styles.flash);
    };
  }, [focus]);

  return {body, focusId: focus?.id, go, part, query, setQuery};
}

/** The id of the record that was asked for, when it is one of this kind ("decision-…"). */
export const focusedOn = (kind: string, focusId?: string) => (focusId?.startsWith(`${kind}-`) ? focusId.slice(kind.length + 1) : null);

/** What happened last. While it is looked at, it is asked for again when `signature` changes. */
export function useRecent(sectionId: string, isShown: boolean, signature: string) {
  const [recent, setRecent] = useState<ActivityItem[] | null>(null);
  const hasAnswer = useRef(false);
  useEffect(() => {
    if (!isShown) return;
    let isCurrent = true;
    const take = (list: ActivityItem[] | null) => {
      if (!isCurrent) return;
      hasAnswer.current = true;
      setRecent(prev => list || prev || []);
    };
    // Several changes in a row are asked about once
    const timer = setTimeout(() => fetchActivity(sectionId, {limit: 5}).then(take, () => take(null)), hasAnswer.current ? 250 : 0);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [isShown, sectionId, signature]);
  return recent;
}
