'use client';
import {useEffect, useRef} from 'react';

/**
 * On a touch screen, Back (the button or the swipe) takes away what lies over the page, the top one
 * first, before it goes to the place before. While anything is open the history has one more entry,
 * with this mark. Whoever goes somewhere else from there takes its place.
 */
const MARK = 'isCovered';
/** What lies over the page, the top one last: how each of them takes one step back. */
const layers: Array<() => void> = [];
let isWatching = false;
/** Until when the next step in the history is one of ours. */
let ownStep = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function readState() {
  const {[MARK]: isMarked, ...state} = window.history.state || {};
  return {isMarked: !!isMarked, state};
}

function settle() {
  if (!isWatching) return;
  const {isMarked, state} = readState();
  if (layers.length && !isMarked) {
    try {
      window.history.pushState({...state, [MARK]: true}, '');
    } catch {
      // Too many in a short time for this browser: Back goes to the place before
    }
  } else if (!layers.length && isMarked) {
    ownStep = Date.now() + 1000;
    window.history.back();
  }
}
/** A tool opens a moment after the list it was chosen from went away: the entry waits for it. */
function soon() {
  clearTimeout(timer);
  timer = setTimeout(settle, layers.length ? 0 : 500);
}

function onPop(e: PopStateEvent) {
  const isOwn = Date.now() < ownStep;
  ownStep = 0;
  const back = layers[layers.length - 1];
  if (!isOwn && !back) return;
  // The address stays the same: there is nothing to do for anyone else
  e.stopImmediatePropagation();
  if (!isOwn) back();
  soon();
}

/** For the page: Back closes what is open. */
export function useBackCloses() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return undefined;
    isWatching = true;
    const {isMarked, state} = readState();
    // From before a reload: nothing is open any more
    if (isMarked) window.history.replaceState(state, '');
    window.addEventListener('popstate', onPop, true);
    return () => {
      isWatching = false;
      window.removeEventListener('popstate', onPop, true);
    };
  }, []);
}

/** For whatever lies over the page while it is open. */
export function useLayer(back: () => void, isOpen = true) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (!isOpen) return undefined;
    const step = () => latest.current();
    layers.push(step);
    clearTimeout(timer);
    // At once: Back may be pressed as soon as it shows
    queueMicrotask(settle);
    return () => {
      layers.splice(layers.indexOf(step), 1);
      soon();
    };
  }, [isOpen]);
}

/** Puts a new place in the address. Next's own details stay in the entry, or Back would reload the page. */
export function putAddress(url: string, replace: boolean) {
  const {isMarked, state} = readState();
  window.history[replace || isMarked ? 'replaceState' : 'pushState'](state, '', url);
  if (layers.length) soon();
}

/** What Esc does in here, without first only leaving the field that has the keyboard. */
export function pressEsc(el: HTMLElement | null) {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field !== el && el?.contains(field)) field.blur();
  el?.dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, cancelable: true, key: 'Escape'}));
}
