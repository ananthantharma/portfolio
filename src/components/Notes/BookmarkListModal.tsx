/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// Bookmarks: links, pictures and documents, kept in collections and on project / vendor / person pages.
// Paste or drop anything into the window to save it; links get their page's picture and summary.
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardPaste,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FolderInput,
  Hash,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  Library,
  Link2,
  List as ListIcon,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Rows3,
  Search,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, {useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {
  addedAt,
  ago,
  Bm,
  bmApi,
  BmDraft,
  BmFile,
  BmType,
  BOOKMARK_DRIVE_FOLDER,
  domainOf,
  dotOf,
  filesOf,
  hasLink,
  hrefOf,
  isTyping,
  linkKey,
  looksLikeUrl,
  pageCollection,
  pendingItem,
  readClipboard,
  readTransfer,
  saveFile,
  saveImage,
  saveLink,
  Scope,
  sizeOf,
  titleFromUrl,
  typeOf,
  UNSORTED,
} from '@/lib/bookmarksClient';
import {driveViewPath} from '@/lib/driveFiles';
import {downloadFromDrive, uploadToDrive} from '@/lib/driveTransfer';

import {linkIcon, useVendorOptions} from '../Tasks/TaskExtras';
import {OpenVendorContext} from '../Tasks/WorkspaceNavigation';
import {Cover, FileChip, GREEN, Lightbox, PagePicker, SiteIcon, TagEditor} from './bookmarkParts';

// ── Types ──────────────────────────────────────────────────────────────────
type Draft = {
  title: string;
  url: string;
  category: string;
  description: string;
  notes: string;
  tags: string[];
  favorite: boolean;
  attachments: BmFile[];
  cover: string;
  siteName: string;
  sectionId: string | null;
};
type View = 'all' | 'favorites' | 'recent' | `cat:${string}` | `tag:${string}` | `page:${string}`;
type Sort = 'smart' | 'alpha' | 'newest' | 'used';
type Layout = 'cards' | 'list' | 'headlines' | 'moodboard';
type TypeFilter = 'any' | BmType;

interface BookmarkListModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LAYOUTS: {id: Layout; label: string; icon: React.ReactNode}[] = [
  {id: 'cards', label: 'Cards', icon: <LayoutGrid className="h-4 w-4" />},
  {id: 'list', label: 'List', icon: <Rows3 className="h-4 w-4" />},
  {id: 'headlines', label: 'Headlines', icon: <ListIcon className="h-4 w-4" />},
  {id: 'moodboard', label: 'Moodboard', icon: <ImageIcon className="h-4 w-4" />},
];
const TYPES: {id: TypeFilter; label: string}[] = [
  {id: 'any', label: 'All'},
  {id: 'link', label: 'Links'},
  {id: 'image', label: 'Pictures'},
  {id: 'file', label: 'Files'},
];

// ── Helpers ────────────────────────────────────────────────────────────────
const read = <T,>(k: string, f: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? f : (JSON.parse(v) as T);
  } catch {
    return f;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // storage unavailable
  }
};
const emptyDraft = (category = UNSORTED, sectionId: string | null = null): Draft => ({
  title: '',
  url: '',
  category,
  description: '',
  notes: '',
  tags: [],
  favorite: false,
  attachments: [],
  cover: '',
  siteName: '',
  sectionId,
});
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── Window ─────────────────────────────────────────────────────────────────
export default function BookmarkListModal({isOpen, onClose}: BookmarkListModalProps) {
  const [items, setItems] = useState<Bm[]>([]);
  const itemsRef = useRef<Bm[]>([]);
  itemsRef.current = items;
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setViewState] = useState<View>('all');
  const [type, setTypeState] = useState<TypeFilter>('any');
  const [query, setQuery] = useState('');
  const [sort, setSortState] = useState<Sort>('smart');
  const [layout, setLayoutState] = useState<Layout>('cards');
  const downOnBackdrop = useRef(false);
  const [drawer, setDrawer] = useState<{id: string | null; draft: Draft; files: File[]} | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [uploads, setUploads] = useState<Record<string, {name: string; progress: number}>>({});
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const [menu, setMenu] = useState<{id: string; x: number; y: number} | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showAllTags, setShowAllTags] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileTarget = useRef<string | 'new-entries' | 'draft'>('new-entries');
  const dragDepth = useRef(0);
  const pages = useVendorOptions();
  const openPage = useContext(OpenVendorContext);

  useEffect(() => {
    const v = read<string>('BOOKMARKS_VIEW', 'all');
    setViewState((v === 'files' ? 'all' : v) as View);
    if (v === 'files') setTypeState('file');
    setSortState(read<Sort>('BOOKMARKS_SORT', 'smart'));
    const l = read<string>('BOOKMARKS_LAYOUT_V2', read<string>('BOOKMARKS_LAYOUT', 'cards'));
    setLayoutState((l === 'grid' ? 'cards' : LAYOUTS.some(x => x.id === l) ? l : 'cards') as Layout);
  }, []);
  const setView = (v: View) => (setViewState(v), write('BOOKMARKS_VIEW', v), setSelected(new Set()));
  const setType = (t: TypeFilter) => (setTypeState(t), setSelected(new Set()));
  const setSort = (s: Sort) => (setSortState(s), write('BOOKMARKS_SORT', s));
  const setLayout = (l: Layout) => (setLayoutState(l), write('BOOKMARKS_LAYOUT_V2', l));

  const flash = useCallback((text: string, error = false) => {
    setToast({text, error});
    setTimeout(() => setToast(t => (t?.text === text ? null : t)), error ? 6000 : 2600);
  }, []);

  // ── Loading (and moving old browser-only pins to real favourites) ─────────
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let list = await bmApi.list();
      if (!read('bookmark-pins-moved', false)) {
        const pins = new Set(read<string[]>('bookmark-pins', []));
        const toStar = list.filter(b => pins.has(b._id) && !b.favorite);
        await Promise.all(toStar.map(b => bmApi.update(b._id, {favorite: true}).catch(() => undefined)));
        if (toStar.length) list = list.map(b => (pins.has(b._id) ? {...b, favorite: true} : b));
        write('bookmark-pins-moved', true);
      }
      setItems(prev => [...prev.filter(b => b.pending), ...list]);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your bookmarks');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    void load();
    const t = setTimeout(() => searchRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [isOpen, load]);

  // ── Derived lists ─────────────────────────────────────────────────────────
  const real = useMemo(() => items.filter(b => !b.pending), [items]);
  const categories = useMemo(() => {
    const m = new Map<string, number>();
    real.forEach(b => m.set(b.category || 'Other', (m.get(b.category || 'Other') || 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [real]);
  const collections = categories.filter(([c]) => c !== UNSORTED);
  const unsortedCount = categories.find(([c]) => c === UNSORTED)?.[1] || 0;
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    real.forEach(b => (b.tags || []).forEach(t => m.set(t, (m.get(t) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [real]);
  const pageById = useMemo(() => new Map((pages || []).map(p => [p._id, p])), [pages]);
  const savedPages = useMemo(() => {
    const m = new Map<string, number>();
    real.forEach(b => b.sectionId && m.set(b.sectionId, (m.get(b.sectionId) || 0) + 1));
    return [...m.entries()]
      .map(([id, n]) => ({id, n, page: pageById.get(id)}))
      .sort((a, b) => (a.page?.kind || 'z').localeCompare(b.page?.kind || 'z') || (a.page?.name || '').localeCompare(b.page?.name || ''));
  }, [real, pageById]);
  const favorites = useMemo(() => real.filter(b => b.favorite).sort((a, b) => (b.openCount || 0) - (a.openCount || 0) || a.title.localeCompare(b.title)), [real]);
  const counts = useMemo(() => ({all: real.length, favorites: favorites.length, recent: real.filter(b => b.lastOpenedAt).length}), [real, favorites]);

  const inView = useMemo(
    () =>
      items.filter(b => {
        if (view === 'favorites' && !b.favorite) return false;
        if (view === 'recent' && !b.lastOpenedAt) return false;
        if (view.startsWith('cat:') && (b.category || 'Other') !== view.slice(4)) return false;
        if (view.startsWith('tag:') && !(b.tags || []).includes(view.slice(4))) return false;
        if (view.startsWith('page:') && b.sectionId !== view.slice(5)) return false;
        return true;
      }),
    [items, view],
  );
  const typeCounts = useMemo(() => {
    const c = {any: inView.length, link: 0, image: 0, file: 0};
    inView.forEach(b => c[typeOf(b)]++);
    return c;
  }, [inView]);
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = inView.filter(b => {
      if (type !== 'any' && typeOf(b) !== type) return false;
      if (!words.length) return true;
      const page = b.sectionId ? pageById.get(b.sectionId)?.name : '';
      const hay = [b.title, b.url, b.description, b.notes, b.category, b.siteName, page, ...(b.tags || []).map(t => `#${t}`), ...filesOf(b).map(f => f.name)].join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    });
    const by: Record<Sort, (a: Bm, b: Bm) => number> = {
      smart: (a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (b.lastOpenedAt || addedAt(b)) - (a.lastOpenedAt || addedAt(a)),
      alpha: (a, b) => a.title.localeCompare(b.title),
      newest: (a, b) => addedAt(b) - addedAt(a),
      used: (a, b) => (b.openCount || 0) - (a.openCount || 0) || a.title.localeCompare(b.title),
    };
    const sorted = [...list].sort(view === 'recent' ? (a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) : by[sort]);
    // Things being saved right now always sit at the top
    return [...sorted.filter(b => b.pending), ...sorted.filter(b => !b.pending)];
  }, [inView, type, query, sort, view, pageById]);
  const pictures = useMemo(() => shown.filter(b => b.kind === 'image' && !b.pending), [shown]);

  const currentCategory = view.startsWith('cat:') ? view.slice(4) : null;
  const currentPage = view.startsWith('page:') ? view.slice(5) : null;
  const currentPageInfo = currentPage ? pageById.get(currentPage) : undefined;
  const viewTitle =
    view === 'all'
      ? 'All bookmarks'
      : view === 'favorites'
        ? 'Favourites'
        : view === 'recent'
          ? 'Recently opened'
          : currentCategory
            ? currentCategory
            : currentPage
              ? currentPageInfo?.name || 'Page'
              : `#${view.slice(4)}`;
  const saveCategory = currentCategory || (currentPage ? pageCollection(currentPageInfo?.kind) : UNSORTED);
  const saveScope = (): Scope => ({category: saveCategory, sectionId: currentPage});
  const scopeLabel = currentPage ? currentPageInfo?.name || 'this page' : saveCategory;
  const typedUrl = looksLikeUrl(query) ? query.trim() : null;
  const already = typedUrl ? real.find(b => hasLink(b) && linkKey(b.url) === linkKey(typedUrl)) : undefined;

  // ── Actions ───────────────────────────────────────────────────────────────
  const patchLocal = (id: string, p: Partial<Bm>) => setItems(prev => prev.map(b => (b._id === id ? {...b, ...p} : b)));
  const save = async (id: string, p: BmDraft, undo?: Partial<Bm>) => {
    patchLocal(id, p as Partial<Bm>);
    try {
      const r = await bmApi.update(id, p);
      if (r?.icon) patchLocal(id, {icon: r.icon});
    } catch (e) {
      if (undo) patchLocal(id, undo);
      flash(e instanceof Error ? e.message : 'Not saved', true);
    }
  };
  const markOpened = (b: Bm) => {
    patchLocal(b._id, {openCount: (b.openCount || 0) + 1, lastOpenedAt: Date.now()});
    void bmApi.update(b._id, {opened: true}).catch(() => undefined);
  };
  const open = (b: Bm) => {
    if (b.pending) return;
    if (b.kind === 'image') return setLightbox(b._id);
    if (hasLink(b)) window.open(hrefOf(b.url), '_blank', 'noopener,noreferrer');
    else {
      const f = filesOf(b)[0];
      if (!f) return startEdit(b);
      window.open(driveViewPath(f.id), '_blank', 'noopener,noreferrer');
    }
    markOpened(b);
  };
  const download = async (b: Bm, f: BmFile) => {
    if (busyFile) return;
    setBusyFile(f.id);
    try {
      await downloadFromDrive({id: f.id, name: f.name, mimeType: f.mimeType});
      markOpened(b);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not download the file', true);
    } finally {
      setBusyFile(null);
    }
  };
  const toggleFav = (b: Bm) => void save(b._id, {favorite: !b.favorite}, {favorite: b.favorite});
  const copyText = (key: string, text: string, done: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(key);
        setTimeout(() => setCopied(c => (c === key ? null : c)), 1500);
        flash(done);
      })
      .catch(() => flash('Couldn’t copy', true));
  const copy = (b: Bm, markdown = false) => copyText(b._id, markdown ? `[${b.title}](${hrefOf(b.url)})` : hrefOf(b.url), markdown ? 'Copied as a Markdown link' : 'Link copied');
  const copyDescription = (b: Bm) => (b.description?.trim() ? copyText(`desc:${b._id}`, b.description.trim(), 'Description copied') : flash('This bookmark has no description', true));
  const remove = async (b: Bm) => {
    const files = filesOf(b).length;
    if (!confirm(`Delete “${b.title}”?${files ? `\n\nIts ${files === 1 ? 'file stays' : `${files} files stay`} in your Google Drive (folder “${BOOKMARK_DRIVE_FOLDER}”).` : ''}`)) return;
    setItems(prev => prev.filter(x => x._id !== b._id));
    if (drawer?.id === b._id) setDrawer(null);
    if (lightbox === b._id) setLightbox(null);
    try {
      await bmApi.remove(b._id);
    } catch (e) {
      setItems(prev => [b, ...prev]);
      flash(e instanceof Error ? e.message : 'Could not delete', true);
    }
  };
  const duplicate = async (b: Bm) => {
    const d: BmDraft = {
      title: `${b.title} (copy)`,
      url: b.url,
      category: b.category,
      description: b.description,
      notes: b.notes || '',
      tags: b.tags || [],
      attachments: b.attachments || [],
      cover: b.cover || '',
      siteName: b.siteName || '',
      sectionId: b.sectionId || null,
    };
    try {
      const r = await bmApi.create(d);
      setItems(prev => [{...(d as Bm), _id: r.id, icon: r.icon, added_timestamp: String(Math.floor(Date.now() / 1000))}, ...prev]);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not duplicate', true);
    }
  };
  const moveTo = (b: Bm, category: string) => {
    if (b.category === category) return;
    void save(b._id, {category}, {category: b.category});
    flash(`Moved to ${category}`);
  };
  const setPage = (b: Bm, sectionId: string | null) => {
    if ((b.sectionId || null) === sectionId) return;
    void save(b._id, {sectionId}, {sectionId: b.sectionId || null});
    flash(sectionId ? `Saved to ${pageById.get(sectionId)?.name || 'the page'}` : 'Removed from its page');
  };

  /** Uploads files to Google Drive; returns what was stored. */
  const uploadFiles = async (key: string, files: File[]): Promise<BmFile[]> => {
    const done: BmFile[] = [];
    for (const file of files) {
      setUploads(u => ({...u, [key]: {name: file.name, progress: 0}}));
      try {
        const meta = await uploadToDrive(file, BOOKMARK_DRIVE_FOLDER, progress => setUploads(u => ({...u, [key]: {name: file.name, progress}})));
        done.push({id: meta.id, name: meta.name || file.name, mimeType: meta.mimeType || file.type, size: file.size, webViewLink: meta.webViewLink, addedAt: Date.now()});
      } catch (e) {
        flash(`${file.name}: ${e instanceof Error ? e.message : 'upload failed'}`, true);
      }
    }
    clearUpload(key);
    return done;
  };
  const clearUpload = (key: string) =>
    setUploads(u => {
      const next = {...u};
      delete next[key];
      return next;
    });
  /** Files added to an existing bookmark are saved to Drive straight away. */
  const attachTo = async (b: Bm, files: File[]) => {
    if (!files.length) return;
    const got = await uploadFiles(b._id, files);
    if (!got.length) return;
    const fresh = itemsRef.current.find(x => x._id === b._id) || b;
    const next = [...(fresh.attachments || []), ...got];
    await save(b._id, {attachments: next});
    setDrawer(d => (d && d.id === b._id ? {...d, draft: {...d.draft, attachments: next}} : d));
    flash(got.length === 1 ? `“${got[0].name}” attached` : `${got.length} files attached`);
  };

  /**
   * Save whatever was pasted or dropped: links (with their page preview), pictures and files.
   * Each shows up straight away as a placeholder and fills in when it's saved.
   */
  const ingest = async ({urls, images, files}: {urls: string[]; images: File[]; files: File[]}, scope: Scope = saveScope()) => {
    const known = new Map(itemsRef.current.filter(b => hasLink(b)).map(b => [linkKey(b.url), b]));
    const fresh = urls.filter(u => !known.has(linkKey(u)));
    const dupes = urls.length - fresh.length;
    if (!fresh.length && !images.length && !files.length) {
      if (dupes) {
        const b = known.get(linkKey(urls[0]));
        flash(dupes === 1 && b ? `Already saved: ${b.title}` : 'Those links are already saved');
      }
      return;
    }
    const replace = (pid: string, b: Bm) => setItems(prev => prev.map(x => (x._id === pid ? b : x)));
    const drop = (pid: string) => setItems(prev => prev.filter(x => x._id !== pid));
    const base = {category: scope.category, sectionId: scope.sectionId || null};
    let ok = 0;

    const linkJobs = fresh.map(async u => {
      const p = pendingItem({...base, url: hrefOf(u), title: domainOf(u)});
      setItems(prev => [p, ...prev]);
      try {
        replace(p._id, await saveLink(u, scope));
        ok++;
      } catch (e) {
        drop(p._id);
        flash(`${domainOf(u)}: ${e instanceof Error ? e.message : 'not saved'}`, true);
      }
    });
    const fileJobs = [...images, ...files].map(f => {
      const isImg = f.type.startsWith('image/');
      const local = isImg ? URL.createObjectURL(f) : '';
      const p = pendingItem({...base, kind: isImg ? 'image' : undefined, title: f.name.replace(/\.[^.]+$/, ''), cover: local, attachments: isImg ? [] : [{id: 'x', name: f.name, mimeType: f.type, size: f.size}]});
      setItems(prev => [p, ...prev]);
      return {f, p, isImg, local};
    });
    // Uploads go one at a time (kinder to Google Drive); links are fetched together
    const uploadsDone = (async () => {
      for (const {f, p, isImg, local} of fileJobs) {
        const onProgress = (progress: number) => setUploads(u => ({...u, [p._id]: {name: f.name, progress}}));
        try {
          replace(p._id, isImg ? await saveImage(f, scope, onProgress) : await saveFile(f, scope, onProgress));
          ok++;
        } catch (e) {
          drop(p._id);
          flash(`${f.name}: ${e instanceof Error ? e.message : 'not saved'}`, true);
        } finally {
          clearUpload(p._id);
          if (local) setTimeout(() => URL.revokeObjectURL(local), 4000);
        }
      }
    })();
    await Promise.all([...linkJobs, uploadsDone]);
    if (ok) flash(`Saved ${plural(ok, 'item')} to ${scope.category}${scope.sectionId ? ` · ${pageById.get(scope.sectionId)?.name || 'page'}` : ''}${dupes ? ` (${dupes} already saved)` : ''}`);
  };
  const pasteFromClipboard = async () => {
    try {
      const got = await readClipboard();
      if (!got.urls.length && !got.images.length) return flash('No link or picture on the clipboard', true);
      await ingest(got);
    } catch {
      flash('The browser didn’t allow reading the clipboard. Press Ctrl+V instead.', true);
    }
  };
  const pickFiles = (target: string | 'new-entries' | 'draft') => {
    fileTarget.current = target;
    fileInput.current?.click();
  };
  const detach = (b: Bm, f: BmFile) => {
    if (!confirm(`Remove “${f.name}” from this bookmark?\n\nThe file stays in your Google Drive.`)) return;
    if (b.kind === 'file' && b.driveFileId === f.id) return flash('This entry is the document itself. Delete the entry instead.', true);
    const next = (b.attachments || []).filter(a => a.id !== f.id);
    void save(b._id, {attachments: next}, {attachments: b.attachments});
    setDrawer(d => (d && d.id === b._id ? {...d, draft: {...d.draft, attachments: next}} : d));
  };

  // ── Several at once ───────────────────────────────────────────────────────
  const selectedItems = real.filter(b => selected.has(b._id));
  const toggleSelect = (id: string) =>
    setSelected(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const bulk = async (set: {category?: string; sectionId?: string | null; favorite?: boolean; addTags?: string[]}, message: string) => {
    const ids = [...selected];
    if (!ids.length) return;
    const before = items;
    setItems(prev =>
      prev.map(b =>
        selected.has(b._id)
          ? {
              ...b,
              ...(set.category ? {category: set.category} : {}),
              ...(set.sectionId !== undefined ? {sectionId: set.sectionId} : {}),
              ...(set.favorite !== undefined ? {favorite: set.favorite} : {}),
              ...(set.addTags ? {tags: [...new Set([...(b.tags || []), ...set.addTags])]} : {}),
            }
          : b,
      ),
    );
    try {
      await bmApi.bulkUpdate(ids, set);
      // Moved items may leave this view, so start a fresh selection
      if (set.category || set.sectionId !== undefined) setSelected(new Set());
      flash(message);
    } catch (e) {
      setItems(before);
      flash(e instanceof Error ? e.message : 'Not saved', true);
    }
  };
  const bulkDelete = async () => {
    const ids = [...selected];
    if (!ids.length || !confirm(`Delete ${plural(ids.length, 'bookmark')}?\n\nAny files stay in your Google Drive (folder “${BOOKMARK_DRIVE_FOLDER}”).`)) return;
    const before = items;
    setItems(prev => prev.filter(b => !selected.has(b._id)));
    setSelected(new Set());
    try {
      await bmApi.bulkDelete(ids);
      flash(`Deleted ${plural(ids.length, 'bookmark')}`);
    } catch (e) {
      setItems(before);
      flash(e instanceof Error ? e.message : 'Could not delete', true);
    }
  };

  // ── Drawer (new and edit) ─────────────────────────────────────────────────
  const startNew = (prefill: Partial<Draft> = {}) => setDrawer({id: null, draft: {...emptyDraft(saveCategory, currentPage), favorite: view === 'favorites', ...prefill}, files: []});
  const startEdit = (b: Bm) => {
    if (b.pending) return;
    setLightbox(null);
    setDrawer({
      id: b._id,
      draft: {
        title: b.title,
        url: hasLink(b) ? b.url : '',
        category: b.category,
        description: b.description || '',
        notes: b.notes || '',
        tags: b.tags || [],
        favorite: !!b.favorite,
        attachments: b.attachments || [],
        cover: b.cover || '',
        siteName: b.siteName || '',
        sectionId: b.sectionId || null,
      },
      files: [],
    });
  };
  const setDraft = (p: Partial<Draft>) => setDrawer(d => (d ? {...d, draft: {...d.draft, ...p}} : d));
  const refreshPreview = async () => {
    if (!drawer?.draft.url.trim() || previewing) return;
    setPreviewing(true);
    const meta = await bmApi.preview(hrefOf(drawer.draft.url.trim()));
    setPreviewing(false);
    setDrawer(d =>
      d
        ? {
            ...d,
            draft: {
              ...d.draft,
              title: d.draft.title.trim() ? d.draft.title : meta.title || titleFromUrl(d.draft.url),
              description: d.draft.description.trim() ? d.draft.description : meta.description || '',
              cover: meta.image || d.draft.cover,
              siteName: meta.siteName || d.draft.siteName,
            },
          }
        : d,
    );
    if (!meta.title && !meta.image) flash('That page has no preview to read', true);
  };
  const submit = async () => {
    if (!drawer || saving) return;
    const d = drawer.draft;
    const editing = drawer.id ? items.find(x => x._id === drawer.id) : undefined;
    const isImage = editing?.kind === 'image';
    const url = d.url.trim() ? (looksLikeUrl(d.url) && !/^[a-z]+:/i.test(d.url.trim()) ? `https://${d.url.trim()}` : d.url.trim()) : '';
    const title = d.title.trim() || (url ? titleFromUrl(url) : drawer.files[0]?.name.replace(/\.[^.]+$/, '') || '');
    if (!title) return flash('Give it a name or a link', true);
    if (!isImage && !url && !d.attachments.length && !drawer.files.length) return flash('Add a link or attach a file', true);
    setSaving(true);
    try {
      const common = {title, category: d.category.trim() || UNSORTED, description: d.description, notes: d.notes, tags: d.tags, favorite: d.favorite, cover: d.cover, siteName: d.siteName, sectionId: d.sectionId};
      if (editing) {
        await save(editing._id, {...common, url: isImage || (editing.kind === 'file' && !url) ? editing.url : url, attachments: d.attachments});
      } else {
        // A new link with no preview yet: read it now
        let extra: Partial<Draft> = {};
        if (url && !d.cover) {
          const meta = await bmApi.preview(url);
          extra = {cover: meta.image || '', siteName: meta.siteName || '', description: d.description || meta.description || ''};
        }
        const files = drawer.files.length ? await uploadFiles('draft', drawer.files) : [];
        const body: BmDraft = {...common, ...extra, url, attachments: [...d.attachments, ...files]};
        const r = await bmApi.create(body);
        setItems(prev => [{...(body as Bm), _id: r.id, icon: r.icon, added_timestamp: String(Math.floor(Date.now() / 1000))}, ...prev]);
        if (looksLikeUrl(query) && linkKey(query) === linkKey(url)) setQuery('');
        flash('Saved');
      }
      setDrawer(null);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Not saved', true);
    } finally {
      setSaving(false);
    }
  };

  const renameCategory = async (from: string, to: string) => {
    setRenaming(null);
    const name = to.trim();
    if (!name || name === from) return;
    setItems(prev => prev.map(b => (b.category === from ? {...b, category: name} : b)));
    if (view === `cat:${from}`) setView(`cat:${name}`);
    try {
      await bmApi.renameCategory(from, name);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Not renamed', true);
      void load();
    }
  };
  const newCollection = () => {
    const name = prompt('Name the new collection')?.trim();
    if (!name) return;
    if (selected.size) void bulk({category: name}, `Moved ${plural(selected.size, 'item')} to ${name}`);
    else {
      setView(`cat:${name}`);
      flash(`“${name}” is ready. Paste or drop things here to fill it.`);
    }
  };

  // ── Keyboard and paste ────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (lightbox) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (menu) return setMenu(null);
        if (renaming) return setRenaming(null);
        if (drawer) return setDrawer(null);
        if (selected.size) return setSelected(new Set());
        if (query) return setQuery('');
        return onClose();
      }
      if (isTyping(e.target) || drawer) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(new Set(shown.filter(b => !b.pending).map(b => b._id)));
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Delete' && selected.size) {
        e.preventDefault();
        void bulkDelete();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'n') {
        e.preventDefault();
        startNew();
      } else if (/^[1-9]$/.test(e.key) && favorites[Number(e.key) - 1]) {
        e.preventDefault();
        open(favorites[Number(e.key) - 1]);
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || drawer || lightbox) return;
      const got = readTransfer(e.clipboardData);
      if (!got.urls.length && !got.images.length && !got.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      void ingest(got);
    };
    window.addEventListener('keydown', onKey);
    // Capture first, so a page underneath (like a Saved tab) doesn't save the same paste too
    window.addEventListener('paste', onPaste, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste, true);
    };
  });
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  if (!isOpen || !mounted) return null;
  const menuItem = menu ? items.find(b => b._id === menu.id) : undefined;
  const draftItem = drawer?.id ? items.find(b => b._id === drawer.id) : undefined;
  const selecting = selected.size > 0;
  const field = 'h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-0 text-[13px] outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]';

  // ── Pieces that use the window's state ────────────────────────────────────
  const railBtn = (v: View, label: string, icon: React.ReactNode, count?: number, extra?: React.ReactNode) => (
    <div
      className={`group/rail flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
        view === v ? 'bg-white font-semibold text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-zinc-200' : 'font-medium text-zinc-600 hover:bg-white/70 hover:text-zinc-900'
      }`}
      key={v}
      {...dropToRail(v)}>
      <button className="flex min-w-0 flex-1 items-center gap-2.5" onClick={() => setView(v)} type="button">
        {icon}
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      </button>
      {extra}
      {count !== undefined && count > 0 && <span className={`text-[11px] tabular-nums text-zinc-400 ${extra ? 'group-hover/rail:hidden' : ''}`}>{count}</span>}
    </div>
  );
  /** Drag a card onto a collection or page in the sidebar to move it there. */
  function dropToRail(v: View) {
    const target = v.startsWith('cat:') ? {category: v.slice(4)} : v.startsWith('page:') ? {sectionId: v.slice(5)} : v === 'favorites' ? {favorite: true} : null;
    if (!target) return {};
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes('text/bookmark-id')) return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).style.background = '#e7efe1';
      },
      onDragLeave: (e: React.DragEvent) => ((e.currentTarget as HTMLElement).style.background = ''),
      onDrop: (e: React.DragEvent) => {
        (e.currentTarget as HTMLElement).style.background = '';
        const id = e.dataTransfer.getData('text/bookmark-id');
        const b = itemsRef.current.find(x => x._id === id);
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        if (selected.has(id) && selected.size > 1) {
          void bulk(target, `Updated ${plural(selected.size, 'item')}`);
          return;
        }
        if ('category' in target && target.category) moveTo(b, target.category);
        else if ('sectionId' in target) setPage(b, target.sectionId || null);
        else if (!b.favorite) toggleFav(b);
      },
    };
  }

  const openMenu = (b: Bm, x: number, y: number) => setMenu({id: b._id, x: Math.min(x, window.innerWidth - 240), y: Math.min(y, window.innerHeight - 440)});
  const itemProps = (b: Bm) =>
    b.pending
      ? {}
      : {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes('Files') || b.kind === 'image') return;
            e.preventDefault();
            e.stopPropagation();
            setDropOn(b._id);
          },
          onDragLeave: (e: React.DragEvent) => {
            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropOn(d => (d === b._id ? null : d));
          },
          onDrop: (e: React.DragEvent) => {
            if (!e.dataTransfer.files?.length || b.kind === 'image') return;
            e.preventDefault();
            e.stopPropagation();
            setDropOn(null);
            dragDepth.current = 0;
            setDragging(false);
            void attachTo(b, [...e.dataTransfer.files]);
          },
          onContextMenu: (e: React.MouseEvent) => {
            if (isTyping(e.target)) return;
            e.preventDefault();
            openMenu(b, e.clientX, e.clientY);
          },
          onClick: (e: React.MouseEvent) => {
            if ((e.target as HTMLElement).closest('a,button,input')) return;
            if (selecting || e.ctrlKey || e.metaKey || e.shiftKey) {
              e.preventDefault();
              toggleSelect(b._id);
            } else open(b);
          },
          draggable: true,
          onDragStart: (e: React.DragEvent) => e.dataTransfer.setData('text/bookmark-id', b._id),
        };

  const iconBtn = 'flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900';
  const actions = (b: Bm, onCover = false) => {
    const cls = onCover ? 'flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-zinc-600 shadow-sm backdrop-blur hover:bg-white hover:text-zinc-900' : iconBtn;
    return (
      <>
        <button aria-label={b.favorite ? 'Remove from favourites' : 'Add to favourites'} className={cls} onClick={() => toggleFav(b)} title={b.favorite ? 'Favourite' : 'Add to favourites'} type="button">
          <Star className={`h-3.5 w-3.5 ${b.favorite ? 'text-amber-400' : ''}`} fill={b.favorite ? 'currentColor' : 'none'} />
        </button>
        {hasLink(b) && (
          <button className={cls} onClick={() => copy(b)} title="Copy link" type="button">
            {copied === b._id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        )}
        <button className={cls} onClick={() => startEdit(b)} title="Edit" type="button">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          className={cls}
          onClick={e => {
            e.stopPropagation();
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            openMenu(b, r.right - 230, r.bottom + 4);
          }}
          onPointerDown={e => e.stopPropagation()}
          title="More"
          type="button">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </>
    );
  };
  const checkbox = (b: Bm, floating = false) =>
    b.pending ? null : (
      <button
        aria-label={selected.has(b._id) ? 'Unselect' : 'Select'}
        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md transition-opacity ${
          floating ? 'bg-white/90 shadow-sm backdrop-blur' : ''
        } ${selected.has(b._id) ? 'text-[#405b43] opacity-100' : `text-zinc-400 hover:text-zinc-700 ${selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}`}
        onClick={() => toggleSelect(b._id)}
        type="button">
        {selected.has(b._id) ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
      </button>
    );
  const pageChip = (b: Bm) => {
    if (!b.sectionId || currentPage) return null;
    const p = pageById.get(b.sectionId);
    if (!p) return null;
    const Icon = linkIcon(p.kind);
    return (
      <button className="flex min-w-0 max-w-[150px] items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-200" onClick={() => setView(`page:${p._id}`)} title={`Saved to ${p.name}`} type="button">
        <Icon className="h-3 w-3 flex-shrink-0" />
        <span className="truncate">{p.name}</span>
      </button>
    );
  };
  const metaLine = (b: Bm) =>
    b.kind === 'image' ? `Picture${b.width ? ` · ${b.width}×${b.height}` : ''}` : hasLink(b) ? b.siteName || domainOf(b.url) : `${plural(filesOf(b).length, 'file')}${filesOf(b)[0]?.size ? ` · ${sizeOf(filesOf(b)[0].size)}` : ''}`;
  const ring = (b: Bm) => (selected.has(b._id) ? 'border-[#7d9b70] ring-2 ring-[#cfdcc5]' : dropOn === b._id ? 'border-[#7d9b70] ring-4 ring-[#e0e7d9]' : 'border-zinc-200/80 hover:border-zinc-300');

  const Card = (b: Bm) => {
    const detail = b.description?.trim() && b.description.trim().toLowerCase() !== b.title.trim().toLowerCase() ? b.description.trim() : '';
    return (
      <article
        className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-200 hover:shadow-[0_14px_34px_-22px_rgba(0,0,0,0.45)] ${ring(b)}`}
        key={b._id}
        {...itemProps(b)}>
        <Cover b={b} progress={uploads[b._id]?.progress} />
        <div className="absolute left-2 top-2">{checkbox(b, true)}</div>
        {!b.pending && <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{actions(b, true)}</div>}
        {b.favorite && <Star className="absolute right-2.5 top-2.5 h-4 w-4 text-amber-400 drop-shadow group-hover:hidden" fill="currentColor" />}
        <div className="flex flex-1 flex-col gap-1 px-3.5 pb-3 pt-2.5">
          <h4 className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-zinc-900">{b.title}</h4>
          {detail && <p className="line-clamp-2 text-[12px] leading-relaxed text-zinc-500">{detail}</p>}
          {!!b.tags?.length && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {b.tags.slice(0, 4).map(t => (
                <button className="text-[11px] font-medium text-[#5b7a50] hover:underline" key={t} onClick={() => setView(`tag:${t}`)} type="button">
                  #{t}
                </button>
              ))}
            </div>
          )}
          <div className="mt-auto flex min-w-0 items-center gap-1.5 pt-1.5 text-[11px] text-zinc-400">
            {b.kind !== 'image' && <SiteIcon b={b} size={16} />}
            <span className="min-w-0 truncate">{metaLine(b)}</span>
            <span className="flex-shrink-0">· {ago(b.lastOpenedAt || addedAt(b))}</span>
            <span className="flex-1" />
            {pageChip(b)}
          </div>
        </div>
      </article>
    );
  };

  const Row = (b: Bm) => (
    <li className={`group flex cursor-pointer items-center gap-3 border-b border-zinc-100 px-3 py-2.5 last:border-b-0 ${selected.has(b._id) ? 'bg-[#f3f7ef]' : dropOn === b._id ? 'bg-[#eef3e8]' : 'hover:bg-zinc-50/80'}`} key={b._id} {...itemProps(b)}>
      {checkbox(b)}
      <Cover b={b} className="!aspect-auto h-12 w-[76px] flex-shrink-0 rounded-lg" progress={uploads[b._id]?.progress} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold text-zinc-900">{b.title}</span>
          {b.favorite && <Star className="h-3.5 w-3.5 flex-shrink-0 text-amber-400" fill="currentColor" />}
        </p>
        <p className="truncate text-[11.5px] text-zinc-400">
          {metaLine(b)}
          {b.description ? ` · ${b.description}` : ''}
        </p>
      </div>
      <span className="hidden flex-shrink-0 md:block">{pageChip(b)}</span>
      <span className="hidden w-32 flex-shrink-0 items-center gap-1.5 truncate text-[12px] text-zinc-500 md:flex">
        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{background: dotOf(b.category || 'Other')}} />
        <span className="truncate">{b.category}</span>
      </span>
      <span className="hidden w-16 flex-shrink-0 text-right text-[11px] text-zinc-400 lg:inline">{ago(b.lastOpenedAt || addedAt(b))}</span>
      {!b.pending && (
        <span className="flex flex-shrink-0 items-center justify-end opacity-100 transition-opacity sm:w-[144px] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          {b.description?.trim() && (
            <button className={iconBtn} onClick={() => copyDescription(b)} title="Copy the description" type="button">
              {copied === `desc:${b._id}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <FileText className="h-3.5 w-3.5" />}
            </button>
          )}
          {actions(b)}
        </span>
      )}
    </li>
  );

  const Headline = (b: Bm) => (
    <li className={`group flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 ${selected.has(b._id) ? 'bg-[#f3f7ef]' : 'hover:bg-white'}`} key={b._id} {...itemProps(b)}>
      {checkbox(b)}
      {b.pending ? <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-zinc-400" /> : <SiteIcon b={b} size={18} />}
      <span className="min-w-0 truncate text-[13px] font-medium text-zinc-800">{b.title}</span>
      {b.favorite && <Star className="h-3 w-3 flex-shrink-0 text-amber-400" fill="currentColor" />}
      <span className="hidden min-w-0 truncate text-[11.5px] text-zinc-400 sm:inline">{metaLine(b)}</span>
      <span className="flex-1" />
      <span className="flex-shrink-0 text-[11px] text-zinc-400 group-hover:hidden">{ago(b.lastOpenedAt || addedAt(b))}</span>
      {!b.pending && <span className="hidden flex-shrink-0 items-center group-hover:flex">{actions(b)}</span>}
    </li>
  );

  const Mood = (b: Bm) => (
    <article className={`group relative mb-3 cursor-pointer break-inside-avoid overflow-hidden rounded-xl border bg-white transition-shadow hover:shadow-lg ${ring(b)}`} key={b._id} {...itemProps(b)}>
      <Cover b={b} natural progress={uploads[b._id]?.progress} />
      <div className="absolute left-2 top-2">{checkbox(b, true)}</div>
      {!b.pending && <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">{actions(b, true)}</div>}
      {b.kind !== 'image' && (
        <div className="flex items-center gap-2 px-2.5 py-2">
          <SiteIcon b={b} size={16} />
          <span className="min-w-0 truncate text-[12px] font-semibold text-zinc-800">{b.title}</span>
        </div>
      )}
    </article>
  );

  // ── Layout ────────────────────────────────────────────────────────────────
  const body = (() => {
    if (loading && !items.length)
      return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
            <div className="h-[230px] animate-pulse rounded-2xl bg-zinc-200/50" key={i} style={{animationDelay: `${i * 70}ms`}} />
          ))}
        </div>
      );
    if (loadError)
      return (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <p className="text-[14px] font-semibold text-zinc-800">{loadError}</p>
          <button className="rounded-lg bg-zinc-900 px-3 py-1.5 text-[12px] font-semibold text-white" onClick={() => void load()} type="button">
            Try again
          </button>
        </div>
      );
    if (!shown.length)
      return (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-zinc-400 ring-1 ring-zinc-200">
            {view === 'favorites' ? <Star className="h-5 w-5" /> : <ClipboardPaste className="h-5 w-5" />}
          </span>
          <p className="text-[14px] font-semibold text-zinc-800">
            {query ? 'Nothing matches that' : view === 'favorites' ? 'No favourites yet' : view === 'recent' ? 'Nothing opened yet' : currentPage ? `Nothing saved to ${viewTitle} yet` : 'Nothing here yet'}
          </p>
          <p className="max-w-sm text-[12.5px] leading-relaxed text-zinc-500">
            {view === 'favorites' ? 'Star a bookmark to keep it one click (or one key) away.' : 'Copy a link or a screenshot and press Ctrl+V here. You can also drop files, pictures or links onto this window.'}
          </p>
        </div>
      );
    if (layout === 'list') return <ul className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">{shown.map(Row)}</ul>;
    if (layout === 'headlines') return <ul className="space-y-0.5">{shown.map(Headline)}</ul>;
    if (layout === 'moodboard') return <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 2xl:columns-5">{shown.map(Mood)}</div>;
    return <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">{shown.map(Card)}</div>;
  })();

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="Bookmarks">
      <div
        className="absolute inset-0 bg-zinc-950/30 backdrop-blur-[2px]"
        onClick={e => {
          if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
          downOnBackdrop.current = false;
        }}
        onMouseDown={e => (downOnBackdrop.current = e.target === e.currentTarget)}
      />
      <div
        className="relative flex h-[100dvh] w-full overflow-hidden bg-[#fafaf9] text-zinc-900 shadow-2xl ring-1 ring-black/5 sm:h-[90vh] sm:max-w-[1440px] sm:rounded-2xl"
        onDragEnter={e => {
          if (e.dataTransfer.types.includes('text/bookmark-id') || drawer) return;
          if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) {
            dragDepth.current++;
            setDragging(true);
          }
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDragging(false);
        }}
        onDragOver={e => {
          if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) e.preventDefault();
        }}
        onDrop={e => {
          dragDepth.current = 0;
          setDragging(false);
          if (e.dataTransfer.types.includes('text/bookmark-id')) return;
          const got = readTransfer(e.dataTransfer);
          if (!got.urls.length && !got.images.length && !got.files.length) return;
          e.preventDefault();
          void ingest(got);
        }}>
        <input
          className="hidden"
          multiple
          onChange={e => {
            const files = [...(e.target.files || [])];
            e.target.value = '';
            if (!files.length) return;
            const t = fileTarget.current;
            if (t === 'draft') setDrawer(d => (d ? {...d, files: [...d.files, ...files]} : d));
            else if (t === 'new-entries') void ingest({urls: [], images: files.filter(f => f.type.startsWith('image/')), files: files.filter(f => !f.type.startsWith('image/'))});
            else {
              const b = items.find(x => x._id === t);
              if (b) void attachTo(b, files);
            }
          }}
          ref={fileInput}
          type="file"
        />

        {/* ── Sidebar ── */}
        <aside className="hidden w-[244px] flex-shrink-0 flex-col border-r border-zinc-200/80 bg-[#f4f4f2] md:flex">
          <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{background: GREEN}}>
              <Library className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-bold leading-tight">Bookmarks</p>
              <p className="text-[11px] text-zinc-500">Links, pictures & files</p>
            </div>
          </div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-3">
            {railBtn('all', 'All bookmarks', <Library className="h-4 w-4 text-zinc-500" />, counts.all)}
            {railBtn(`cat:${UNSORTED}`, 'Unsorted', <Inbox className="h-4 w-4 text-zinc-500" />, unsortedCount)}
            {railBtn('favorites', 'Favourites', <Star className="h-4 w-4 text-amber-500" />, counts.favorites)}
            {railBtn('recent', 'Recently opened', <Clock className="h-4 w-4 text-zinc-500" />, counts.recent)}

            <div className="flex items-center justify-between px-2.5 pb-1 pt-4">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-zinc-400">Collections</p>
              <button className="text-zinc-400 hover:text-zinc-700" onClick={newCollection} title="New collection" type="button">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {collections.map(([c, n]) =>
              renaming === c ? (
                <input
                  autoFocus
                  className="h-8 w-full rounded-lg border border-[#7d9b70] bg-white px-2.5 text-[13px] outline-none ring-2 ring-[#e0e7d9]"
                  defaultValue={c}
                  key={c}
                  onBlur={e => void renameCategory(c, e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setRenaming(null);
                    }
                  }}
                />
              ) : (
                railBtn(
                  `cat:${c}`,
                  c,
                  <span className="mx-[3px] h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{background: dotOf(c)}} />,
                  n,
                  <button className="hidden text-zinc-400 hover:text-zinc-700 group-hover/rail:block" onClick={() => setRenaming(c)} title="Rename collection" type="button">
                    <Pencil className="h-3 w-3" />
                  </button>,
                )
              ),
            )}
            {view.startsWith('cat:') && currentCategory !== UNSORTED && !collections.some(([c]) => c === currentCategory) && railBtn(view, currentCategory || '', <span className="mx-[3px] h-2.5 w-2.5 rounded-full" style={{background: dotOf(currentCategory || '')}} />)}

            {savedPages.length > 0 && (
              <>
                <p className="px-2.5 pb-1 pt-4 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-zinc-400">Pages</p>
                {savedPages.map(({id, n, page}) => {
                  const Icon = linkIcon(page?.kind);
                  return railBtn(
                    `page:${id}`,
                    page?.name || 'Removed page',
                    <Icon className="h-4 w-4 flex-shrink-0 text-zinc-500" />,
                    n,
                    page && openPage ? (
                      <button
                        className="hidden text-zinc-400 hover:text-zinc-700 group-hover/rail:block"
                        onClick={() => {
                          onClose();
                          openPage(page._id, page.notebook);
                        }}
                        title={`Go to ${page.name}`}
                        type="button">
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    ) : undefined,
                  );
                })}
              </>
            )}
            {view.startsWith('page:') && !savedPages.some(p => p.id === currentPage) && currentPageInfo && railBtn(view, currentPageInfo.name, React.createElement(linkIcon(currentPageInfo.kind), {className: 'h-4 w-4 text-zinc-500'}))}

            {tagCounts.length > 0 && (
              <>
                <p className="px-2.5 pb-1.5 pt-4 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-zinc-400">Tags</p>
                <div className="flex flex-wrap gap-1 px-1.5">
                  {(showAllTags ? tagCounts : tagCounts.slice(0, 14)).map(([t, n]) => (
                    <button
                      className={`rounded-md px-1.5 py-0.5 text-[11.5px] font-medium transition-colors ${view === `tag:${t}` ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:ring-zinc-300'}`}
                      key={t}
                      onClick={() => setView(view === `tag:${t}` ? 'all' : `tag:${t}`)}
                      title={plural(n, 'bookmark')}
                      type="button">
                      #{t}
                    </button>
                  ))}
                  {tagCounts.length > 14 && (
                    <button className="px-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800" onClick={() => setShowAllTags(v => !v)} type="button">
                      {showAllTags ? 'Fewer' : `+${tagCounts.length - 14}`}
                    </button>
                  )}
                </div>
              </>
            )}
          </nav>
          <div className="border-t border-zinc-200/80 px-4 py-3 text-[11px] leading-snug text-zinc-500">
            Pictures and files are kept in your Google Drive, in <b className="font-semibold text-zinc-700">{BOOKMARK_DRIVE_FOLDER}</b>.
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-shrink-0 flex-col gap-3 border-b border-zinc-200/80 bg-white/80 px-4 py-3 backdrop-blur sm:px-6">
            {selecting ? (
              <div className="flex min-h-[44px] flex-wrap items-center gap-2">
                <button className={iconBtn} onClick={() => setSelected(new Set())} title="Clear selection (Esc)" type="button">
                  <X className="h-4 w-4" />
                </button>
                <p className="mr-2 text-[14px] font-bold">{selected.size} selected</p>
                <button className="text-[12px] font-semibold text-[#405b43] hover:underline" onClick={() => setSelected(new Set(shown.filter(b => !b.pending).map(b => b._id)))} type="button">
                  Select all {shown.filter(b => !b.pending).length}
                </button>
                <span className="flex-1" />
                <div className="relative">
                  <select
                    aria-label="Move to collection"
                    className="h-8 appearance-none rounded-lg border border-zinc-200 bg-white py-0 pl-2.5 pr-7 text-[12.5px] font-medium text-zinc-700"
                    onChange={e => {
                      const v = e.target.value;
                      e.target.value = '';
                      if (v === '__new') newCollection();
                      else if (v) void bulk({category: v}, `Moved ${plural(selected.size, 'item')} to ${v}`);
                    }}
                    value="">
                    <option value="">Move to…</option>
                    {[UNSORTED, ...collections.map(([c]) => c)].map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__new">New collection…</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                </div>
                <div className="relative">
                  <PagePicker
                    className="h-8 max-w-[180px] appearance-none rounded-lg border border-zinc-200 bg-white py-0 pl-2.5 pr-7 text-[12.5px] font-medium text-zinc-700"
                    emptyLabel="Save to page…"
                    onChange={id => (id ? void bulk({sectionId: id}, `Saved ${plural(selected.size, 'item')} to ${pageById.get(id)?.name || 'the page'}`) : undefined)}
                    pages={pages}
                    value={null}
                  />
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                </div>
                <button
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12.5px] font-medium text-zinc-700 hover:border-zinc-300"
                  onClick={() => {
                    const t = prompt('Add a tag to the selected items')?.trim().replace(/^#/, '');
                    if (t) void bulk({addTags: [t]}, `Tagged ${plural(selected.size, 'item')} #${t}`);
                  }}
                  type="button">
                  <Hash className="h-3.5 w-3.5" /> Tag
                </button>
                <button
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12.5px] font-medium text-zinc-700 hover:border-zinc-300"
                  onClick={() => {
                    const star = !selectedItems.every(b => b.favorite);
                    void bulk({favorite: star}, star ? 'Added to favourites' : 'Removed from favourites');
                  }}
                  type="button">
                  <Star className="h-3.5 w-3.5" /> {selectedItems.every(b => b.favorite) ? 'Unstar' : 'Star'}
                </button>
                {currentPage && (
                  <button
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12.5px] font-medium text-zinc-700 hover:border-zinc-300"
                    onClick={() => void bulk({sectionId: null}, 'Removed from this page')}
                    type="button">
                    Remove from page
                  </button>
                )}
                <button className="flex h-8 items-center gap-1.5 rounded-lg bg-red-50 px-2.5 text-[12.5px] font-semibold text-red-600 hover:bg-red-100" onClick={() => void bulkDelete()} type="button">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="flex min-w-0 items-center gap-2 text-[19px] font-bold tracking-tight">
                    {currentPage && currentPageInfo && React.createElement(linkIcon(currentPageInfo.kind), {className: 'h-5 w-5 flex-shrink-0 text-zinc-400'})}
                    <span className="truncate">{viewTitle}</span>
                    {currentPage && currentPageInfo && openPage && (
                      <button
                        className="flex flex-shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-[#405b43] hover:bg-[#eef3e8]"
                        onClick={() => {
                          onClose();
                          openPage(currentPageInfo._id, currentPageInfo.notebook);
                        }}
                        type="button">
                        Open page <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </h2>
                  <p className="text-[12px] text-zinc-500">
                    {plural(shown.filter(b => !b.pending).length, 'item')}
                    {query && ` matching “${query}”`}
                  </p>
                </div>
                <div className="hidden items-center rounded-lg bg-zinc-100 p-0.5 sm:flex">
                  {LAYOUTS.map(l => (
                    <button
                      aria-label={l.label}
                      className={`flex h-7 w-8 items-center justify-center rounded-md ${layout === l.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'}`}
                      key={l.id}
                      onClick={() => setLayout(l.id)}
                      title={l.label}
                      type="button">
                      {l.icon}
                    </button>
                  ))}
                </div>
                <button className="hidden h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[13px] font-semibold text-zinc-700 hover:border-zinc-300 lg:flex" onClick={() => pickFiles('new-entries')} type="button">
                  <Upload className="h-4 w-4" /> Upload
                </button>
                <button className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-white shadow-sm" onClick={() => startNew()} style={{background: GREEN}} title="New bookmark (N)" type="button">
                  <Plus className="h-4 w-4" /> New
                </button>
                <button aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" onClick={onClose} type="button">
                  <X className="h-5 w-5" />
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 focus-within:border-[#7d9b70] focus-within:ring-2 focus-within:ring-[#e0e7d9]">
                <Search className="h-4 w-4 flex-shrink-0 text-zinc-400" />
                <input
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13.5px] outline-none placeholder:text-zinc-400 focus:ring-0"
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      if (typedUrl && !already) {
                        void ingest({urls: [typedUrl], images: [], files: []});
                        setQuery('');
                      } else if (shown[0]) open(shown[0]);
                    }
                  }}
                  placeholder="Search, or paste a link to save it"
                  ref={searchRef}
                  value={query}
                />
                {query ? (
                  <button className="text-zinc-400 hover:text-zinc-700" onClick={() => setQuery('')} type="button">
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <kbd className="hidden rounded border border-zinc-200 px-1.5 text-[10px] font-semibold text-zinc-400 sm:block">/</kbd>
                )}
              </label>
              <div className="flex items-center rounded-lg bg-zinc-100 p-0.5">
                {TYPES.map(t => (
                  <button
                    className={`flex h-8 items-center gap-1 rounded-md px-2.5 text-[12.5px] font-semibold ${type === t.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'}`}
                    key={t.id}
                    onClick={() => setType(t.id)}
                    type="button">
                    {t.label}
                    {t.id !== 'any' && typeCounts[t.id] > 0 && <span className="text-[10.5px] font-medium tabular-nums text-zinc-400">{typeCounts[t.id]}</span>}
                  </button>
                ))}
              </div>
              <div className="relative">
                <select
                  aria-label="Sort"
                  className="h-9 appearance-none rounded-lg border border-zinc-200 bg-white pl-3 pr-8 text-[13px] font-medium text-zinc-700 focus:border-[#7d9b70] focus:outline-none focus:ring-2 focus:ring-[#e0e7d9]"
                  onChange={e => setSort(e.target.value as Sort)}
                  value={sort}>
                  <option value="smart">Favourites first</option>
                  <option value="used">Most opened</option>
                  <option value="newest">Newest</option>
                  <option value="alpha">A–Z</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              </div>
            </div>
            {/* Phone: views, collections and pages as chips */}
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 md:hidden">
              {(['all', `cat:${UNSORTED}`, 'favorites', 'recent'] as View[]).map(v => (
                <button className={`flex-shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${view === v ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`} key={v} onClick={() => setView(v)} type="button">
                  {v === 'all' ? 'All' : v === 'favorites' ? '★ Favourites' : v === 'recent' ? 'Recent' : 'Unsorted'}
                </button>
              ))}
              {collections.map(([c]) => (
                <button className={`flex-shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${view === `cat:${c}` ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`} key={c} onClick={() => setView(`cat:${c}`)} type="button">
                  {c}
                </button>
              ))}
              {savedPages.map(({id, page}) => (
                <button className={`flex-shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${view === `page:${id}` ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`} key={id} onClick={() => setView(`page:${id}`)} type="button">
                  {page?.name || 'Page'}
                </button>
              ))}
            </div>
          </header>

          <div className="flex-1 overflow-y-auto px-4 pb-8 pt-4 sm:px-6">
            {/* Paste a link in the search box → save it */}
            {typedUrl && (
              <div className="mb-4 flex items-center gap-3 rounded-xl border border-[#cfdcc5] bg-[#f3f7ef] px-4 py-3">
                <Link2 className="h-4 w-4 flex-shrink-0" style={{color: GREEN}} />
                <p className="min-w-0 flex-1 truncate text-[13px] text-zinc-700">
                  {already ? (
                    <>
                      Already saved as <b>{already.title}</b>
                    </>
                  ) : (
                    <>
                      Save <b>{domainOf(typedUrl)}</b> to {scopeLabel}
                    </>
                  )}
                </p>
                {already ? (
                  <button className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-300" onClick={() => startEdit(already)} type="button">
                    Edit it
                  </button>
                ) : (
                  <>
                    <button className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-300" onClick={() => startNew({url: typedUrl, title: ''})} type="button">
                      Edit first
                    </button>
                    <button
                      className="rounded-lg px-3 py-1.5 text-[12px] font-semibold text-white"
                      onClick={() => {
                        void ingest({urls: [typedUrl], images: [], files: []});
                        setQuery('');
                      }}
                      style={{background: GREEN}}
                      type="button">
                      Save · Enter
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Quick save */}
            {!query && (
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed border-zinc-300 bg-white/60 px-4 py-2.5">
                <ClipboardPaste className="h-4 w-4 flex-shrink-0 text-zinc-400" />
                <p className="min-w-0 flex-1 text-[12.5px] text-zinc-500">
                  <b className="font-semibold text-zinc-700">Ctrl+V</b> anywhere here saves copied links and pictures; or drop files and links. They go to <b className="font-semibold text-zinc-700">{scopeLabel}</b>.
                </p>
                <button className="flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-[12px] font-semibold text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-300" onClick={() => void pasteFromClipboard()} type="button">
                  <ClipboardPaste className="h-3.5 w-3.5" /> Paste from clipboard
                </button>
                <button className="flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-[12px] font-semibold text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-300 lg:hidden" onClick={() => pickFiles('new-entries')} type="button">
                  <Upload className="h-3.5 w-3.5" /> Upload
                </button>
              </div>
            )}

            {/* Quick access: favourites */}
            {favorites.length > 0 && !query && view === 'all' && type === 'any' && (
              <section className="mb-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400">
                    <Star className="h-3 w-3 text-amber-400" fill="currentColor" /> Quick access
                  </h3>
                  <span className="hidden text-[11px] text-zinc-400 sm:block">Press 1–9 to open</span>
                </div>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {favorites.slice(0, 16).map((b, i) => (
                    <button
                      className="flex max-w-[220px] flex-shrink-0 items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-white py-2 pl-2 pr-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md"
                      key={b._id}
                      onClick={() => open(b)}
                      onContextMenu={e => {
                        e.preventDefault();
                        openMenu(b, e.clientX, e.clientY);
                      }}
                      title={hasLink(b) ? hrefOf(b.url) : b.title}
                      type="button">
                      <SiteIcon b={b} size={28} />
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold text-zinc-800">{b.title}</span>
                        <span className="block truncate text-[10.5px] text-zinc-400">{metaLine(b)}</span>
                      </span>
                      {i < 9 && <kbd className="ml-1 hidden flex-shrink-0 rounded border border-zinc-200 px-1 text-[10px] font-semibold text-zinc-400 sm:block">{i + 1}</kbd>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {body}
          </div>
          <footer className="hidden flex-shrink-0 items-center gap-4 border-t border-zinc-200/80 bg-white/70 px-6 py-2 text-[11px] text-zinc-400 lg:flex">
            <span>
              <kbd className="font-semibold text-zinc-500">Ctrl+V</kbd> save
            </span>
            <span>
              <kbd className="font-semibold text-zinc-500">/</kbd> search
            </span>
            <span>
              <kbd className="font-semibold text-zinc-500">N</kbd> new
            </span>
            <span>
              <kbd className="font-semibold text-zinc-500">1–9</kbd> favourites
            </span>
            <span>
              <kbd className="font-semibold text-zinc-500">Ctrl+click</kbd> select
            </span>
            <span className="flex-1" />
            <span>Drag cards onto a collection or page · right-click for more</span>
          </footer>
        </main>

        {/* ── Drop overlay ── */}
        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#7d9b70] bg-[#f3f7ef]/85 backdrop-blur-[2px]">
            <div className="text-center">
              <Upload className="mx-auto h-8 w-8" style={{color: GREEN}} />
              <p className="mt-2 text-[15px] font-bold text-zinc-800">Drop to save</p>
              <p className="text-[12.5px] text-zinc-500">to {scopeLabel}</p>
            </div>
          </div>
        )}

        {/* ── Drawer: new / edit ── */}
        {drawer && (
          <div className="absolute inset-0 z-20 flex justify-end bg-zinc-950/10" onMouseDown={e => e.target === e.currentTarget && setDrawer(null)}>
            <section
              className="flex h-full w-full flex-col bg-white shadow-[-20px_0_60px_-30px_rgba(0,0,0,0.45)] sm:w-[460px]"
              onClick={e => e.stopPropagation()}
              onDragOver={e => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              onDrop={e => {
                if (!e.dataTransfer.files?.length) return;
                e.preventDefault();
                e.stopPropagation();
                const files = [...e.dataTransfer.files];
                if (draftItem) void attachTo(draftItem, files);
                else setDrawer(d => (d ? {...d, files: [...d.files, ...files]} : d));
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void submit();
                }
              }}>
              <header className="flex items-center gap-2 border-b border-zinc-100 px-5 py-3.5">
                <button className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:hidden" onClick={() => setDrawer(null)} type="button">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <h3 className="flex-1 text-[15px] font-bold">{drawer.id ? (draftItem?.kind === 'image' ? 'Edit picture' : 'Edit bookmark') : 'New bookmark'}</h3>
                <button
                  className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold ${drawer.draft.favorite ? 'bg-amber-50 text-amber-600' : 'text-zinc-500 hover:bg-zinc-100'}`}
                  onClick={() => setDraft({favorite: !drawer.draft.favorite})}
                  type="button">
                  <Star className="h-4 w-4" fill={drawer.draft.favorite ? 'currentColor' : 'none'} /> {drawer.draft.favorite ? 'Favourite' : 'Favourite?'}
                </button>
                <button className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:flex" onClick={() => setDrawer(null)} type="button">
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                {/* Picture / preview */}
                {draftItem?.kind === 'image' ? (
                  <button className="block w-full overflow-hidden rounded-xl border border-zinc-200" onClick={() => setLightbox(draftItem._id)} type="button">
                    <Cover b={draftItem} natural />
                  </button>
                ) : (
                  (drawer.draft.cover || drawer.draft.url.trim()) && (
                    <div className="overflow-hidden rounded-xl border border-zinc-200">
                      <Cover b={{...(draftItem || ({_id: 'draft', category: ''} as Bm)), url: drawer.draft.url, title: drawer.draft.title, description: '', cover: drawer.draft.cover, kind: undefined}} />
                      <div className="flex items-center gap-2 border-t border-zinc-100 px-3 py-2">
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-zinc-500">{drawer.draft.siteName || (drawer.draft.url ? domainOf(drawer.draft.url) : '')}</span>
                        {drawer.draft.cover && (
                          <button className="text-[11.5px] font-medium text-zinc-500 hover:text-zinc-800" onClick={() => setDraft({cover: ''})} type="button">
                            Remove picture
                          </button>
                        )}
                        {drawer.draft.url.trim() && (
                          <button className="flex items-center gap-1 text-[11.5px] font-semibold text-[#405b43] hover:underline disabled:opacity-50" disabled={previewing} onClick={() => void refreshPreview()} type="button">
                            {previewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Get preview
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )}

                {draftItem?.kind !== 'image' && (
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Link</span>
                    <div className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2.5 focus-within:border-[#7d9b70] focus-within:ring-2 focus-within:ring-[#e0e7d9]">
                      <Link2 className="h-4 w-4 flex-shrink-0 text-zinc-400" />
                      <input
                        autoFocus={!drawer.id}
                        className="h-9 min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-blue-700 outline-none focus:ring-0"
                        onBlur={() => {
                          if (!drawer.id && drawer.draft.url.trim() && !drawer.draft.cover) void refreshPreview();
                        }}
                        onChange={e => setDraft({url: e.target.value})}
                        placeholder="https://… (leave empty for a file-only entry)"
                        value={drawer.draft.url}
                      />
                      {drawer.draft.url.trim() && (
                        <a className="text-zinc-400 hover:text-zinc-700" href={hrefOf(drawer.draft.url.trim())} rel="noopener noreferrer" target="_blank" title="Open">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  </label>
                )}
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Name</span>
                  <input
                    autoFocus={!!drawer.id}
                    className={`${field} text-[14px] font-semibold`}
                    onChange={e => setDraft({title: e.target.value})}
                    placeholder={drawer.draft.url.trim() ? titleFromUrl(drawer.draft.url) : 'What is it?'}
                    value={drawer.draft.title}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Collection</span>
                    <input className={field} list="bm-categories" onChange={e => setDraft({category: e.target.value})} placeholder={UNSORTED} value={drawer.draft.category} />
                    <datalist id="bm-categories">
                      {[UNSORTED, ...collections.map(([c]) => c)].map(c => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Page</span>
                    <PagePicker className={`${field} pr-7`} onChange={sectionId => setDraft({sectionId})} pages={pages} value={drawer.draft.sectionId} />
                  </label>
                </div>
                <div className="-mt-2 flex flex-wrap gap-1">
                  {collections.slice(0, 8).map(([c]) => (
                    <button
                      className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${drawer.draft.category === c ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100'}`}
                      key={c}
                      onClick={() => setDraft({category: c})}
                      type="button">
                      <span className="h-1.5 w-1.5 rounded-full" style={{background: dotOf(c)}} />
                      {c}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Description</span>
                  <textarea
                    className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[13px] outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]"
                    onChange={e => setDraft({description: e.target.value})}
                    placeholder="A line or two about it (shown on the card)"
                    rows={2}
                    value={drawer.draft.description}
                  />
                </label>
                <div>
                  <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Tags</span>
                  <TagEditor onChange={tags => setDraft({tags})} suggestions={tagCounts.map(([t]) => t)} tags={drawer.draft.tags} />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-zinc-600">{draftItem?.kind === 'image' ? 'The picture' : 'Files'}</span>
                    <span className="text-[10.5px] text-zinc-400">Kept in Google Drive</span>
                  </div>
                  <div className="space-y-1.5">
                    {(draftItem ? filesOf({...draftItem, attachments: drawer.draft.attachments}) : drawer.draft.attachments).map(f => (
                      <FileChip
                        busy={busyFile === f.id}
                        f={f}
                        key={f.id}
                        onDownload={() => draftItem && void download(draftItem, f)}
                        onRemove={draftItem && draftItem.kind !== 'image' ? () => detach({...draftItem, attachments: drawer.draft.attachments}, f) : undefined}
                      />
                    ))}
                    {drawer.files.map((f, i) => (
                      <div className="flex items-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-2 py-1.5 text-[12px]" key={`${f.name}-${i}`}>
                        <Paperclip className="h-3.5 w-3.5 text-zinc-400" />
                        <span className="min-w-0 flex-1 truncate">{f.name}</span>
                        <span className="text-[10.5px] text-zinc-400">{sizeOf(f.size)} · uploads on save</span>
                        <button className="text-zinc-400 hover:text-red-600" onClick={() => setDrawer(d => (d ? {...d, files: d.files.filter((_, j) => j !== i)} : d))} type="button">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {uploads[drawer.id || 'draft'] && (
                      <div className="flex items-center gap-2 rounded-lg border border-dashed border-zinc-300 px-2 py-1.5 text-[12px] text-zinc-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span className="min-w-0 flex-1 truncate">{uploads[drawer.id || 'draft'].name}</span>
                        <span className="tabular-nums">{Math.round(uploads[drawer.id || 'draft'].progress * 100)}%</span>
                      </div>
                    )}
                    {draftItem?.kind !== 'image' && (
                      <button
                        className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-zinc-200 px-3 py-4 text-[12px] text-zinc-500 transition-colors hover:border-[#9fb592] hover:bg-[#f3f7ef] hover:text-zinc-800"
                        onClick={() => pickFiles(drawer.id || 'draft')}
                        type="button">
                        <Upload className="h-4 w-4" />
                        <span>
                          <b className="font-semibold">Choose files</b> or drop them here
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Notes</span>
                  <textarea
                    className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]"
                    onChange={e => setDraft({notes: e.target.value})}
                    placeholder="Logins to use, who owns it, how to find things… (searchable)"
                    rows={4}
                    value={drawer.draft.notes}
                  />
                </label>
                {draftItem && (
                  <p className="text-[11px] text-zinc-400">
                    Added {ago(addedAt(draftItem))}
                    {draftItem.openCount ? ` · opened ${plural(draftItem.openCount, 'time')}` : ''}
                    {draftItem.lastOpenedAt ? `, last ${ago(draftItem.lastOpenedAt)}` : ''}
                  </p>
                )}
              </div>
              <footer className="flex items-center gap-2 border-t border-zinc-100 px-5 py-3">
                {draftItem && (
                  <button className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600" onClick={() => void remove(draftItem)} title="Delete" type="button">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <span className="flex-1 text-[11px] text-zinc-400">Ctrl+Enter to save</span>
                <button className="h-9 rounded-lg px-3 text-[13px] font-medium text-zinc-500 hover:bg-zinc-100" onClick={() => setDrawer(null)} type="button">
                  Cancel
                </button>
                <button className="flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-white disabled:opacity-60" disabled={saving} onClick={() => void submit()} style={{background: GREEN}} type="button">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {drawer.id ? 'Save' : 'Add bookmark'}
                </button>
              </footer>
            </section>
          </div>
        )}

        {/* ── Right-click / ⋯ menu ── */}
        {menu && menuItem && (
          <div className="fixed z-[120] max-h-[80vh] w-[230px] overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1 text-[13px] shadow-xl" onPointerDown={e => e.stopPropagation()} style={{left: Math.max(8, menu.x), top: menu.y}}>
            {[
              {icon: menuItem.kind === 'image' ? <ImageIcon /> : <ArrowUpRight />, label: menuItem.kind === 'image' ? 'View' : 'Open', run: () => open(menuItem)},
              ...(hasLink(menuItem)
                ? [
                    {icon: <Copy />, label: 'Copy link', run: () => copy(menuItem)},
                    {icon: <Hash />, label: 'Copy as Markdown link', run: () => copy(menuItem, true)},
                  ]
                : []),
              ...(menuItem.description?.trim() ? [{icon: <FileText />, label: 'Copy description', run: () => copyDescription(menuItem)}] : []),
              ...(filesOf(menuItem)[0] ? [{icon: <ArrowDownToLine />, label: 'Download', run: () => void download(menuItem, filesOf(menuItem)[0])}] : []),
              {icon: <Star />, label: menuItem.favorite ? 'Remove from favourites' : 'Add to favourites', run: () => toggleFav(menuItem)},
              ...(menuItem.kind !== 'image' ? [{icon: <Paperclip />, label: 'Attach files…', run: () => pickFiles(menuItem._id)}] : []),
              {icon: <Pencil />, label: 'Edit', run: () => startEdit(menuItem)},
              {icon: <Copy />, label: 'Duplicate', run: () => void duplicate(menuItem)},
              {icon: <CheckSquare />, label: 'Select', run: () => toggleSelect(menuItem._id)},
            ].map(x => (
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-zinc-700 hover:bg-zinc-100 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-zinc-400" key={x.label} onClick={() => (setMenu(null), x.run())} type="button">
                {x.icon}
                {x.label}
              </button>
            ))}
            <p className="flex items-center gap-2 px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              <FolderInput className="h-3 w-3" /> Move to
            </p>
            <div className="max-h-36 overflow-y-auto">
              {[UNSORTED, ...collections.map(([c]) => c)]
                .filter(c => c !== menuItem.category)
                .map(c => (
                  <button className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-zinc-700 hover:bg-zinc-100" key={c} onClick={() => (setMenu(null), moveTo(menuItem, c))} type="button">
                    <span className="h-2 w-2 rounded-full" style={{background: c === UNSORTED ? '#a1a1aa' : dotOf(c)}} />
                    {c}
                  </button>
                ))}
            </div>
            {pages && pages.length > 0 && (
              <div className="px-1.5 pb-1 pt-2">
                <p className="px-1 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400">Save to page</p>
                <PagePicker
                  className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 py-0 text-[12.5px] text-zinc-700"
                  onChange={id => {
                    setMenu(null);
                    setPage(menuItem, id);
                  }}
                  pages={pages}
                  value={menuItem.sectionId}
                />
              </div>
            )}
            <div className="my-1 h-px bg-zinc-100" />
            <button className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-red-600 hover:bg-red-50" onClick={() => (setMenu(null), void remove(menuItem))} type="button">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        )}

        {toast && (
          <div
            className={`pointer-events-none absolute bottom-5 left-1/2 z-30 max-w-[90%] -translate-x-1/2 rounded-full px-4 py-2 text-center text-[12.5px] font-semibold shadow-lg ${toast.error ? 'bg-red-600 text-white' : 'bg-zinc-900 text-white'}`}
            role="status">
            {toast.text}
          </div>
        )}
      </div>
      {lightbox && <Lightbox id={lightbox} list={pictures.some(p => p._id === lightbox) ? pictures : items.filter(b => b._id === lightbox)} onClose={() => setLightbox(null)} onEdit={startEdit} onId={setLightbox} />}
    </div>,
    document.body,
  );
}
