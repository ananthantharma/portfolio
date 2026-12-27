'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {uploadToDrive} from '@/lib/driveTransfer';

import {notify} from '../shell/feedback';
import type {DriveFile} from './kinds';

export interface Place {
  id: string;
  name: string;
}
export interface Upload {
  /** 0 to 1 */
  done: number;
  error?: string;
  file: File;
  folder: Place;
  id: number;
}
interface Listing {
  files: DriveFile[];
  next: string | null;
}
interface Reply {
  files?: DriveFile[];
  folder?: Place | null;
  nextPageToken?: string | null;
  startMissing?: boolean;
}

const ROOT: Place = {id: 'root', name: 'My Drive'};
/** The window opens here every time: a folder of this name at the top of My Drive. */
const START = 'Temp';

export const words = (cause: unknown, otherwise = 'Try again.') => (cause instanceof Error && cause.message ? cause.message : otherwise);

async function ask(params: Record<string, string>): Promise<Reply> {
  const res = await fetch(`/api/drive?${new URLSearchParams(params)}`);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Google asks you to sign in again.');
  if (!res.ok) throw new Error(data.error || 'Google Drive didn’t answer.');
  return data;
}
async function setBinned(fileId: string, trashed: boolean) {
  const res = await fetch('/api/drive', {body: JSON.stringify({fileId, trashed}), headers: {'Content-Type': 'application/json'}, method: 'PATCH'});
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Google Drive didn’t answer.');
}
let nextUpload = 1;

/**
 * The folder that is shown, and what is on its way into it. A folder that was seen before is there
 * at once and brought up to date behind it. Uploads go on while the window is closed.
 */
export function useDrive(isOpen: boolean, isConnected: boolean) {
  const [path, setPath] = useState<Place[]>([ROOT]);
  const [listing, setListing] = useState<Listing | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [uploads, setUploads] = useState<Upload[]>([]);
  const seen = useRef(new Map<string, Listing>());
  const start = useRef<Place[] | null>(null);
  const here = useRef<Place>(ROOT);
  /** The folder the window opens in, for as long as it is being looked for */
  const opening = useRef<Promise<Place> | null>(null);
  // Only the last thing asked for may change what is shown
  const turn = useRef(0);
  // An answer that was on its way can't bring back what was deleted meanwhile
  const gone = useRef(new Set<string>());

  const read = useCallback(async (where: Place[] | null): Promise<Place> => {
    const mine = ++turn.current;
    if (where) opening.current = null;
    const isMine = () => mine === turn.current;
    const at = (places: Place[]) => {
      here.current = places[places.length - 1];
      setPath(places);
    };
    at(where || [ROOT]);
    setListing((where && seen.current.get(here.current.id)) || null);
    setError('');
    setNote('');
    setIsBusy(true);
    try {
      const data = await ask(where ? {folderId: here.current.id} : {start: START});
      const places = where || (data.folder ? [ROOT, data.folder] : [ROOT]);
      const made = {files: (data.files || []).filter(f => !gone.current.has(f.id)), next: data.nextPageToken || null};
      seen.current.set(places[places.length - 1].id, made);
      if (!where && data.folder) start.current = places;
      if (isMine()) {
        if (!where) at(places);
        setListing(made);
        if (data.startMissing) setNote(`There is no “${START}” folder at the top of My Drive, so this is My Drive.`);
      }
      return places[places.length - 1];
    } catch (cause) {
      // The folder it starts in may be gone; look for it again the next time
      if (where && where === start.current) start.current = null;
      if (isMine()) setError(words(cause));
      return where ? where[where.length - 1] : ROOT;
    } finally {
      if (isMine()) {
        opening.current = null;
        setIsBusy(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !isConnected) return;
    const looking = read(start.current);
    if (!start.current) opening.current = looking;
  }, [isConnected, isOpen, read]);

  /** Changes what is known of a folder, whether it is the one shown or not. */
  const change = useCallback((folderId: string, by: (files: DriveFile[]) => DriveFile[]) => {
    const had = seen.current.get(folderId);
    if (!had) return;
    const made = {...had, files: by(had.files)};
    seen.current.set(folderId, made);
    if (here.current.id === folderId) setListing(made);
  }, []);

  const more = useCallback(async () => {
    const folder = here.current;
    const had = seen.current.get(folder.id);
    if (!had?.next) return;
    setIsAdding(true);
    try {
      const data = await ask({folderId: folder.id, pageToken: had.next});
      const now = seen.current.get(folder.id) || had;
      const known = new Set(now.files.map(f => f.id));
      const made = {files: [...now.files, ...(data.files || []).filter(f => !known.has(f.id) && !gone.current.has(f.id))], next: data.nextPageToken || null};
      seen.current.set(folder.id, made);
      if (here.current.id === folder.id) setListing(made);
    } catch (cause) {
      notify(`The rest couldn’t be loaded. ${words(cause)}`, {tone: 'error'});
    } finally {
      setIsAdding(false);
    }
  }, []);

  /** To Drive's own bin, where it stays for 30 days. */
  const remove = useCallback(
    async (file: DriveFile) => {
      const folderId = here.current.id;
      const take = () => {
        gone.current.add(file.id);
        change(folderId, files => files.filter(f => f.id !== file.id));
      };
      const bringBack = () => {
        gone.current.delete(file.id);
        change(folderId, files => (files.some(f => f.id === file.id) ? files : [...files, file]));
      };
      take();
      const sent = setBinned(file.id, true);
      sent.then(
        () =>
          notify(`“${file.name}” is in Google Drive’s bin`, {
            action: {
              label: 'Undo',
              run: () => {
                bringBack();
                setBinned(file.id, false).catch(cause => {
                  take();
                  notify(`It’s still in the bin. ${words(cause)}`, {tone: 'error'});
                });
              },
            },
          }),
        cause => {
          bringBack();
          notify(`Not deleted. ${words(cause)}`, {tone: 'error'});
        },
      );
    },
    [change],
  );

  // ─── Uploads, one after another ────────────────────────────────────────────
  const waiting = useRef<Upload[]>([]);
  const isRunning = useRef(false);
  const run = useCallback(async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    const landed: {folder: Place; name: string}[] = [];
    for (let job = waiting.current.shift(); job; job = waiting.current.shift()) {
      const {file, folder, id} = job;
      const update = (part: Partial<Upload>) => setUploads(all => all.map(u => (u.id === id ? {...u, ...part} : u)));
      try {
        const made = await uploadToDrive(file, {parentId: folder.id}, done => update({done}));
        change(folder.id, files => [...files.filter(f => f.id !== made.id), {id: made.id, mimeType: made.mimeType || file.type || 'application/octet-stream', modifiedTime: new Date().toISOString(), name: made.name || file.name, size: String(file.size), webViewLink: made.webViewLink}]);
        setUploads(all => all.filter(u => u.id !== id));
        landed.push({folder, name: file.name});
      } catch (cause) {
        update({error: words(cause)});
      }
    }
    isRunning.current = false;
    if (landed.length) notify(landed.length === 1 ? `“${landed[0].name}” is in ${landed[0].folder.name}` : `${landed.length} files are in ${landed[0].folder.name}`);
  }, [change]);
  const queue = useCallback(
    (jobs: Upload[]) => {
      waiting.current.push(...jobs);
      void run();
    },
    [run],
  );
  const upload = useCallback(
    async (files: File[]) => {
      const folder = (await opening.current) || here.current;
      const jobs = files.map(file => ({done: 0, file, folder, id: nextUpload++}));
      setUploads(all => [...all, ...jobs]);
      queue(jobs);
    },
    [queue],
  );
  const retry = useCallback(
    (job: Upload) => {
      const again = {...job, done: 0, error: undefined};
      setUploads(all => all.map(u => (u.id === job.id ? again : u)));
      queue([again]);
    },
    [queue],
  );
  const dismiss = useCallback((id: number) => setUploads(all => all.filter(u => u.id !== id)), []);

  const isUploading = uploads.some(u => !u.error);
  useEffect(() => {
    if (!isUploading) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isUploading]);

  const refresh = useCallback(() => read(path), [path, read]);
  return useMemo(
    () => ({dismiss, error, files: listing?.files || null, hasMore: !!listing?.next, isAdding, isBusy, more, note, open: read, path, refresh, remove, retry, upload, uploads}),
    [dismiss, error, isAdding, isBusy, listing, more, note, path, read, refresh, remove, retry, upload, uploads],
  );
}
export type Drive = ReturnType<typeof useDrive>;
