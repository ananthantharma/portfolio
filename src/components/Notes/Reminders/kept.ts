'use client';
import {useCallback, useSyncExternalStore} from 'react';

const known = new Map<string, {raw: string | null; value: unknown}>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Another tab of the same page
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};
const rawOf = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
function read<T extends object>(key: string, usual: T): T {
  const raw = rawOf(key);
  const last = known.get(key);
  if (last?.raw === raw) return last.value as T;
  let value: unknown = usual;
  try {
    const found: unknown = raw ? JSON.parse(raw) : null;
    if (found && typeof found === 'object' && Array.isArray(found) === Array.isArray(usual)) value = found;
  } catch {
    // Not something that was written here: start from the usual again
  }
  known.set(key, {raw, value});
  return value as T;
}

/** A list or a set of choices that is kept in this browser as JSON. Everything that shows it changes along. */
export function useKept<T extends object>(key: string, usual: T): [T, (change: (now: T) => T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key, usual),
    () => usual,
  );
  const change = useCallback(
    (by: (now: T) => T) => {
      const next = by(read(key, usual));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage unavailable: it still holds for this visit
      }
      known.set(key, {raw: rawOf(key), value: next});
      tell();
    },
    [key, usual],
  );
  return [value, change];
}
