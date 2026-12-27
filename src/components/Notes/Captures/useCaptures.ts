'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {downloadFromDrive, saveBlob} from '@/lib/driveTransfer';
import {capturesRoot, chooseFolder, folderAccess, folderSupported, listLocal, loadFolder, localFile, removeLocal, renameLocal, type SaveFolder} from '@/lib/localSaveFolder';

import {notify} from '../shell/feedback';
import {useRemoval} from '../shell/useRemoval';
import {baseOf, type Capture, captureApi, type CaptureFile, extOf, type Source, words} from './captures';
import {idOf, nameOf, type Row} from './tree';
import {read, write} from './useScrollCapture';

const SOURCE_KEY = 'SCROLL_CAPTURES_SOURCE';

// Drive's list stays between openings: the window shows it at once, and then looks for news
let kept: Capture[] | null = null;
let asking: Promise<Capture[]> | null = null;
const askDrive = () => {
  if (!asking) {
    const mine = captureApi.list().finally(() => {
      if (asking === mine) asking = null;
    });
    asking = mine;
  }
  return asking;
};

/** Every folder used on this computer so far, the present one last. */
const dirs: SaveFolder[] = [];
const dirNow = () => dirs[dirs.length - 1];
const rootNow = () => capturesRoot(dirNow());
/** Where something is, as the first part of its id below: what was deleted in one folder is never looked for in another. */
const placeOf = (source: Source) => (source === 'drive' ? source : String(dirs.length - 1));

/** Deleted ones, as "<place>:<id>". They stay hidden, whatever an older list still says. */
let gone: ReadonlySet<string> = new Set();
/** Those that are really deleted by now: a list asked for after that knows it by itself. */
const done = new Set<string>();
const watchers = new Set<() => void>();
const hide = (ids: string[], isHidden: boolean) => {
  const next = new Set(gone);
  ids.forEach(id => (isHidden ? next.add(id) : next.delete(id)));
  gone = next;
  watchers.forEach(look => look());
};
const without = (list: Capture[], place: string, ids: ReadonlySet<string>) => {
  const isIn = ({id}: {id: string}) => !ids.has(`${place}:${id}`);
  return list.filter(isIn).map(c => (c.files.every(isIn) ? c : {...c, files: c.files.filter(isIn)}));
};

/** With a new name, also on the PDF and the parts that carry the folder's name (the server does the same). */
function renamed(c: Capture, file: CaptureFile | undefined, name: string): Capture {
  if (file) return {...c, files: c.files.map(f => (f.id === file.id ? {...f, name} : f)), name: c.kind === 'file' ? baseOf(name) : c.name};
  const follow = (f: CaptureFile) => {
    const base = baseOf(f.name);
    if (base === c.name) return {...f, name: name + extOf(f.name)};
    return base.startsWith(`${c.name} – part `) ? {...f, name: name + base.slice(c.name.length) + extOf(f.name)} : f;
  };
  return {...c, files: c.files.map(follow), name};
}

interface Place {
  error: string;
  isBusy: boolean;
  /** Newest first; null until it was loaded */
  list: Capture[] | null;
}
const EMPTY: Place = {error: '', isBusy: false, list: null};

/** The captures in Google Drive or in the folder on this computer, and everything that can be done with them. */
export function useCaptures() {
  const [source, setSource] = useState<Source>(() => (read(SOURCE_KEY) === 'local' && folderSupported() ? 'local' : 'drive'));
  // One place each: a slow answer from Drive can't land among those on this computer
  const [places, setPlaces] = useState<Record<Source, Place>>(() => ({drive: {...EMPTY, list: kept}, local: EMPTY}));
  // Undefined until the browser was asked which one it is
  const [folder, setFolder] = useState<SaveFolder | null>();
  const [needsOk, setNeedsOk] = useState(false);
  const [hidden, setHidden] = useState(gone);
  const turns = useRef({drive: 0, local: 0});

  const change = useCallback((which: Source, part: (place: Place) => Partial<Place>) => setPlaces(prev => ({...prev, [which]: {...prev[which], ...part(prev[which])}})), []);
  const load = useCallback(
    async (which: Source) => {
      const turn = (turns.current[which] += 1);
      const isLast = () => turn === turns.current[which];
      const dir = dirNow();
      if (which === 'local' && !dir) return;
      const known = [...done].filter(id => id.startsWith(`${placeOf(which)}:`));
      change(which, () => ({isBusy: true}));
      try {
        let list: Capture[] | null = null;
        if (which === 'drive') list = await askDrive();
        else {
          const isAllowed = (await folderAccess(dir)) === 'granted';
          if (isLast()) setNeedsOk(!isAllowed);
          if (isAllowed) list = await listLocal(await capturesRoot(dir));
        }
        if (!isLast()) return;
        change(which, () => ({error: '', isBusy: false, list: list && [...list].sort((a, b) => b.createdTime.localeCompare(a.createdTime))}));
        known.forEach(id => done.delete(id));
        hide(known, false);
      } catch (cause) {
        const error = which === 'drive' ? words(cause, 'Could not load your captures') : `Could not read “${dir.name}”. It may have been moved or renamed.`;
        if (isLast()) change(which, () => ({error, isBusy: false}));
      }
    },
    [change],
  );
  /** After a change: a list that is still on its way doesn't know about it. */
  const reload = useCallback(
    (which: Source) => {
      if (which === 'drive') asking = null;
      return load(which);
    },
    [load],
  );
  const settle = useCallback((dir: SaveFolder | null) => {
    if (dir) dirs.push(dir);
    setFolder(dir);
  }, []);
  useEffect(() => void loadFolder().then(settle), [settle]);
  const wanted = source === 'drive' ? source : folder; // undefined or null as long as there is no folder
  useEffect(() => {
    if (wanted) void load(source);
  }, [load, source, wanted]);
  const driveList = places.drive.list;
  useEffect(() => {
    kept = driveList;
  }, [driveList]);
  useEffect(() => {
    const look = () => setHidden(gone);
    look();
    watchers.add(look);
    return () => void watchers.delete(look);
  }, []);

  const {remove: takeAway} = useRemoval<string>('captures', {
    onBack: back => hide(back.map(({item}) => item), false),
    send: async (ids, isLeaving) => {
      const at = ids[0].indexOf(':');
      const dir = dirs[Number(ids[0].slice(0, at))];
      const paths = ids.map(id => id.slice(at + 1));
      try {
        const root = dir && (await capturesRoot(dir));
        await Promise.all(paths.map(path => (root ? removeLocal(root, path) : captureApi.trash(path, isLeaving))));
      } catch (cause) {
        // Some of them may be gone all the same: look again
        if (!isLeaving) void reload(dir ? 'local' : 'drive');
        throw cause;
      }
      ids.forEach(id => done.add(id));
      asking = null;
    },
  });

  const {error, isBusy} = places[source];
  const all = places[source].list;
  const place = placeOf(source);
  const list = useMemo(() => (all && hidden.size ? without(all, place, hidden) : all), [all, hidden, place]);

  /** They leave the list at once; "Undo" brings them back for a few seconds. */
  const remove = (rows: Row[]) => {
    // A file in a folder that goes anyway needs no call of its own
    const folders = new Set(rows.filter(row => !row.file).map(row => row.capture.id));
    const ids = rows.filter(row => !row.file || !folders.has(row.capture.id)).map(row => `${place}:${idOf(row)}`);
    if (!ids.length) return;
    hide(ids, true);
    const what = rows.length === 1 ? `“${nameOf(rows[0])}”` : `${rows.length} items`;
    takeAway(
      ids.map((item, at) => ({at, item})),
      ids,
      source === 'drive' ? `${what} moved to the Drive trash` : `${what} deleted from this computer for good`,
    );
  };

  /** Shows the new name at once. Gives back its id from then on: on this computer the name is part of that. */
  const rename = async (row: Row, text: string): Promise<string> => {
    const {capture, file} = row;
    const id = idOf(row);
    const value = text.trim().replace(/[\\/]+/g, '-');
    const ending = file ? extOf(file.name) : '';
    const name = value.toLowerCase().endsWith(ending.toLowerCase()) ? value : value + ending;
    if (!value || name === nameOf(row)) return id;
    const put = (next: Capture) => change(source, now => ({list: now.list && now.list.map(c => (c.id === capture.id ? next : c))}));
    turns.current[source] += 1; // a list that is on its way still has the old name
    put(renamed(capture, file, name));
    try {
      if (source === 'local') {
        const now = await renameLocal(await rootNow(), id, value);
        await load('local');
        return now;
      }
      await captureApi.rename(id, value);
      asking = null;
      if (isBusy) void load('drive');
      return id;
    } catch (cause) {
      put(capture);
      void reload(source);
      throw cause;
    }
  };

  /** A file on this computer as a link the browser can show. Whoever asks for it gives it back. */
  const linkTo = useCallback(async (file: CaptureFile) => URL.createObjectURL(await localFile(await rootNow(), file.id)), []);
  const download = async (file: CaptureFile) => {
    // Already on this computer: that makes another copy, in Downloads
    if (source === 'local') return saveBlob(await localFile(await rootNow(), file.id), file.name);
    return downloadFromDrive({id: file.id, mimeType: file.mimeType, name: file.name});
  };

  const changeSource = (next: Source) => {
    setSource(next);
    write(SOURCE_KEY, next);
  };
  const pickFolder = async () => {
    const chosen = await chooseFolder();
    if (!chosen) return;
    change('local', () => EMPTY);
    setNeedsOk(false);
    settle(chosen);
  };
  const allowFolder = async () => {
    if (!folder) return;
    if ((await folderAccess(folder, true)) === 'granted') void load('local');
    else notify('The browser didn’t allow it. Choosing the folder again works too.', {tone: 'error'});
  };
  return {allowFolder, changeSource, download, error, folder, isBusy, linkTo, list, needsOk, pickFolder, reload: () => void load(source), remove, rename, source};
}
export type Captures = ReturnType<typeof useCaptures>;
