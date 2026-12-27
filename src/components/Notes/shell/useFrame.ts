'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';

import {useMedia} from '../useMedia';

/**
 * Which parts of the frame show, and how wide they are. Choices are remembered in this browser;
 * the script in src/app/notes/layout.tsx reads the same keys before anything is drawn.
 */
export const FRAME_KEYS = {
  focus: 'NOTES_FOCUS_MODE',
  listHidden: 'NOTES_LIST_HIDDEN',
  listWidth: 'NOTES_SECTION_WIDTH',
  side: 'NOTES_SIDEBAR',
  tasksHidden: 'NOTES_TASK_SIDEBAR_COLLAPSED',
} as const;
export const LIST_WIDTH = {max: 560, min: 200, usual: 256};

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const save = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
};
const clampWidth = (width: number) => Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, Math.round(width)));

function readSide(): 'open' | 'rail' | null {
  const chosen = read(FRAME_KEYS.side);
  if (chosen === 'open' || chosen === 'rail') return chosen;
  return read('NOTES_NOTEBOOK_SIDEBAR_COLLAPSED') === 'true' ? 'rail' : null;
}

export function useFrame() {
  const isPhone = useMedia('(max-width: 600px)');
  const isListDrawer = useMedia('(max-width: 900px)');
  const isTasksDrawer = useMedia('(max-width: 1240px)');
  const isWide = useMedia('(min-width: 1500px)');

  const [side, setSide] = useState(readSide);
  const [isListHidden, setIsListHidden] = useState(() => read(FRAME_KEYS.listHidden) === 'true');
  const [areTasksHidden, setAreTasksHidden] = useState(() => read(FRAME_KEYS.tasksHidden) === 'true');
  const [isFocus, setIsFocus] = useState(() => read(FRAME_KEYS.focus) === 'true');
  const [listWidth, setListWidthState] = useState(() => {
    const saved = Number(read(FRAME_KEYS.listWidth));
    return saved ? clampWidth(saved) : LIST_WIDTH.usual;
  });
  // What slides over the note on a small screen (never remembered)
  const [drawer, setDrawer] = useState<'list' | 'tasks' | null>(null);
  // Phones: the notebooks, or the open notebook's pages, over the whole screen
  const [browse, setBrowse] = useState<'notebooks' | 'pages' | null>(null);

  const isRail = isListDrawer || (side ? side === 'rail' : !isWide);
  const toggleSide = useCallback(() => {
    const next = isRail ? 'open' : 'rail';
    setSide(next);
    save(FRAME_KEYS.side, next);
  }, [isRail]);
  const toggleList = useCallback(() => {
    if (isListDrawer) setDrawer(open => (open === 'list' ? null : 'list'));
    else {
      setIsListHidden(!isListHidden);
      save(FRAME_KEYS.listHidden, String(!isListHidden));
    }
  }, [isListDrawer, isListHidden]);
  const toggleTasks = useCallback(() => {
    if (isTasksDrawer) setDrawer(open => (open === 'tasks' ? null : 'tasks'));
    else {
      setAreTasksHidden(!areTasksHidden);
      save(FRAME_KEYS.tasksHidden, String(!areTasksHidden));
    }
  }, [areTasksHidden, isTasksDrawer]);
  const toggleFocus = useCallback(() => {
    setIsFocus(!isFocus);
    save(FRAME_KEYS.focus, String(!isFocus));
    setDrawer(null);
  }, [isFocus]);
  const setListWidth = useCallback((width: number | null) => {
    const next = width === null ? LIST_WIDTH.usual : clampWidth(width);
    setListWidthState(next);
    save(FRAME_KEYS.listWidth, width === null ? null : String(next));
  }, []);
  /** Something was opened: whatever lay over the page goes away. */
  const closeLayers = useCallback(() => {
    setDrawer(null);
    setBrowse(null);
  }, []);

  // A drawer has no place on a screen that got wider
  useEffect(() => {
    if (!isListDrawer) setDrawer(open => (open === 'list' ? null : open));
  }, [isListDrawer]);
  useEffect(() => {
    if (!isTasksDrawer) setDrawer(open => (open === 'tasks' ? null : open));
  }, [isTasksDrawer]);
  useEffect(() => {
    if (!isPhone) setBrowse(null);
  }, [isPhone]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  return useMemo(
    () => ({
      browse,
      closeLayers,
      drawer,
      isFocus,
      isListDrawer,
      isListShown: isListDrawer ? drawer === 'list' : !isListHidden,
      isPhone,
      isRail,
      areTasksShown: isTasksDrawer ? drawer === 'tasks' : !areTasksHidden,
      isTasksDrawer,
      listWidth,
      setBrowse,
      setListWidth,
      toggleFocus,
      toggleList,
      toggleSide,
      toggleTasks,
    }),
    [areTasksHidden, browse, closeLayers, drawer, isFocus, isListDrawer, isListHidden, isPhone, isRail, isTasksDrawer, listWidth, setListWidth, toggleFocus, toggleList, toggleSide, toggleTasks],
  );
}
export type Frame = ReturnType<typeof useFrame>;
