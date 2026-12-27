'use client';
import {useCallback, useEffect, useRef, useState} from 'react';

import {chooseFolder, folderAccess, forgetFolder, loadFolder} from '@/lib/localSaveFolder';
import {captureDb, PAGES, type PageSize, type SessionMeta} from '@/lib/scrollCaptureStore';

import {putBack, useRemoval} from '../shell/useRemoval';
import {useStable} from '../shell/useStable';
import {type Capture, makeCapture} from './capture';
import {type Box, type Choices, type Stage, START} from './live';

const AUTO_KEY = 'SCROLL_CAPTURE_AUTO_DRIVE'; // '0' = off; on by default
const BOX_KEY = 'SCROLL_CAPTURE_BOX';
const PAGES_KEY = 'SCROLL_CAPTURE_PAGES';
export const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode: keep the default
  }
};
export const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
};
const lastBox = (): Box | null => {
  try {
    const box = JSON.parse(read(BOX_KEY) || 'null');
    return box && [box.h, box.w, box.x, box.y].every(n => n >= 0 && n <= 1) ? box : null;
  } catch {
    return null;
  }
};

/** Captures that were never saved anywhere (a crash, a closed tab). */
async function neverSaved() {
  const all = await captureDb.sessions().catch(() => []);
  const counted = await Promise.all(
    all.map(async s => {
      if (s.rows) return s;
      // It ended before its size was noted: count what did arrive
      const blocks: {rows: number}[] = await captureDb.load(s.id).catch(() => []);
      const rows = blocks.reduce((sum, block) => sum + block.rows, 0);
      // Nothing at all, and too old to be one that is just starting in another tab
      if (!rows && Date.now() - s.startedAt > 864e5) void captureDb.remove(s.id).catch(() => undefined);
      return {...s, rows};
    }),
  );
  return counted.filter(s => s.rows > 0);
}

/** Where captures are saved by themselves, and in which pages. */
function useChoices() {
  const [choices, setChoices] = useState<Choices>(() => {
    const size = read(PAGES_KEY) as PageSize;
    return {autoDrive: read(AUTO_KEY) !== '0', folder: null, isFolderOk: false, size: PAGES[size] ? size : 'letter'};
  });
  const now = useRef(choices);
  const change = useCallback((part: Partial<Choices>) => {
    now.current = {...now.current, ...part};
    if (part.autoDrive !== undefined) write(AUTO_KEY, part.autoDrive ? '1' : '0');
    if (part.size) write(PAGES_KEY, part.size);
    setChoices(now.current);
  }, []);
  useEffect(() => {
    void loadFolder().then(async folder => {
      if (folder && !now.current.folder) change({folder, isFolderOk: (await folderAccess(folder)) === 'granted'});
    });
  }, [change]);
  return {change, choices, now};
}

/** Runs one capture after the other, and says how the present one is doing. */
export function useScrollCapture() {
  const {change, choices, now} = useChoices();
  const [view, setView] = useState(START);
  const [box, setBox] = useState<Box | null>(null);
  const [unsaved, setUnsaved] = useState<SessionMeta[]>([]);
  const video = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [stage] = useState<Stage>(() => ({
    change,
    choices: () => now.current,
    preview: () => preview.current,
    show: part => setView(prev => ({...prev, ...part})),
    video: () => video.current,
  }));
  const held = useRef<Capture | null>(null);
  const capture = () => {
    if (!held.current || held.current.live.isOver) held.current = makeCapture(stage);
    return held.current;
  };

  const {isGone, remove} = useRemoval<SessionMeta>('unsaved captures', {
    onBack: gone => setUnsaved(prev => putBack(prev, gone)),
    send: ids => Promise.all(ids.map(id => captureDb.remove(id))),
  });
  const refresh = useCallback(async () => {
    const list = await neverSaved();
    setUnsaved(list.filter(s => !isGone(s.id)));
  }, [isGone]);
  useEffect(() => {
    void refresh();
    return () => held.current?.leave();
  }, [refresh]);

  // Leaving the page mid-capture (or mid-save) would interrupt it
  const isWorking = view.phase === 'capturing' || view.phase === 'paused' || !!view.busy;
  useEffect(() => {
    if (!isWorking) return;
    const warnLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warnLeave);
    return () => window.removeEventListener('beforeunload', warnLeave);
  }, [isWorking]);

  const run = useStable({
    allowFolder: async () => {
      const {folder} = now.current;
      if (folder) change({isFolderOk: (await folderAccess(folder, true)) === 'granted'});
    },
    change,
    choose: () => void capture().choose(),
    discard: (s: SessionMeta) => {
      setUnsaved(list => list.filter(x => x.id !== s.id));
      remove([{at: unsaved.indexOf(s), item: s}], [s.id], 'Capture discarded');
    },
    /** Its canvas has just come onto the page. */
    drawPreview: () => held.current?.drawPreview(),
    downloadPdf: () => void capture().downloadPdf(),
    downloadPng: () => void capture().downloadPng(),
    dropFolder: () => {
      change({folder: null, isFolderOk: false});
      void forgetFolder();
    },
    finish: () => capture().finish(),
    /** The folder stays the default until the box is unchecked. */
    pickFolder: async () => {
      const folder = await chooseFolder();
      if (folder) change({folder, isFolderOk: true});
    },
    recover: (s: SessionMeta) => void capture().recover(s),
    rename: () => void capture().rename(view.name),
    saveToDrive: () => void capture().saveToDrive(),
    saveToFolder: () => void capture().saveToFolder(),
    setBox,
    setName: (name: string) => setView(prev => ({...prev, name})),
    start: () => {
      if (!box) return;
      write(BOX_KEY, JSON.stringify(box));
      void capture().start(box);
    },
    startOver: () => {
      held.current?.leave();
      setBox(null);
      setView(START);
      void refresh();
    },
    stream: () => held.current?.live.stream || null,
    togglePause: () => capture().togglePause(),
  });
  // Another window has another shape: the box starts over
  useEffect(() => setBox(null), [view.share]);
  return {box, choices, lastBox, preview, run, unsaved, video, view};
}
export type ScrollCapture = ReturnType<typeof useScrollCapture>;
