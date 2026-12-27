'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {
  ArrowDownToLine,
  ArrowDownUp,
  ArrowUpRight,
  Bookmark,
  CheckSquare,
  ChevronDown,
  ClipboardPaste,
  Copy,
  FileText,
  FolderInput,
  Hash,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Paperclip,
  Pencil,
  Plus,
  Rows3,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, {useContext, useEffect, useMemo, useRef, useState} from 'react';

import {addedAt, type Bm, type BmType, domainOf, filesOf, hasLink, hrefOf, isTyping, linkKey, looksLikeUrl, pageCollection, readClipboard, readTransfer, type Scope, typeOf, UNSORTED} from '@/lib/bookmarksClient';
import {downloadFromDrive} from '@/lib/driveTransfer';

import {linkIcon, useVendorOptions, type VendorOption} from '../../Tasks/TaskExtras';
import {OpenVendorContext} from '../../Tasks/WorkspaceNavigation';
import AskText from '../shell/AskText';
import {notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {type Anchor, type MenuEntry, Popover, useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {CloseButton, type FrameControls, MaxButton, type Pasted, useIsOnTop, usePasteAnywhere} from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './Bookmarks.module.css';
import Editor, {type Draft, draftOf, type EditorHandle} from './Editor';
import Item, {hrefFor, type ItemActions, type Layout, sourceOf} from './Item';
import {Lightbox, pagesByKind, SiteIcon} from './parts';
import Rail, {type Shelf, type View} from './Rail';
import {type Bookmarks, plural, useBookmarks, words} from './useBookmarks';

type Kind = 'any' | BmType;
type Sort = 'alpha' | 'newest' | 'smart' | 'used';

const LAYOUTS: {Icon: typeof List; id: Layout; label: string}[] = [
  {Icon: LayoutGrid, id: 'cards', label: 'Cards'},
  {Icon: Rows3, id: 'list', label: 'List'},
  {Icon: List, id: 'headlines', label: 'Headlines'},
  {Icon: ImageIcon, id: 'moodboard', label: 'Moodboard'},
];
const SORTS: {id: Sort; label: string}[] = [
  {id: 'smart', label: 'Favourites first'},
  {id: 'used', label: 'Most opened'},
  {id: 'newest', label: 'Newest'},
  {id: 'alpha', label: 'By name'},
];
const BY: Record<Sort, (a: Bm, b: Bm) => number> = {
  alpha: (a, b) => a.title.localeCompare(b.title),
  newest: (a, b) => addedAt(b) - addedAt(a),
  smart: (a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (b.lastOpenedAt || addedAt(b)) - (a.lastOpenedAt || addedAt(a)),
  used: (a, b) => (b.openCount || 0) - (a.openCount || 0) || a.title.localeCompare(b.title),
};

const read = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : (JSON.parse(value) as T);
  } catch {
    return fallback;
  }
};
/** A choice that is still there the next time. */
function useKept<T>(key: string, first: () => T) {
  const [value, setValue] = useState(first);
  const set = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  };
  return [value, set] as const;
}
const firstLayout = (): Layout => {
  const kept = read<string>('BOOKMARKS_LAYOUT_V2', read<string>('BOOKMARKS_LAYOUT', 'cards'));
  return LAYOUTS.some(l => l.id === kept) ? (kept as Layout) : 'cards';
};
const tally = (list: (string | null | undefined)[]) => {
  const counts = new Map<string, number>();
  list.forEach(name => name && counts.set(name, (counts.get(name) || 0) + 1));
  return [...counts.entries()];
};

/** Links, pictures and documents, in collections and on project, vendor and person pages. */
export default function BookmarksWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const pages = useVendorOptions();
  const actions = useBookmarks(isOpen, id => pages?.find(p => p._id === id)?.name || 'the page');
  if (!isOpen) return null;
  return (
    <Window height="min(860px, 92dvh)" label="Bookmarks" maxKey="BOOKMARKS_WINDOW_MAX" onClose={onClose} width="1240px">
      {frame => <Board actions={actions} frame={frame} pages={pages} />}
    </Window>
  );
}

function Board({actions, frame, pages}: {actions: Bookmarks; frame: FrameControls; pages: VendorOption[] | null}) {
  const {items} = actions;
  const [view, setKeptView] = useKept<View>('BOOKMARKS_VIEW', () => read<View>('BOOKMARKS_VIEW', 'all'));
  const [sort, setSort] = useKept<Sort>('BOOKMARKS_SORT', () => read<Sort>('BOOKMARKS_SORT', 'smart'));
  const [layout, setLayout] = useKept<Layout>('BOOKMARKS_LAYOUT_V2', firstLayout);
  const [kind, setKind] = useState<Kind>('any');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [pane, setPane] = useState<{id: string | null; start: Draft} | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const [asking, setAsking] = useState<{anchor: Anchor; what: 'collection' | 'move' | 'tag'} | null>(null);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const {menu, next: nextMenu, open: openMenu} = useMenu();
  const openPage = useContext(OpenVendorContext);
  const isOnTop = useIsOnTop();
  const isTouch = useMedia('(pointer: coarse)');
  const isNarrow = useMedia('(max-width: 760px)');

  const search = useRef<HTMLInputElement>(null);
  const editor = useRef<EditorHandle>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pickFor = useRef<Bm | null>(null);
  const lastChosen = useRef<string | null>(null);

  const setView = (next: View) => {
    setKeptView(next);
    setChosen(new Set());
    setSheet(null);
  };
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) search.current?.focus();
  }, []);

  // ─── What there is, and what of it is shown ────────────────────────────────
  const real = useMemo(() => (items || []).filter(b => !b.pending), [items]);
  const pageOf = useMemo(() => new Map((pages || []).map(p => [p._id, p])), [pages]);
  const collection = view.startsWith('cat:') ? view.slice(4) : null;
  const pageId = view.startsWith('page:') ? view.slice(5) : null;
  const page = pageId ? pageOf.get(pageId) : undefined;
  const favorites = useMemo(() => real.filter(b => b.favorite).sort(BY.used), [real]);
  const shelf = useMemo<Shelf>(() => {
    const collections = tally(real.map(b => b.category || 'Other')).sort((a, b) => a[0].localeCompare(b[0]));
    // A new collection, or one that was just emptied, is there while you are in it
    if (collection && !collections.some(([name]) => name === collection)) collections.push([collection, 0]);
    const kept = tally(real.map(b => b.sectionId));
    if (pageId && !kept.some(([id]) => id === pageId)) kept.push([pageId, 0]);
    return {
      collections: collections.filter(([name]) => name !== UNSORTED),
      counts: {all: real.length, favorites: favorites.length, recent: real.filter(b => b.lastOpenedAt).length, unsorted: collections.find(([name]) => name === UNSORTED)?.[1] || 0},
      pages: kept.map(([id, count]) => ({count, id, page: pageOf.get(id)})).sort((a, b) => (a.page?.kind || 'z').localeCompare(b.page?.kind || 'z') || (a.page?.name || '').localeCompare(b.page?.name || '')),
      tags: tally(real.flatMap(b => b.tags || [])).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    };
  }, [collection, favorites, pageId, pageOf, real]);
  const names = useMemo(() => shelf.collections.map(([name]) => name), [shelf]);

  const inView = useMemo(
    () =>
      (items || []).filter(b => {
        if (view === 'favorites') return !!b.favorite;
        if (view === 'recent') return !!b.lastOpenedAt;
        if (collection) return (b.category || 'Other') === collection;
        if (pageId) return b.sectionId === pageId;
        return view === 'all' || (b.tags || []).includes(view.slice(4));
      }),
    [collection, items, pageId, view],
  );
  const kinds = useMemo(() => new Map(tally(inView.map(typeOf))), [inView]);
  const shown = useMemo(() => {
    const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = inView.filter(b => {
      if (kind !== 'any' && typeOf(b) !== kind) return false;
      if (!asked.length) return true;
      const text = [b.title, b.url, b.description, b.notes, b.category, b.siteName, pageOf.get(b.sectionId || '')?.name, ...(b.tags || []).map(tag => `#${tag}`), ...filesOf(b).map(f => f.name)].join(' ').toLowerCase();
      return asked.every(word => text.includes(word));
    });
    const sorted = [...list].sort(view === 'recent' ? (a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) : BY[sort]);
    // What is being saved is always on top
    return [...sorted.filter(b => b.pending), ...sorted.filter(b => !b.pending)];
  }, [inView, kind, pageOf, query, sort, view]);
  const pictures = useMemo(() => shown.filter(b => b.kind === 'image' && !b.pending), [shown]);

  const heading = view === 'all' ? 'All bookmarks' : view === 'favorites' ? 'Favourites' : view === 'recent' ? 'Recently opened' : collection || (pageId ? page?.name || 'A page that was removed' : `#${view.slice(4)}`);
  const scopeOf = (v: View): Scope => {
    if (v.startsWith('cat:')) return {category: v.slice(4)};
    if (v.startsWith('page:')) return {category: pageCollection(pageOf.get(v.slice(5))?.kind), sectionId: v.slice(5)};
    return {category: UNSORTED};
  };
  const scope = scopeOf(view);
  const place = page?.name || scope.category;
  const link = looksLikeUrl(query) ? query.trim() : null;
  const known = link ? real.find(b => hasLink(b) && linkKey(b.url) === linkKey(link)) : undefined;

  // ─── What can be done ──────────────────────────────────────────────────────
  const bring = (got: ReturnType<typeof readTransfer>, where = scope) => {
    if (!got.urls.length && !got.images.length && !got.files.length) return false;
    void actions.bring(got, where);
    return true;
  };
  const saveLink = () => {
    if (!link) return;
    bring({files: [], images: [], urls: [link]});
    setQuery('');
  };
  const pasteClipboard = async () => {
    try {
      if (!bring(await readClipboard())) notify('There is no link or picture on the clipboard.', {tone: 'error'});
    } catch {
      notify('The browser didn’t allow it. Press Ctrl+V instead.', {tone: 'error'});
    }
  };
  /** Opens the pane, once the one that is open agrees to go. */
  const startPane = async (id: string | null, start: Draft) => {
    if (pane && !(await editor.current?.leave())) return;
    setShownId(null);
    setPane({id, start});
  };
  const startNew = (with_: Partial<Draft> = {}) => void startPane(null, {...draftOf({...scope, favorite: view === 'favorites'}), ...with_});
  const edit = (b: Bm) => void startPane(b._id, draftOf(b));
  const open = (b: Bm) => {
    const href = hrefFor(b);
    if (b.kind === 'image') setShownId(b._id);
    else if (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
      actions.markOpened(b);
    } else edit(b);
  };
  const copy = (text: string, done: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => notify(done))
      .catch(() => notify('It couldn’t be copied.', {tone: 'error'}));
  const download = async (b: Bm) => {
    try {
      const {id, mimeType, name} = filesOf(b)[0];
      await downloadFromDrive({id, mimeType, name});
      actions.markOpened(b);
    } catch (cause) {
      notify(words(cause), {tone: 'error'});
    }
  };
  const remove = (ids: string[]) => {
    if (pane?.id && ids.includes(pane.id)) setPane(null);
    if (shownId && ids.includes(shownId)) setShownId(null);
    setChosen(new Set());
    actions.remove(ids);
  };
  const ids = [...chosen];
  const chosenItems = real.filter(b => chosen.has(b._id));
  const move = (what: string[], to: string) => {
    void actions.changeMany(what, {category: to}, what.length > 1 ? `Moved ${what.length} to ${to}` : `Moved to ${to}`);
    setChosen(new Set());
  };
  const putOnPage = (what: string[], id: string | null) => {
    void actions.changeMany(what, {sectionId: id}, id ? `Saved to ${pageOf.get(id)?.name || 'the page'}` : 'Taken off its page');
    setChosen(new Set());
  };
  const choose = (b: Bm, isRange: boolean) => {
    const order = shown.filter(each => !each.pending).map(each => each._id);
    const from = lastChosen.current ? order.indexOf(lastChosen.current) : -1;
    const to = order.indexOf(b._id);
    const next = new Set(chosen);
    if (isRange && from >= 0 && chosen.size) order.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(id => next.add(id));
    else if (!next.delete(b._id)) next.add(b._id);
    lastChosen.current = b._id;
    setChosen(next);
  };

  // ─── Menus ─────────────────────────────────────────────────────────────────
  const moveEntries = (anchor: Anchor, what: string[], now?: string): MenuEntry[] => [
    ...[UNSORTED, ...names].map(name => ({checked: now === undefined ? undefined : name === now, label: name, onSelect: () => move(what, name)})),
    {kind: 'separator'},
    {
      Icon: Plus,
      label: 'New collection…',
      onSelect: () => {
        setChosen(new Set(what));
        setAsking({anchor, what: 'move'});
      },
    },
  ];
  const pageEntries = (what: string[], now?: string | null): MenuEntry[] => [
    now !== undefined && {checked: !now, label: 'No page', onSelect: () => putOnPage(what, null)},
    ...pagesByKind(pages).flatMap<MenuEntry>(group => [{kind: 'heading', label: group.label}, ...group.pages.map(p => ({checked: p._id === now, Icon: linkIcon(p.kind), label: p.name, onSelect: () => putOnPage(what, p._id)}))]),
  ];
  const itemMenu = (e: React.MouseEvent, b: Bm) => {
    const anchor: Anchor = e.type === 'contextmenu' ? {x: e.clientX, y: e.clientY} : (e.currentTarget as HTMLElement);
    const isPicture = b.kind === 'image';
    openMenu(
      e,
      [
        {Icon: isPicture ? ImageIcon : ArrowUpRight, label: isPicture ? 'View' : 'Open', onSelect: () => open(b)},
        hasLink(b) && {Icon: Copy, label: 'Copy link', onSelect: () => void copy(hrefOf(b.url), 'Link copied')},
        hasLink(b) && {Icon: Hash, label: 'Copy as Markdown', onSelect: () => void copy(`[${b.title}](${hrefOf(b.url)})`, 'Copied as a Markdown link')},
        !!b.description?.trim() && {Icon: FileText, label: 'Copy the description', onSelect: () => void copy(b.description.trim(), 'Description copied')},
        filesOf(b).length > 0 && {Icon: ArrowDownToLine, label: 'Download', onSelect: () => void download(b)},
        {kind: 'separator'},
        {Icon: Pencil, label: 'Edit', onSelect: () => edit(b)},
        {Icon: Star, label: b.favorite ? 'Remove from favourites' : 'Add to favourites', onSelect: () => void actions.save(b, {favorite: !b.favorite})},
        {Icon: FolderInput, hint: b.category, label: 'Move to…', onSelect: () => nextMenu(anchor, moveEntries(anchor, [b._id], b.category), 'Move to')},
        !!pages?.length && {Icon: Link2, hint: pageOf.get(b.sectionId || '')?.name, label: 'Save to a page…', onSelect: () => nextMenu(anchor, pageEntries([b._id], b.sectionId || null), 'Save to a page')},
        !isPicture && {
          Icon: Paperclip,
          label: 'Attach files…',
          onSelect: () => {
            pickFor.current = b;
            picker.current?.click();
          },
        },
        {Icon: Copy, label: 'Duplicate', onSelect: () => actions.duplicate(b)},
        {Icon: CheckSquare, label: 'Select', onSelect: () => choose(b, false)},
        {kind: 'separator'},
        {Icon: Trash2, danger: true, label: 'Delete', onSelect: () => remove([b._id])},
      ],
      `What to do with ${b.title}`,
      e.type === 'contextmenu' ? 'start' : 'end',
    );
  };
  const on = useStable<ItemActions>({
    attach: (b, files) => void actions.attach(b, files),
    choose,
    copy: b => void copy(hrefOf(b.url), 'Link copied'),
    edit,
    menu: itemMenu,
    open,
    opened: actions.markOpened,
    show: setView,
    star: b => void actions.save(b, {favorite: !b.favorite}),
  });

  const upload = () => {
    pickFor.current = null;
    picker.current?.click();
  };
  const addEntries: MenuEntry[] = [
    {Icon: ClipboardPaste, hint: 'Ctrl V', label: 'Paste what I copied', onSelect: () => void pasteClipboard()},
    {Icon: Upload, label: 'Upload files…', onSelect: upload},
  ];

  // ─── Keys and pastes ───────────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !isOnTop() || shownId || (e.target instanceof Element && e.target.closest('dialog'))) return;
    const isIn = isTyping(e.target);
    if (e.key === 'Escape') {
      if (pane) void editor.current?.leave();
      else if (chosen.size) setChosen(new Set());
      else if (query) setQuery('');
      else return;
    } else if (isIn || pane) return;
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') setChosen(new Set(shown.filter(b => !b.pending).map(b => b._id)));
    else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === 'Delete' && chosen.size) remove(ids);
    else if (e.key === '/') search.current?.focus();
    else if (e.key === 'n') startNew();
    else if (/^[1-9]$/.test(e.key) && favorites[Number(e.key) - 1]) open(favorites[Number(e.key) - 1]);
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  const onPaste = (e: Pasted) => {
    const got = readTransfer(e.clipboardData);
    const files = [...got.images, ...got.files];
    if (pane && files.length) editor.current?.addFiles(files);
    // In a field, words are meant for the field; a picture can only be meant for the window
    else if ((isTyping(e.target) || pane) && !files.length) return;
    else if (!bring(got)) return;
    e.preventDefault();
  };
  usePasteAnywhere(onPaste);

  const dropOnRail = (v: View, data: DataTransfer) => {
    const b = real.find(each => each._id === data.getData('text/bookmark-id'));
    if (!b) return void bring(readTransfer(data), scopeOf(v));
    const what = chosen.has(b._id) ? ids : [b._id];
    if (v.startsWith('cat:')) move(what, v.slice(4));
    else if (v.startsWith('page:')) putOnPage(what, v.slice(5));
    else void actions.changeMany(what, {favorite: true}, 'Added to favourites');
  };
  const isForWindow = (e: React.DragEvent) => !e.dataTransfer.types.includes('text/bookmark-id') && ['Files', 'text/uri-list'].some(type => e.dataTransfer.types.includes(type));

  const goTo =
    openPage &&
    ((p: VendorOption) => {
      frame.close();
      openPage(p._id, p.categoryId);
    });
  const rail = (isSheet: boolean) => (
    <Rail
      isSheet={isSheet}
      onDrop={dropOnRail}
      onGo={goTo || undefined}
      onNew={e => setAsking({anchor: isSheet && sheet ? sheet : e.currentTarget as HTMLElement, what: 'collection'})}
      onRename={(from, to) => {
        void actions.renameCollection(from, to);
        if (collection === from) setView(`cat:${to}`);
      }}
      onView={setView}
      shelf={shelf}
      view={view}
    />
  );
  const item = pane?.id ? real.find(b => b._id === pane.id) : undefined;
  const isSelecting = chosen.size > 0;
  const count = shown.filter(b => !b.pending).length;

  return (
    <div
      className={styles.window}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDragOver={e => {
        if (isForWindow(e)) e.preventDefault();
      }}
      // A bookmark or a group under the mouse takes it itself
      onDragOverCapture={e => setIsOver(isForWindow(e) && !(e.target as Element).closest('[data-takes="true"]'))}
      onDrop={e => {
        const got = readTransfer(e.dataTransfer);
        const files = [...got.images, ...got.files];
        if (e.dataTransfer.types.includes('text/bookmark-id')) return;
        if (pane && files.length) editor.current?.addFiles(files);
        else if (!bring(got)) return;
        e.preventDefault();
      }}
      onDropCapture={() => setIsOver(false)}>
      <header className={lib.head}>
        <h2>
          <Bookmark /> Bookmarks
        </h2>
        <label className={ui.search}>
          <Search />
          <input
            aria-label="Search, or paste a link to save it"
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Enter') return;
              if (link && !known) saveLink();
              else if (known || shown[0]) open(known || shown[0]);
            }}
            placeholder="Search, or paste a link to save it"
            ref={search}
            type="search"
            value={query}
          />
          {query ? (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          ) : (
            !isNarrow && <kbd className={ui.kbd}>/</kbd>
          )}
        </label>
        <div className={lib.ends}>
          {!isNarrow && <Segments label="Layout" onChange={setLayout} options={LAYOUTS} value={layout} />}
          <div className={lib.split}>
            <button aria-label="New bookmark" className={`${ui.btn} ${ui.primary}`} data-tip-keys="N" onClick={() => startNew()} type="button">
              <Plus /> New
            </button>
            <button aria-label="More ways to add" className={`${ui.btn} ${ui.primary}`} onClick={e => openMenu(e, addEntries, 'More ways to add', 'end')} type="button">
              <ChevronDown />
            </button>
          </div>
          {!isNarrow && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
          <CloseButton onClose={frame.close} />
        </div>
      </header>

      <div className={lib.body}>
        {!isNarrow && rail(false)}
        <main className={lib.main}>
          {isSelecting ? (
            <div className={`${lib.bar} ${lib.chosen}`}>
              <b>{chosen.size} selected</b>
              {chosen.size < count && (
                <button className={ui.btn} onClick={() => setChosen(new Set(shown.filter(b => !b.pending).map(b => b._id)))} type="button">
                  Select all {count}
                </button>
              )}
              <span className={lib.gap} />
              <button className={ui.btn} onClick={e => openMenu(e, moveEntries(e.currentTarget, ids), 'Move to')} type="button">
                <FolderInput /> Move to
              </button>
              {!!pages?.length && (
                <button className={ui.btn} onClick={e => openMenu(e, pageEntries(ids), 'Save to a page')} type="button">
                  <Link2 /> Save to a page
                </button>
              )}
              {pageId && (
                <button className={ui.btn} onClick={() => putOnPage(ids, null)} type="button">
                  Take off this page
                </button>
              )}
              <button className={ui.btn} onClick={e => setAsking({anchor: e.currentTarget, what: 'tag'})} type="button">
                <Hash /> Tag
              </button>
              <button
                className={ui.btn}
                onClick={() => {
                  const isOn = !chosenItems.every(b => b.favorite);
                  void actions.changeMany(ids, {favorite: isOn}, isOn ? 'Added to favourites' : 'Removed from favourites');
                }}
                type="button">
                <Star /> {chosenItems.every(b => b.favorite) ? 'Unstar' : 'Star'}
              </button>
              <button className={ui.btn} onClick={() => remove(ids)} type="button">
                <Trash2 /> Delete
              </button>
              <button aria-label="Select none" className={ui.iconBtn} data-tip="Select none" data-tip-keys="Esc" onClick={() => setChosen(new Set())} type="button">
                <X />
              </button>
            </div>
          ) : (
            <div className={lib.bar}>
              {isNarrow ? (
                <button aria-expanded={!!sheet} className={`${ui.btn} ${ui.outline}`} onClick={e => setSheet(sheet ? null : e.currentTarget)} type="button">
                  {heading} <ChevronDown />
                </button>
              ) : (
                <h3>
                  <span>{heading}</span>
                  <small>{count}</small>
                </h3>
              )}
              {page && goTo && !isNarrow && (
                <button className={ui.btn} onClick={() => goTo(page)} type="button">
                  Open the page <ArrowUpRight />
                </button>
              )}
              <Segments
                label="Show"
                onChange={next => {
                  setKind(next);
                  setChosen(new Set());
                }}
                options={[
                  {id: 'any', label: 'All'},
                  {count: kinds.get('link'), id: 'link', label: 'Links'},
                  {count: kinds.get('image'), id: 'image', label: 'Pictures'},
                  {count: kinds.get('file'), id: 'file', label: 'Files'},
                ]}
                value={kind}
              />
              <span className={lib.gap} />
              <button
                className={ui.btn}
                onClick={e =>
                  openMenu(
                    e,
                    [
                      isNarrow && {kind: 'heading', label: 'Layout'},
                      ...(isNarrow ? LAYOUTS.map(({Icon, id, label}) => ({checked: layout === id, Icon, label, onSelect: () => setLayout(id)})) : []),
                      isNarrow && {kind: 'heading', label: 'Order'},
                      ...SORTS.map(({id, label}) => ({checked: sort === id, label, onSelect: () => setSort(id)})),
                    ],
                    'Order',
                    'end',
                  )
                }
                type="button">
                <ArrowDownUp /> {SORTS.find(s => s.id === sort)?.label}
              </button>
            </div>
          )}

          <div className={lib.scroll}>
            {link && (
              <div className={styles.offer}>
                <Link2 />
                <p>
                  {known ? (
                    <>
                      Already saved as <b>{known.title}</b>
                    </>
                  ) : (
                    <>
                      Save <b>{domainOf(link)}</b> to {place}
                    </>
                  )}
                </p>
                <button className={ui.btn} onClick={() => (known ? edit(known) : startNew({url: link}))} type="button">
                  {known ? 'Edit it' : 'Edit first'}
                </button>
                {!known && (
                  <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Enter" onClick={saveLink} type="button">
                    Save it
                  </button>
                )}
              </div>
            )}
            {view === 'all' && kind === 'any' && !query && favorites.length > 0 && (
              <div aria-label="Favourites" className={styles.quick} role="group">
                {favorites.slice(0, 12).map((b, i) => (
                  <button aria-label={`Open ${b.title}`} data-tip={sourceOf(b)} data-tip-keys={i < 9 ? String(i + 1) : undefined} key={b._id} onClick={() => open(b)} onContextMenu={e => itemMenu(e, b)} type="button">
                    <SiteIcon b={b} size={18} />
                    <span>{b.title}</span>
                  </button>
                ))}
              </div>
            )}
            {actions.error && !items && (
              <div className={lib.empty} role="alert">
                <b>Your bookmarks couldn’t be loaded</b>
                <p>{actions.error}</p>
                <button className={`${ui.btn} ${ui.primary}`} onClick={() => void actions.load()} type="button">
                  Try again
                </button>
              </div>
            )}
            {!items && !actions.error && (
              <div aria-label="Loading" className={styles.loading} role="status">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => (
                  <i key={i} />
                ))}
              </div>
            )}
            {items && !shown.length && !link && (
              <div className={lib.empty}>
                <b>{query ? `Nothing matches “${query.trim()}”` : view === 'favorites' ? 'No favourites yet' : view === 'recent' ? 'Nothing opened yet' : pageId ? `Nothing saved to ${heading} yet` : 'Nothing here yet'}</b>
                {!query && <p>{view === 'favorites' ? 'Star a bookmark to have it at the top, one click or one number key away.' : view === 'recent' ? 'What you open from here is listed with the latest first.' : 'Copy a link or a picture and press Ctrl+V, or drop files here.'}</p>}
                {!query && view !== 'recent' && view !== 'favorites' && (
                  <button className={`${ui.btn} ${ui.outline}`} onClick={() => void pasteClipboard()} type="button">
                    <ClipboardPaste /> Paste what I copied
                  </button>
                )}
              </div>
            )}
            {shown.length > 0 && (
              <ul className={styles.items} data-layout={layout}>
                {shown.map(b => (
                  <Item
                    b={b}
                    isChoosing={isSelecting}
                    isChosen={chosen.has(b._id)}
                    isTouch={isTouch}
                    key={b._id}
                    layout={layout}
                    on={on}
                    page={pageId ? undefined : pageOf.get(b.sectionId || '')}
                    progress={b.pending ? actions.uploads[b._id]?.progress : undefined}
                  />
                ))}
              </ul>
            )}
          </div>
        </main>
        {pane && (!pane.id || item) && (
          <Editor
            actions={actions}
            collections={names}
            item={item}
            key={pane.id || 'new'}
            onClose={() => {
              setPane(null);
              if (link) setQuery('');
            }}
            onDelete={b => remove([b._id])}
            onShow={b => setShownId(b._id)}
            pages={pages}
            ref={editor}
            start={pane.start}
            tags={shelf.tags.map(([tag]) => tag)}
          />
        )}
        {isOver && <div className={lib.drop}>{pane ? 'Drop to add it to this bookmark' : `Drop to save to ${place}`}</div>}
      </div>

      <input
        hidden
        multiple
        onChange={e => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (pickFor.current) void actions.attach(pickFor.current, files);
          else bring({files: files.filter(f => !f.type.startsWith('image/')), images: files.filter(f => f.type.startsWith('image/')), urls: []});
        }}
        ref={picker}
        type="file"
      />
      {menu}
      {sheet && isNarrow && (
        <Popover anchor={sheet} label="Collections" onClose={() => setSheet(null)}>
          {rail(true)}
        </Popover>
      )}
      {asking && (
        <AskText
          align={asking.what === 'collection' ? 'start' : 'end'}
          anchor={asking.anchor}
          label={asking.what === 'tag' ? 'Tag' : 'Name of the collection'}
          onClose={() => setAsking(null)}
          onDone={text => {
            if (asking.what === 'move') move(ids, text);
            else if (asking.what === 'collection') setView(`cat:${text}`);
            else void actions.changeMany(ids, {addTags: [text.replace(/^#/, '')]}, `Tagged ${plural(ids.length, 'bookmark')}`);
          }}
          suggestions={asking.what === 'tag' ? shelf.tags.map(([tag]) => tag) : undefined}
        />
      )}
      {shownId && <Lightbox id={shownId} list={pictures.some(b => b._id === shownId) ? pictures : real.filter(b => b._id === shownId)} onClose={() => setShownId(null)} onEdit={edit} onId={setShownId} />}
    </div>
  );
}

