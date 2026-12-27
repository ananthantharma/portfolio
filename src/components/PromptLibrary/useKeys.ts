'use client';
import {type RefObject, useEffect, useRef} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import {useIsOnTop} from '../Notes/shell/Window';
import type {Prompt} from './prompts';

interface Keys {
  add: () => void;
  /** Goes back one step inside the window. False when there is none left, and the window itself may close */
  back: (isInField: boolean) => boolean;
  chosen?: Prompt;
  copy: (p: Prompt, how: {closes: boolean}) => unknown;
  drop: (p: Prompt) => void;
  edit: (p: Prompt) => void;
  /** A form is being filled in: it has its own keys */
  isWriting: boolean;
  search: RefObject<HTMLInputElement>;
  step: (by: number) => void;
  toggle: (p: Prompt, what: 'favorite' | 'pinned') => void;
}

/** Where Enter means "copy": on a line, or anywhere that is not a button or a field of its own. */
const isForCopying = (target: EventTarget | null) => !(target instanceof Element) || !target.closest('button:not([data-name]), a, input, textarea, select');

/** The keys of the whole window. They are for the chosen prompt, also while you search. */
export function useKeys({add, back, chosen, copy, drop, edit, isWriting, search, step, toggle}: Keys) {
  const isOnTop = useIsOnTop();
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || !isOnTop() || (e.target instanceof Element && e.target.closest('dialog'))) return;
    const isSearch = e.target === search.current;
    const isInField = !isSearch && isTyping(e.target);
    if (e.key === 'Escape') {
      if (!back(isInField)) return;
    } else if (isWriting || isInField || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowUp') step(-1);
    else if (e.key === 'Enter' && chosen && (isSearch || isForCopying(e.target))) copy(chosen, {closes: e.shiftKey});
    else if (isSearch) return;
    else if (e.key === '/') search.current?.focus();
    else if (e.key === 'n') add();
    else if (!chosen) return;
    else if (e.key === 'e') edit(chosen);
    else if (e.key === 'p') toggle(chosen, 'pinned');
    else if (e.key === 'f') toggle(chosen, 'favorite');
    else if (e.key === 'Delete') drop(chosen);
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
