import {useEffect, useRef} from 'react';

/** Ctrl+Alt+R. On a Mac, Option makes another letter of the R, so its place on the keyboard counts too (but not with AltGr, which types ® on some keyboards). */
const isRecordKey = (e: KeyboardEvent) => e.ctrlKey && e.altKey && !e.metaKey && (e.key.toLowerCase() === 'r' || (e.code === 'KeyR' && !e.getModifierState('AltGraph')));
export const recordKeys = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌃⌥R' : 'Ctrl Alt R');

/** Ctrl+Alt+R, from anywhere on the page. */
export function useRecordKey(onPress: () => void) {
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isRecordKey(e)) return;
      e.preventDefault();
      // Held down, it would start and stop in turns
      if (!e.repeat) latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

let isAsked = false;
/** The key was pressed before the recorder was there: it starts as soon as it is. */
export const startSoon = () => {
  isAsked = true;
};
export const isStartAsked = () => {
  const was = isAsked;
  isAsked = false;
  return was;
};
