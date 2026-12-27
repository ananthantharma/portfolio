/*
 * Text that isn't stored yet, wherever on the page it was written and whether or not it is still on
 * screen. When the browser is closed it is sent along; only if that can't work is the person asked.
 */
export interface Keeper {
  /** Whether closing the browser now loses nothing */
  isSafeToLeave: () => boolean;
  /** The browser is about to go: send what is left without waiting for an answer */
  leave: () => void;
  save: () => unknown;
}

const groups: Map<string, Keeper>[] = [];
const all = () => groups.flatMap(keepers => Array.from(keepers.values()));

function watch() {
  const saveAll = () => all().forEach(keeper => void keeper.save());
  window.addEventListener('online', saveAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveAll();
  });
  window.addEventListener('pagehide', () => all().forEach(keeper => keeper.leave()));
  window.addEventListener('beforeunload', event => {
    if (all().every(keeper => keeper.isSafeToLeave())) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

/** From now on everything in `keepers` is looked after. `isLast`: what the others hand over while the browser closes goes out with these. */
export function lookAfter(keepers: Map<string, Keeper>, isLast = false) {
  if (typeof window === 'undefined' || groups.includes(keepers)) return;
  if (!groups.length) watch();
  if (isLast) groups.push(keepers);
  else groups.unshift(keepers);
}

/** Browsers let a closing page send about this much */
export const isShort = (body: string) => new Blob([body]).size < 60_000;
export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
/** How long to wait for an answer to a save: longer for a large one on a slow connection. Without an end a lost answer would hold up every save after it. */
export const patience = (body: string) => AbortSignal.timeout?.(30_000 + body.length / 20);
