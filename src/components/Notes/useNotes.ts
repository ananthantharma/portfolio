'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {isNoteId, NOWHERE, packPlace, Place, PLACE_COOKIE, placeFromHash, placeToHash, samePlace} from '@/lib/notes/place';
import {type Arrived, type NotesPreload, type Sent, sentPart} from '@/lib/notes/preload';
import {Refused, server} from '@/lib/notes/server';
import {DEFAULT_PEOPLE_NOTE_CLASSES, DEFAULT_PROJECT_NOTE_CLASSES, DEFAULT_VENDOR_NOTE_CLASSES} from '@/lib/vendor-constants';
import type {INoteCategory, INoteClass} from '@/models/NoteCategory';
import type {INotePage} from '@/models/NotePage';
import type {INoteSection} from '@/models/NoteSection';

import {refreshVendorOptions, reloadStaffList} from '../Tasks/TaskExtras';
import {readRecents, RecentPage, saveRecents} from './recents';
import {putAddress} from './shell/backCloses';
import {askFirst, notify} from './shell/feedback';
import type {ItemLook, NotebookKind} from './shell/ItemEditor';

/** A page in a list: everything about it except its text. */
export type PageEntry = INotePage & {summary?: boolean; text?: string};
export interface Lists {
  categories?: INoteCategory[];
  /** Pages of each section */
  pages: Record<string, PageEntry[] | undefined>;
  /** Pages that sit directly in a notebook */
  root: Record<string, PageEntry[] | undefined>;
  /** Sections of each notebook */
  sections: Record<string, INoteSection[] | undefined>;
}
export type ListKey = 'categories' | `pages:${string}` | `root:${string}` | `sections:${string}`;
export type View = 'notes' | 'tasks';
interface At {
  /** A page made a moment ago: its title is ready to be typed */
  freshId?: string | null;
  place: Place;
  /** Open the note at this tab */
  tabId?: string;
  view: View;
}
interface OpenNote {
  failed?: boolean;
  id: string;
  note?: INotePage;
}

const TASKS_HASH = '#/tasks';
/** A list or note younger than this is used as it is; an older one shows at once and is refreshed quietly. */
const FRESH_FOR = 60_000;
const KEPT_NOTES = 12;
const PLACE_KEYS = {categoryId: 'NOTES_SELECTED_CATEGORY', pageId: 'NOTES_SELECTED_PAGE', sectionId: 'NOTES_SELECTED_SECTION'} as const;

const URL_OF = {
  categories: () => '/api/notes/categories?counts=0',
  pages: (id: string) => `/api/notes/pages?sectionId=${id}&summary=1`,
  root: (id: string) => `/api/notes/pages?categoryId=${id}&summary=1`,
  sections: (id: string) => `/api/notes/sections?categoryId=${id}&counts=0`,
};
type Kind = keyof typeof URL_OF;
const partsOf = (key: ListKey) => key.split(':') as [Kind, string];

export const idOf = (value: unknown): string | null => {
  if (!value) return null;
  if (typeof value === 'object' && '_id' in value) return idOf((value as {_id: unknown})._id);
  return String(value);
};

/** Where a whole note lives (its section comes filled in from the server). */
function placeOfNote(note: INotePage): Place | null {
  const section = note.sectionId as unknown as {_id: unknown; categoryId: unknown} | string | null;
  if (section && typeof section === 'object') return {categoryId: idOf(section.categoryId), pageId: idOf(note), sectionId: idOf(section)};
  if (!section && note.categoryId) return {categoryId: idOf(note.categoryId), pageId: idOf(note), sectionId: null};
  return null;
}

export function storedPlace(): Place {
  try {
    const read = (key: string) => {
      const id = localStorage.getItem(key);
      return isNoteId(id) ? id : null;
    };
    const categoryId = read(PLACE_KEYS.categoryId);
    return categoryId ? {categoryId, pageId: read(PLACE_KEYS.pageId), sectionId: read(PLACE_KEYS.sectionId)} : NOWHERE;
  } catch {
    return NOWHERE;
  }
}

function rememberPlace(place: Place) {
  try {
    (Object.keys(PLACE_KEYS) as Array<keyof Place>).forEach(part => {
      const id = place[part];
      if (id) localStorage.setItem(PLACE_KEYS[part], id);
      else localStorage.removeItem(PLACE_KEYS[part]);
    });
  } catch {
    // storage unavailable
  }
  // Lets the server send the right notes along with the page next time (ids only)
  document.cookie = `${PLACE_COOKIE}=${packPlace(place)}; path=/notes; max-age=31536000; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`;
}

/** Where to start: the address, a link to a note, or where they were last time in this browser. */
function startingPoint(preload: NotesPreload | undefined): At {
  const {hash, search} = window.location;
  const params = new URLSearchParams(search);
  if (hash === TASKS_HASH || params.get('view') === 'tasks') return {place: storedPlace(), view: 'tasks'};
  const linked = params.get('pageId');
  // The server already looked up where a linked note lives
  if (linked && preload?.place.pageId === linked) return {place: preload.place, view: 'notes'};
  return {place: placeFromHash(hash) || storedPlace(), view: 'notes'};
}

// The lists a page load brought along are used once; the browser can show the same page again later
const usedPreloads = new Set<string>();
export const isUsed = (preload: NotesPreload) => usedPreloads.has(preload.id);

/**
 * Everything the notes page knows: the lists, the open note, where the person is, and every
 * change they can make. Lists show at once from memory and refresh quietly; changes show
 * before the server answers and are taken back if it says no.
 */
export function useNotes(preload?: NotesPreload, arrived: Arrived = {}) {
  const [early] = useState(() => {
    const here: Lists = {pages: {}, root: {}, sections: {}};
    const later = new Map<ListKey, Promise<unknown[] | null>>();
    if (!preload) return {here, hereKeys: [], later, note: null};
    const {categoryId, pageId, sectionId} = preload.place;
    const hereKeys: ListKey[] = [];
    const take = <T,>(key: ListKey, sent: Sent<T[]>, keep: (items: T[]) => void) => {
      if (sent.later) later.set(key, sent.later);
      if (!sent.here) return;
      hereKeys.push(key);
      keep(sent.here);
    };
    take('categories', sentPart(preload, arrived, 'categories'), items => (here.categories = items));
    if (categoryId) {
      take(`sections:${categoryId}`, sentPart(preload, arrived, 'sections'), items => (here.sections[categoryId] = items));
      take(`root:${categoryId}`, sentPart(preload, arrived, 'rootPages'), items => (here.root[categoryId] = items));
    }
    if (sectionId) take(`pages:${sectionId}`, sentPart(preload, arrived, 'pages'), items => (here.pages[sectionId] = items));
    return {here, hereKeys, later, note: pageId ? {id: pageId, ...sentPart(preload, arrived, 'note')} : null};
  });
  useEffect(() => {
    if (preload) usedPreloads.add(preload.id);
  }, [preload]);

  // ─── Lists ─────────────────────────────────────────────────────────────────
  const [lists, setLists] = useState<Lists>(early.here);
  const listsNow = useRef(lists);
  const [failed, setFailed] = useState<Partial<Record<ListKey, boolean>>>({});
  const requests = useRef(new Map<ListKey, Promise<void>>());
  const loadedAt = useRef(new Map<ListKey, number>(early.hereKeys.map(key => [key, Date.now()])));
  const editedAt = useRef(new Map<ListKey, number>());
  const clock = useRef(0);

  const read = useCallback((key: ListKey) => {
    const [kind, id] = partsOf(key);
    return (kind === 'categories' ? listsNow.current.categories : listsNow.current[kind][id]) as Array<{_id?: unknown}> | undefined;
  }, []);
  const write = useCallback((key: ListKey, items: unknown[]) => {
    const [kind, id] = partsOf(key);
    const next = (kind === 'categories' ? {...listsNow.current, categories: items} : {...listsNow.current, [kind]: {...listsNow.current[kind], [id]: items}}) as Lists;
    listsNow.current = next;
    setLists(next);
  }, []);
  /** Change a list here (does nothing while it hasn't loaded). */
  const change = useCallback(
    <T,>(key: ListKey, update: (items: T[]) => T[]) => {
      const items = read(key) as T[] | undefined;
      if (!items) return;
      const next = update(items);
      if (next === items) return;
      editedAt.current.set(key, ++clock.current);
      write(key, next);
    },
    [read, write],
  );

  const load = useCallback(
    (key: ListKey, force = false): Promise<void> => {
      const running = requests.current.get(key);
      if (running) return running;
      const known = read(key);
      if (known && !force && Date.now() - (loadedAt.current.get(key) || 0) < FRESH_FOR) return Promise.resolve();
      const startedAt = ++clock.current;
      const ask = async () => {
        const [kind, id] = partsOf(key);
        const sent = early.later.get(key);
        early.later.delete(key);
        const items = (sent && (await sent)) || (await server.get<unknown>(URL_OF[kind](id)));
        if (!Array.isArray(items)) throw new Error('Unexpected answer');
        return items as Array<{_id: string}>;
      };
      const request = ask().then(
        items => {
          requests.current.delete(key);
          // Something was changed here while the answer was on its way: ask again
          if ((editedAt.current.get(key) || 0) > startedAt) return load(key, true);
          loadedAt.current.set(key, Date.now());
          // Entries that didn't change keep their identity, so their rows don't redraw
          const before = new Map((read(key) || []).map(item => [String(item._id), item]));
          write(
            key,
            items.map(item => {
              const old = before.get(String(item._id));
              return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
            }),
          );
          setFailed(prev => (prev[key] ? {...prev, [key]: false} : prev));
          return undefined;
        },
        () => {
          requests.current.delete(key);
          if (!read(key)) setFailed(prev => ({...prev, [key]: true}));
        },
      );
      requests.current.set(key, request);
      return request;
    },
    [early, read, write],
  );
  const loadPages = useCallback((sectionId: string) => load(`pages:${sectionId}`), [load]);
  const retry = useCallback((key: ListKey) => void load(key, true), [load]);

  // ─── The open note ─────────────────────────────────────────────────────────
  // Notes opened, saved or pointed at a moment ago, so going back to one is instant
  const noteHere = early.note?.here;
  const kept = useRef(new Map<string, {at: number; promise: Promise<INotePage>; value?: INotePage}>(noteHere ? [[String(noteHere._id), {at: Date.now(), promise: Promise.resolve(noteHere), value: noteHere}]] : []));
  const keepNote = useCallback((note: INotePage, isFresh = true) => {
    const id = String(note._id);
    kept.current.delete(id);
    kept.current.set(id, {at: isFresh ? Date.now() : 0, promise: Promise.resolve(note), value: note});
  }, []);
  const loadNote = useCallback(
    (id: string) => {
      const known = kept.current.get(id);
      if (known && Date.now() - known.at < FRESH_FOR) return known.promise;
      const ask = async () => {
        const sent = early.note?.id === id ? early.note.later : null;
        if (sent) early.note = null;
        const note = (sent && (await sent)) || (await server.get<INotePage>(`/api/notes/pages/${id}`));
        if (!note) throw new Error('Note unavailable');
        return note as INotePage;
      };
      const entry: {at: number; promise: Promise<INotePage>; value?: INotePage} = {at: Date.now(), promise: ask(), value: known?.value};
      entry.promise.then(
        note => {
          entry.value = note;
        },
        () => {
          if (kept.current.get(id) === entry) kept.current.delete(id);
        },
      );
      kept.current.delete(id);
      kept.current.set(id, entry);
      // Only the most recent few (notes with pictures can be large)
      while (kept.current.size > KEPT_NOTES) kept.current.delete(kept.current.keys().next().value as string);
      return entry.promise;
    },
    [early],
  );
  /** Start loading a note the pointer rests on, so it's usually there by the click. */
  const warmNote = useCallback((id: string) => void loadNote(id).catch(() => undefined), [loadNote]);

  // ─── Where they are ────────────────────────────────────────────────────────
  const [at, setAt] = useState<At>(() => startingPoint(preload));
  const [firstHash] = useState(() => window.location.hash);
  const atNow = useRef(at);
  const [open, setOpen] = useState<OpenNote | null>(() => (noteHere && at.place.pageId === String(noteHere._id) ? {id: at.place.pageId, note: noteHere} : null));

  const showNote = useCallback(
    (id: string | null) => {
      if (!id) {
        setOpen(null);
        return;
      }
      const known = kept.current.get(id)?.value;
      setOpen(prev => (prev?.id === id && prev.note ? prev : {id, note: known}));
      loadNote(id).then(
        note => {
          if (atNow.current.place.pageId !== id) return;
          setOpen(prev => (prev?.id === id && prev.note === note ? prev : {id, note}));
          // Moved on another device since: show it where it is now
          const real = placeOfNote(note);
          if (real && !samePlace(real, atNow.current.place)) moveNow.current({...atNow.current, place: real}, true);
        },
        error => {
          if (atNow.current.place.pageId !== id) return;
          if (error instanceof Refused && error.status === 404) {
            moveNow.current({...atNow.current, place: {...atNow.current.place, pageId: null}}, true);
            notify('That note isn’t here any more.', {tone: 'error'});
          } else setOpen(prev => (prev?.id === id && prev.note ? prev : {failed: true, id}));
        },
      );
    },
    [loadNote],
  );

  /** Go somewhere: the address, this browser's memory and the page all follow. */
  const move = useCallback(
    (next: At, replace = false) => {
      const hash = next.view === 'tasks' ? TASKS_HASH : placeToHash(next.place);
      const here = window.location;
      if (here.hash !== hash || here.search) putAddress(here.pathname + hash, replace || here.hash === hash);
      rememberPlace(next.place);
      const {categoryId, pageId, sectionId} = next.place;
      // A section made on another device isn't in the list yet
      if (categoryId && sectionId) {
        const sections = listsNow.current.sections[categoryId];
        if (sections && !sections.some(section => section._id === sectionId)) void load(`sections:${categoryId}`, true);
      }
      if (categoryId && listsNow.current.categories && !listsNow.current.categories.some(notebook => notebook._id === categoryId)) void load('categories', true);
      const changedPage = pageId !== atNow.current.place.pageId;
      atNow.current = next;
      setAt(next);
      if (changedPage) showNote(pageId);
    },
    [load, showNote],
  );
  const moveNow = useRef(move);
  moveNow.current = move;

  const go = useCallback(
    (place: Place, options: {fresh?: boolean; replace?: boolean; tabId?: string} = {}) => {
      const to = place.categoryId ? place : NOWHERE;
      move({freshId: options.fresh ? to.pageId : null, place: to, tabId: options.tabId, view: 'notes'}, options.replace);
    },
    [move],
  );
  const showTasks = useCallback(() => move({place: atNow.current.place, view: 'tasks'}), [move]);
  const showNotes = useCallback(() => move({place: atNow.current.place, view: 'notes'}), [move]);

  const {categoryId, pageId, sectionId} = at.place;
  useEffect(() => void load('categories'), [load]);
  useEffect(() => {
    if (!categoryId) return;
    void load(`sections:${categoryId}`);
    void load(`root:${categoryId}`);
  }, [categoryId, load]);
  useEffect(() => {
    if (sectionId) void load(`pages:${sectionId}`);
  }, [sectionId, load]);

  // The first note, a linked note, and Back/Forward
  const openById = useCallback(
    async (id: string, tabId?: string) => {
      try {
        const note = await loadNote(id);
        const place = placeOfNote(note);
        if (!place) throw new Error('This note has no section');
        go(place, {tabId});
      } catch {
        notify('That note couldn’t be opened.', {tone: 'error'});
      }
    },
    [go, loadNote],
  );
  /** The address has changed (Back, a link): go there. */
  const followAddress = useCallback(() => {
    const {hash} = window.location;
    if (hash === TASKS_HASH) moveNow.current({place: atNow.current.place, view: 'tasks'}, true);
    else {
      const place = placeFromHash(hash);
      if (place) moveNow.current({place, view: 'notes'}, true);
    }
  }, []);
  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get('pageId');
    // It can change between the first drawing and now, when nobody listens for it yet
    if (window.location.hash === firstHash) move(atNow.current, true);
    else followAddress();
    if (preload?.missing) notify('That note isn’t here any more.', {tone: 'error'});
    else if (linked && atNow.current.place.pageId !== linked && isNoteId(linked)) void openById(linked);
    else showNote(atNow.current.place.pageId);
    // Only once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    window.addEventListener('popstate', followAddress);
    return () => window.removeEventListener('popstate', followAddress);
  }, [followAddress]);

  // A notebook or section that was deleted somewhere else: step back to what still exists
  useEffect(() => {
    if (!categoryId) return;
    const {categories, sections} = lists;
    if (categories && !requests.current.has('categories') && !categories.some(notebook => notebook._id === categoryId)) {
      go(NOWHERE, {replace: true});
      return;
    }
    const known = sections[categoryId];
    if (sectionId && known && !requests.current.has(`sections:${categoryId}`) && !known.some(section => section._id === sectionId)) go({...NOWHERE, categoryId}, {replace: true});
  }, [categoryId, go, lists, sectionId]);

  // Coming back to this tab after a while: pick up what changed on the phone or in another tab
  useEffect(() => {
    let left = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') {
        left = Date.now();
        return;
      }
      if (Date.now() - left < FRESH_FOR) return;
      const {place} = atNow.current;
      void load('categories');
      if (place.categoryId) {
        void load(`sections:${place.categoryId}`);
        void load(`root:${place.categoryId}`);
      }
      if (place.sectionId) void load(`pages:${place.sectionId}`);
      if (place.pageId) showNote(place.pageId);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, showNote]);

  // ─── Pages ─────────────────────────────────────────────────────────────────
  const listsWith = useCallback((id: string) => {
    const keys: ListKey[] = [];
    (['pages', 'root'] as const).forEach(kind =>
      Object.entries(listsNow.current[kind]).forEach(([owner, items]) => {
        if (items?.some(page => page._id === id)) keys.push(`${kind}:${owner}`);
      }),
    );
    return keys;
  }, []);
  const findPage = useCallback(
    (id: string) => {
      for (const key of listsWith(id)) {
        const page = (read(key) as PageEntry[]).find(item => item._id === id);
        if (page) return page;
      }
      return undefined;
    },
    [listsWith, read],
  );
  /** Put new details on a page everywhere it shows. Its text is left alone. */
  const mergePage = useCallback(
    (id: string, details: Partial<PageEntry>) => {
      listsWith(id).forEach(key => change<PageEntry>(key, items => items.map(page => (page._id === id ? ({...page, ...details} as PageEntry) : page))));
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const {content: _content, summary: _summary, tabs: _tabs, text: _text, ...rest} = details;
      const entry = kept.current.get(id);
      if (entry?.value) {
        entry.value = {...entry.value, ...rest} as INotePage;
        entry.promise = Promise.resolve(entry.value);
      }
      setOpen(prev => (prev?.id === id && prev.note ? {...prev, note: {...prev.note, ...rest} as INotePage} : prev));
    },
    [change, listsWith],
  );

  /** Change a page's details (name, icon, pin, star…). Shows at once; taken back if saving fails. */
  const updatePage = useCallback(
    async (id: string, changes: Partial<INotePage>) => {
      const before = findPage(id) || kept.current.get(id)?.value;
      mergePage(id, changes);
      try {
        mergePage(id, await server.patch(`/api/notes/pages/${id}`, changes));
      } catch {
        if (before) mergePage(id, Object.fromEntries(Object.keys(changes).map(key => [key, before[key as keyof INotePage]])) as Partial<INotePage>);
        notify('That change couldn’t be saved. Try again.', {tone: 'error'});
      }
    },
    [findPage, mergePage],
  );

  /** The editor saved a note's text. Everything else about the note stays as this page knows it. */
  const noteSaved = useCallback(
    (saved: INotePage) => {
      const id = String(saved._id);
      const {tabs, updatedAt} = saved;
      const known = kept.current.get(id)?.value;
      if (known) keepNote({...known, tabs, updatedAt} as INotePage);
      const bare = (tabs || []).map(tab => ({...tab, content: undefined as unknown as string}));
      listsWith(id).forEach(key => {
        change<PageEntry>(key, items => items.map(page => (page._id === id ? ({...page, tabs: bare, updatedAt} as unknown as PageEntry) : page)));
        // Its words (used by search on vendor pages) are read again the next time the list shows
        loadedAt.current.delete(key);
      });
      setOpen(prev => (prev?.id === id && prev.note ? {id, note: {...prev.note, tabs, updatedAt} as INotePage} : prev));
    },
    [change, keepNote, listsWith],
  );

  const addPage = useCallback(
    async (where: {categoryId: string; sectionId: string | null}, fields: Partial<INotePage> & {title: string}, options: {fresh?: boolean; last?: boolean} = {}) => {
      try {
        const scope = where.sectionId ? {sectionId: where.sectionId} : {categoryId: where.categoryId};
        const page = await server.post<INotePage>('/api/notes/pages', {...fields, ...scope});
        keepNote(page);
        change<PageEntry>(where.sectionId ? `pages:${where.sectionId}` : `root:${where.categoryId}`, items => (options.last ? [...items, page] : [page, ...items]));
        go({...where, pageId: String(page._id)}, {fresh: options.fresh !== false});
        return page;
      } catch {
        notify('The note couldn’t be created. Try again.', {tone: 'error'});
        return null;
      }
    },
    [change, go, keepNote],
  );

  const removePage = useCallback(
    async (page: {_id?: unknown; title: string}) => {
      const id = String(page._id);
      const sure = await askFirst({body: 'Its tabs and text are deleted for good.', confirmLabel: 'Delete', danger: true, title: `Delete “${page.title || 'Untitled'}”?`});
      if (!sure) return;
      try {
        await server.remove(`/api/notes/pages/${id}`);
        listsWith(id).forEach(key => change<PageEntry>(key, items => items.filter(item => item._id !== id)));
        kept.current.delete(id);
        setRecents(prev => saveRecents(prev.filter(item => item.id !== id)));
        if (atNow.current.place.pageId === id) go({...atNow.current.place, pageId: null}, {replace: true});
      } catch {
        notify('The page couldn’t be deleted. Try again.', {tone: 'error'});
      }
    },
    [change, go, listsWith],
  );

  /** Move a page to a section, or (sectionId null) straight into a notebook. An open note stays open. */
  const movePage = useCallback(
    async (id: string, to: {categoryId: string; sectionId: string | null}) => {
      const from = listsWith(id);
      const target: ListKey = to.sectionId ? `pages:${to.sectionId}` : `root:${to.categoryId}`;
      const page = findPage(id) || kept.current.get(id)?.value;
      if (from.length === 1 && from[0] === target) return;
      from.forEach(key => change<PageEntry>(key, items => items.filter(item => item._id !== id)));
      const where = {categoryId: to.sectionId ? null : to.categoryId, sectionId: to.sectionId} as unknown as Partial<INotePage>;
      if (page) change<PageEntry>(target, items => [...items, {...page, ...where} as PageEntry]);
      try {
        await server.patch(`/api/notes/pages/${id}`, where);
        kept.current.delete(id);
        if (atNow.current.place.pageId === id) go({...to, pageId: id}, {replace: true, tabId: atNow.current.tabId});
        const name = to.sectionId
          ? listsNow.current.sections[to.categoryId]?.find(section => section._id === to.sectionId)?.name
          : listsNow.current.categories?.find(notebook => notebook._id === to.categoryId)?.name;
        notify(name ? `Moved to ${name}` : 'Moved');
      } catch {
        notify('The page couldn’t be moved. Try again.', {tone: 'error'});
        from.forEach(key => void load(key, true));
      }
      if (read(target)) void load(target, true);
    },
    [change, findPage, go, listsWith, load, read],
  );

  const saveOrder = useCallback(
    async (key: ListKey, url: string, items: Array<{_id?: unknown}>) => {
      change(key, () => items);
      try {
        await server.put(url, {items: items.map((item, order) => ({id: item._id, order}))});
      } catch {
        notify('The new order couldn’t be saved.', {tone: 'error'});
        void load(key, true);
      }
    },
    [change, load],
  );
  const reorderPages = useCallback((section: string, items: INotePage[]) => saveOrder(`pages:${section}`, '/api/notes/pages/reorder', items), [saveOrder]);
  const reorderRootPages = useCallback((notebook: string, items: INotePage[]) => saveOrder(`root:${notebook}`, '/api/notes/pages/reorder', items), [saveOrder]);
  const reorderSections = useCallback((notebook: string, items: INoteSection[]) => saveOrder(`sections:${notebook}`, '/api/notes/sections/reorder', items), [saveOrder]);
  const reorderNotebooks = useCallback((items: INoteCategory[]) => saveOrder('categories', '/api/notes/categories/reorder', items), [saveOrder]);

  // ─── Sections ──────────────────────────────────────────────────────────────
  const addSection = useCallback(
    async (notebook: string, look: Partial<ItemLook> & {name: string}) => {
      try {
        const section = await server.post<INoteSection>('/api/notes/sections', {categoryId: notebook, color: look.color, icon: look.icon, image: look.image, name: look.name});
        change<INoteSection>(`sections:${notebook}`, items => [...items, section]);
        write(`pages:${section._id}`, []);
        loadedAt.current.set(`pages:${section._id}`, Date.now());
        refreshVendorOptions();
        // Makes a new person selectable in "Assigned to" straight away
        if (listsNow.current.categories?.find(item => item._id === notebook)?.kind === 'people') void reloadStaffList();
        go({categoryId: notebook, pageId: null, sectionId: String(section._id)});
        return section;
      } catch {
        notify(`“${look.name}” couldn’t be added. Try again.`, {tone: 'error'});
        return null;
      }
    },
    [change, go, write],
  );
  const updateSection = useCallback(
    async (section: INoteSection, changes: Partial<INoteSection>) => {
      const key: ListKey = `sections:${section.categoryId}`;
      const apply = (details: Partial<INoteSection>) => change<INoteSection>(key, items => items.map(item => (item._id === section._id ? ({...item, ...details} as INoteSection) : item)));
      apply(changes);
      try {
        apply(await server.put(`/api/notes/sections/${section._id}`, changes));
        refreshVendorOptions();
      } catch {
        apply(section);
        notify('That change couldn’t be saved. Try again.', {tone: 'error'});
      }
    },
    [change],
  );
  const removeSection = useCallback(
    async (section: INoteSection) => {
      const id = String(section._id);
      const notebook = String(section.categoryId);
      const kind = listsNow.current.categories?.find(item => item._id === notebook)?.kind;
      const pages = listsNow.current.pages[id]?.length;
      const sure = await askFirst({
        body: `${pages ? `Its ${pages === 1 ? 'page is' : `${pages} pages are`} deleted too` : 'Its pages are deleted too'}${kind && kind !== 'standard' ? ', with its details and files' : ''}. This can’t be undone.`,
        confirmLabel: 'Delete',
        danger: true,
        title: `Delete “${section.name}”?`,
      });
      if (!sure) return;
      try {
        await server.remove(`/api/notes/sections/${id}`);
        change<INoteSection>(`sections:${notebook}`, items => items.filter(item => item._id !== id));
        refreshVendorOptions();
        if (atNow.current.place.sectionId === id) go({...NOWHERE, categoryId: notebook}, {replace: true});
      } catch {
        notify(`“${section.name}” couldn’t be deleted. Try again.`, {tone: 'error'});
      }
    },
    [change, go],
  );
  /** People brought in from a list on a People notebook. */
  const sectionsAdded = useCallback(
    (notebook: string, added: INoteSection[]) => {
      change<INoteSection>(`sections:${notebook}`, items => [...items, ...added]);
      refreshVendorOptions();
    },
    [change],
  );

  // ─── Notebooks ─────────────────────────────────────────────────────────────
  const addNotebook = useCallback(
    async (look: ItemLook) => {
      try {
        const {color, icon, image, kind, name} = look;
        const notebook = await server.post<INoteCategory>('/api/notes/categories', {color, icon, image, kind, name});
        change<INoteCategory>('categories', items => [...items, notebook]);
        go({...NOWHERE, categoryId: String(notebook._id)});
      } catch {
        notify(`“${look.name}” couldn’t be added. Try again.`, {tone: 'error'});
      }
    },
    [change, go],
  );
  /** Notebook settings used by vendor, project and people pages. Failures are the caller's to show. */
  const updateNotebook = useCallback(
    async (id: string, changes: {kind?: NotebookKind; noteClasses?: INoteClass[]; noteSort?: string}) => {
      const apply = (details: Partial<INoteCategory>) => change<INoteCategory>('categories', items => items.map(item => (item._id === id ? ({...item, ...details} as INoteCategory) : item)));
      // Sort changes feel instant; note types wait for the server so new ones get their ids
      if (changes.noteSort) apply({noteSort: changes.noteSort});
      const saved = await server.put<INoteCategory>(`/api/notes/categories/${id}`, changes);
      apply({kind: saved.kind, noteClasses: saved.noteClasses, noteSort: saved.noteSort});
      if (changes.kind) refreshVendorOptions();
      return saved.noteClasses || [];
    },
    [change],
  );
  const renameNotebook = useCallback(
    async (notebook: INoteCategory, look: ItemLook) => {
      const apply = (details: Partial<INoteCategory>) =>
        change<INoteCategory>('categories', items => items.map(item => (item._id === notebook._id ? ({...item, ...details} as INoteCategory) : item)));
      const {color, icon, image, name} = look;
      apply({color, icon, image, name});
      try {
        await server.put(`/api/notes/categories/${notebook._id}`, {color, icon, image, name});
      } catch {
        apply(notebook);
        notify('That change couldn’t be saved. Try again.', {tone: 'error'});
      }
    },
    [change],
  );
  const changeKind = useCallback(
    async (notebook: INoteCategory, kind: NotebookKind) => {
      if (kind === (notebook.kind || 'standard')) return;
      const body = {
        people: 'Each section becomes a person page with their details, the tasks you’ve assigned them, talking points and notes. Each person also appears under “Assigned to” on tasks. Your pages stay as they are.',
        project: 'Each section becomes a project page with contacts, tasks, links, agreements and notes. Your pages stay as they are.',
        standard: 'Sections go back to holding pages. Vendor, project and people details are kept, and come back if you switch again.',
        vendor: 'Each section becomes a vendor page with an org chart, contacts, tasks, links, agreements and notes. Your pages stay as they are.',
      }[kind];
      const what = {people: 'a People notebook', project: 'a project notebook', standard: 'a regular notebook', vendor: 'a vendor notebook'}[kind];
      if (!(await askFirst({body, confirmLabel: 'Change it', title: `Make “${notebook.name}” ${what}?`}))) return;
      const classes = {people: DEFAULT_PEOPLE_NOTE_CLASSES, project: DEFAULT_PROJECT_NOTE_CLASSES, standard: undefined, vendor: DEFAULT_VENDOR_NOTE_CLASSES}[kind];
      try {
        await updateNotebook(String(notebook._id), {kind, ...(classes && !notebook.noteClasses?.length ? {noteClasses: classes} : {})});
        void reloadStaffList();
      } catch {
        notify('The notebook type couldn’t be changed. Try again.', {tone: 'error'});
      }
    },
    [updateNotebook],
  );
  const removeNotebook = useCallback(
    async (notebook: INoteCategory) => {
      const id = String(notebook._id);
      const sure = await askFirst({body: 'Its sections and pages go with it. This can’t be undone.', confirmLabel: 'Delete', danger: true, title: `Delete “${notebook.name}”?`});
      if (!sure) return;
      try {
        await server.remove(`/api/notes/categories/${id}`);
        change<INoteCategory>('categories', items => items.filter(item => item._id !== id));
        refreshVendorOptions();
        if (atNow.current.place.categoryId === id) go(NOWHERE, {replace: true});
      } catch {
        notify(`“${notebook.name}” couldn’t be deleted. Try again.`, {tone: 'error'});
      }
    },
    [change, go],
  );

  // ─── New notes ─────────────────────────────────────────────────────────────
  /** A blank page that needs no choosing: Other Notes › Other. */
  const quickNote = useCallback(async () => {
    try {
      let notebook = listsNow.current.categories?.find(item => item.name === 'Other Notes');
      if (!notebook) {
        notebook = await server.post<INoteCategory>('/api/notes/categories', {name: 'Other Notes'});
        const made = notebook;
        change<INoteCategory>('categories', items => [...items, made]);
      }
      const key: ListKey = `sections:${notebook._id}`;
      await load(key, true);
      let section = (read(key) as INoteSection[] | undefined)?.find(item => item.name === 'Other');
      if (!section) {
        section = await server.post<INoteSection>('/api/notes/sections', {categoryId: notebook._id, name: 'Other'});
        const made = section;
        change<INoteSection>(key, items => [...items, made]);
      }
      await addPage({categoryId: String(notebook._id), sectionId: String(section._id)}, {title: 'New Note'});
    } catch {
      notify('The note couldn’t be created. Try again.', {tone: 'error'});
    }
  }, [addPage, change, load, read]);
  /** In the open section, else the open notebook, else a quick note. */
  const newNote = useCallback(() => {
    const {categoryId: notebook, sectionId: section} = atNow.current.place;
    if (notebook) return addPage({categoryId: notebook, sectionId: section}, {title: 'New Page'});
    return quickNote();
  }, [addPage, quickNote]);

  /** A result from search, a flagged list or a reminder: a note, a section or a notebook. */
  const openResult = useCallback(
    (item: INotePage, tabId?: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const found = item as any;
      if (found.type === 'section') {
        const notebook = idOf(found.sectionId?.categoryId);
        go({categoryId: notebook, pageId: null, sectionId: String(found.title).startsWith('[Section]') ? idOf(found) : null});
        return;
      }
      const place = placeOfNote(item);
      if (place?.categoryId) go(place, {tabId});
      else void openById(String(idOf(item)), tabId);
    },
    [go, openById],
  );

  // ─── Recently opened ───────────────────────────────────────────────────────
  const [recents, setRecents] = useState<RecentPage[]>(readRecents);
  const notebook = useMemo(() => lists.categories?.find(item => item._id === categoryId), [categoryId, lists.categories]);
  const section = useMemo(() => (categoryId ? lists.sections[categoryId]?.find(item => item._id === sectionId) : undefined), [categoryId, lists.sections, sectionId]);
  const note = open && open.id === pageId ? open.note : undefined;
  const pageTitle = note?.title;
  useEffect(() => {
    if (!pageId || !note || !notebook || (sectionId && !section)) return;
    setRecents(prev => {
      const known = prev[0]?.id === pageId ? prev[0] : null;
      const entry: RecentPage = {
        categoryId: String(notebook._id),
        categoryName: notebook.name,
        id: pageId,
        sectionId: section ? String(section._id) : '',
        sectionName: section?.name || '',
        timestamp: known?.timestamp || Date.now(),
        title: pageTitle || 'Untitled',
      };
      if (known && JSON.stringify(known) === JSON.stringify(entry)) return prev;
      return saveRecents([entry, ...prev.filter(item => item.id !== pageId)]);
    });
    // Recorded once everything has loaded, and kept right when something is renamed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?._id, notebook?.name, pageId, pageTitle, section?.name, sectionId]);

  // One object that never changes, so lists and pages that get it only redraw for their own data
  const actions = useMemo(
    () => ({
      addNotebook,
      addPage,
      addSection,
      changeKind,
      go,
      loadPages,
      movePage,
      newNote,
      noteSaved,
      openById,
      openResult,
      quickNote,
      readNote: loadNote,
      removeNotebook,
      removePage,
      removeSection,
      renameNotebook,
      reorderNotebooks,
      reorderPages,
      reorderRootPages,
      reorderSections,
      retry,
      retryNote: showNote,
      sectionsAdded,
      showNotes,
      showTasks,
      updateNotebook,
      updatePage,
      updateSection,
      warmNote,
    }),
    [
      addNotebook,
      addPage,
      addSection,
      changeKind,
      go,
      loadNote,
      loadPages,
      movePage,
      newNote,
      noteSaved,
      openById,
      openResult,
      quickNote,
      removeNotebook,
      removePage,
      removeSection,
      renameNotebook,
      reorderNotebooks,
      reorderPages,
      reorderRootPages,
      reorderSections,
      retry,
      sectionsAdded,
      showNote,
      showNotes,
      showTasks,
      updateNotebook,
      updatePage,
      updateSection,
      warmNote,
    ],
  );

  return {
    actions,
    at,
    failed,
    lists,
    /** The whole open note; undefined while it loads */
    note,
    notebook,
    noteFailed: !!(open && open.id === pageId && open.failed),
    recents,
    section,
  };
}
export type Notes = ReturnType<typeof useNotes>;
export type NotesActions = Notes['actions'];
