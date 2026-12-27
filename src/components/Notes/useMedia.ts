'use client';
import {useCallback, useSyncExternalStore} from 'react';

const never = () => () => undefined;

/** False while the server draws the page and during the first browser pass, true right after. */
export const useMounted = () => useSyncExternalStore(never, () => true, () => false);

/** Follows a CSS media query. */
export function useMedia(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
