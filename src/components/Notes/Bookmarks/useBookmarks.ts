'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {type Bm, bmApi, type BmDraft, type BmFile, BOOKMARK_DRIVE_FOLDER, domainOf, hasLink, hrefOf, linkKey, pendingItem, saveFile, saveImage, saveLink, type Scope} from '@/lib/bookmarksClient';
import {uploadToDrive} from '@/lib/driveTransfer';

import {notify} from '../shell/feedback';
import {putBack, useRemoval} from '../shell/useRemoval';

export type {Bm, BmDraft, BmFile, Scope};
export type Change = {addTags?: string[]; category?: string; favorite?: boolean; sectionId?: string | null};
export type Brought = {files: File[]; images: File[]; urls: string[]};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const words = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.');
const complain = (cause: unknown) => notify(words(cause), {tone: 'error'});
const seconds = () => String(Math.floor(Date.now() / 1000));

function stored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : (JSON.parse(value) as T);
  } catch {
    return fallback;
  }
}
/** Stars used to be kept in each browser only: those are made real once. */
async function moveOldPins(list: Bm[]) {
  if (stored('bookmark-pins-moved', false)) return list;
  const pins = new Set(stored<string[]>('bookmark-pins', []));
  const toStar = list.filter(b => pins.has(b._id) && !b.favorite);
  await Promise.all(toStar.map(b => bmApi.update(b._id, {favorite: true}).catch(() => undefined)));
  localStorage.setItem('bookmark-pins-moved', 'true');
  return toStar.length ? list.map(b => (pins.has(b._id) ? {...b, favorite: true} : b)) : list;
}

/** Every list of saved things on the screen: a change made in one shows in the others too. */
const lists = new Set<() => void>();

/**
 * The saved links, pictures and files, and everything that can be done with them. A change shows at
 * once and is taken back if it can't be saved. `sectionId`: only what is saved to that page.
 */
export function useBookmarks(isOpen: boolean, pageName: (id: string) => string, sectionId?: string) {
  const [items, setItems] = useState<Bm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** How far each upload is, by the bookmark it belongs to */
  const [uploads, setUploads] = useState<Record<string, {name: string; progress: number}>>({});
  const now = useRef<Bm[]>([]);
  now.current = items || [];
  const nameOf = useRef(pageName);
  nameOf.current = pageName;

  // Counts what was changed here, so a list that was asked for before a change can't undo it
  const changes = useRef(0);
  const put = useCallback((change: (all: Bm[]) => Bm[]) => {
    changes.current += 1;
    setItems(all => change(all || []));
  }, []);
  const patch = useCallback((id: string, with_: Partial<Bm>) => put(all => all.map(b => (b._id === id ? {...b, ...with_} : b))), [put]);
  const again = useRef<() => void>(() => undefined);
  const tellOthers = useCallback(() => lists.forEach(reload => reload !== again.current && reload()), []);
  const {isGone, remove: removeSoon} = useRemoval<Bm>('bookmarks', {
    onBack: gone => {
      put(all => putBack(all, gone.filter(({item}) => !sectionId || item.sectionId === sectionId)));
      tellOthers();
    },
    send: (ids, isLeaving) => bmApi.bulkDelete(ids, isLeaving).then(tellOthers),
  });

  const load = useCallback(async () => {
    try {
      for (let at = -1; at !== changes.current; ) {
        at = changes.current;
        const list = await (sectionId ? bmApi.list(sectionId) : bmApi.list().then(moveOldPins));
        if (at === changes.current) setItems(all => [...(all || []).filter(b => b.pending), ...list.filter(b => !isGone(b._id))]);
      }
      setError(null);
    } catch (cause) {
      setError(words(cause));
    }
  }, [isGone, sectionId]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const reload = () => void load();
    reload();
    again.current = reload;
    lists.add(reload);
    return () => {
      lists.delete(reload);
    };
  }, [isOpen, load]);

  const save = useCallback(
    async (item: Bm, change: BmDraft) => {
      const before = Object.fromEntries(Object.keys(change).map(key => [key, item[key as keyof Bm]]));
      patch(item._id, change as Partial<Bm>);
      try {
        const {icon} = await bmApi.update(item._id, change);
        if (icon) patch(item._id, {icon});
        tellOthers();
        return true;
      } catch (cause) {
        patch(item._id, before);
        complain(cause);
        return false;
      }
    },
    [patch, tellOthers],
  );
  const markOpened = useCallback(
    (item: Bm) => {
      patch(item._id, {lastOpenedAt: Date.now(), openCount: (item.openCount || 0) + 1});
      void bmApi.update(item._id, {opened: true}).catch(() => undefined);
    },
    [patch],
  );
  const create = useCallback(
    async (draft: BmDraft) => {
      const {icon, id} = await bmApi.create(draft);
      put(all => [{...(draft as Bm), _id: id, added_timestamp: seconds(), icon}, ...all]);
      tellOthers();
    },
    [put, tellOthers],
  );
  const duplicate = useCallback(
    (item: Bm) => {
      const {attachments = [], category, cover = '', description, notes = '', sectionId = null, siteName = '', tags = [], title, url} = item;
      create({attachments, category, cover, description, notes, sectionId, siteName, tags, title: `${title} (copy)`, url}).catch(complain);
    },
    [create],
  );
  const remove = useCallback(
    (ids: string[]) => {
      const gone = now.current.flatMap((item, at) => (ids.includes(item._id) ? [{at, item}] : []));
      if (!gone.length) return;
      put(all => all.filter(b => !ids.includes(b._id)));
      removeSoon(gone, ids, gone.length > 1 ? `Deleted ${gone.length} bookmarks` : 'Deleted');
      tellOthers();
    },
    [put, removeSoon, tellOthers],
  );
  /** Several at once. */
  const changeMany = useCallback(
    async (ids: string[], {addTags, ...change}: Change, done: string) => {
      const before = now.current.filter(b => ids.includes(b._id));
      put(all => all.map(b => (ids.includes(b._id) ? {...b, ...change, tags: addTags ? [...new Set([...(b.tags || []), ...addTags])] : b.tags} : b)));
      try {
        await bmApi.bulkUpdate(ids, {...change, ...(addTags ? {addTags} : {})});
        notify(done);
        tellOthers();
      } catch (cause) {
        put(all => all.map(b => before.find(old => old._id === b._id) || b));
        complain(cause);
      }
    },
    [put, tellOthers],
  );
  const renameCollection = useCallback(
    async (from: string, to: string) => {
      put(all => all.map(b => (b.category === from ? {...b, category: to} : b)));
      try {
        await bmApi.renameCategory(from, to);
        tellOthers();
      } catch (cause) {
        complain(cause);
        void load();
      }
    },
    [load, put, tellOthers],
  );

  // ─── Files ─────────────────────────────────────────────────────────────────
  const progressOf = useCallback(
    (key: string, name: string) => (progress: number) => setUploads(all => ({...all, [key]: {name, progress}})),
    [],
  );
  const clearUpload = useCallback((key: string) => setUploads(({[key]: _, ...rest}) => rest), []);
  /** Puts files in Google Drive, one after the other. Returns what arrived. */
  const upload = useCallback(
    async (key: string, files: File[]) => {
      const arrived: BmFile[] = [];
      for (const file of files) {
        const onProgress = progressOf(key, file.name);
        onProgress(0);
        try {
          const {id, mimeType, name, webViewLink} = await uploadToDrive(file, BOOKMARK_DRIVE_FOLDER, onProgress);
          arrived.push({addedAt: Date.now(), id, mimeType: mimeType || file.type, name: name || file.name, size: file.size, webViewLink});
        } catch (cause) {
          notify(`${file.name}: ${words(cause)}`, {tone: 'error'});
        }
      }
      clearUpload(key);
      return arrived;
    },
    [clearUpload, progressOf],
  );
  /** Files for a bookmark that is there already go to it straight away. Returns all of its files. */
  const attach = useCallback(
    async (item: Bm, files: File[]) => {
      const arrived = files.length ? await upload(item._id, files) : [];
      if (!arrived.length) return null;
      const fresh = now.current.find(b => b._id === item._id) || item;
      const attachments = [...(fresh.attachments || []), ...arrived];
      if (!(await save(fresh, {attachments}))) return null;
      notify(arrived.length === 1 ? `Added “${arrived[0].name}”` : `Added ${arrived.length} files`);
      return attachments;
    },
    [save, upload],
  );

  /** Saves what was pasted or dropped: links with their page's title and picture, pictures and files. Each shows at once and fills in when it is saved. */
  const bring = useCallback(
    async ({files, images, urls}: Brought, scope: Scope) => {
      const known = new Map(now.current.filter(hasLink).map(b => [linkKey(b.url), b]));
      const fresh = urls.filter(url => !known.has(linkKey(url)));
      const twice = urls.length - fresh.length;
      if (!fresh.length && !images.length && !files.length) {
        const there = known.get(linkKey(urls[0] || ''));
        if (twice) notify(twice === 1 && there ? `Already saved: ${there.title}` : 'Those links are already saved');
        return;
      }
      const base = {category: scope.category, sectionId: scope.sectionId || null};
      let count = 0;
      const settle = async (waiting: Bm, name: string, saving: Promise<Bm>) => {
        try {
          const saved = await saving;
          put(all => all.map(b => (b._id === waiting._id ? saved : b)));
          count += 1;
        } catch (cause) {
          put(all => all.filter(b => b._id !== waiting._id));
          notify(`${name}: ${words(cause)}`, {tone: 'error'});
        }
      };
      const links = fresh.map(url => ({item: pendingItem({...base, title: domainOf(url), url: hrefOf(url)}), url}));
      const things = [...images, ...files].map(file => {
        const isPicture = file.type.startsWith('image/');
        const cover = isPicture ? URL.createObjectURL(file) : '';
        const attachments = isPicture ? [] : [{id: 'x', mimeType: file.type, name: file.name, size: file.size}];
        return {cover, file, isPicture, item: pendingItem({...base, attachments, cover, kind: isPicture ? 'image' : undefined, title: file.name.replace(/\.[^.]+$/, '')})};
      });
      put(all => [...links, ...things].map(({item}) => item).concat(all));

      // Links are read together; uploads go one at a time, which is kinder to Google Drive
      const uploading = async () => {
        for (const {cover, file, isPicture, item} of things) {
          await settle(item, file.name, (isPicture ? saveImage : saveFile)(file, scope, progressOf(item._id, file.name)));
          clearUpload(item._id);
          if (cover) setTimeout(() => URL.revokeObjectURL(cover), 4000);
        }
      };
      await Promise.all([...links.map(({item, url}) => settle(item, domainOf(url), saveLink(url, scope))), uploading()]);
      const place = scope.sectionId ? nameOf.current(scope.sectionId) : scope.category;
      if (!count) return;
      notify(`Saved ${count === 1 ? '' : `${count} `}to ${place}${twice ? ` (${twice} already there)` : ''}`);
      tellOthers();
    },
    [clearUpload, progressOf, put, tellOthers],
  );

  // What was moved to another page is no longer this page's
  const own = useMemo(() => (sectionId && items ? items.filter(b => b.sectionId === sectionId) : items), [items, sectionId]);
  return {attach, bring, changeMany, create, duplicate, error, items: own, load, markOpened, remove, renameCollection, save, upload, uploads};
}
export type Bookmarks = ReturnType<typeof useBookmarks>;
