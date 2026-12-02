/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// Saved scroll captures, laid out like a file explorer: capture folders on the left (open one to see
// its files), a preview on the right. Every capture is a folder in Google Drive
// ("Scroll captures/<name>/<name>.pdf"). Download, rename, open in Drive, copy links and delete
// (to the Drive trash) work on a whole folder or on a single file.
// A second tab shows the captures saved to a folder on this computer, laid out the same way
// ("<chosen folder>/Scroll captures/<name>/<name>.pdf"); deleting there is permanent.
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Check,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {driveViewPath} from '@/lib/driveFiles';
import {downloadFromDrive} from '@/lib/driveTransfer';
import {capturesRoot, chooseFolder, folderAccess, folderSupported, listLocal, loadFolder, localFile, removeLocal, renameLocal, type SaveFolder} from '@/lib/localSaveFolder';

interface CaptureFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdTime: string;
  webViewLink?: string;
}
interface Capture {
  id: string;
  kind: 'folder' | 'file';
  name: string;
  createdTime: string;
  modifiedTime: string;
  webViewLink?: string;
  files: CaptureFile[];
  size: number;
}
type SortKey = 'date' | 'name' | 'size';
/** A row in the tree: a capture folder, a file inside one, or a file on its own (older saves). */
type Node = {key: string; type: 'folder'; c: Capture} | {key: string; type: 'file'; c: Capture; f: CaptureFile; nested: boolean};

const PANE_KEY = 'SCROLL_CAPTURES_PANE';
const SOURCE_KEY = 'SCROLL_CAPTURES_SOURCE';
type Source = 'drive' | 'local';
const sizeOf = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : n ? `${n} B` : '—');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
const shortWhen = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}) : d.toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
};
const isPart = (f: CaptureFile) => / – part \d+\.[a-z]+$/i.test(f.name);
const extOf = (name: string) => name.match(/\.[^.]+$/)?.[0] || '';
const baseOf = (name: string) => name.slice(0, name.length - extOf(name).length);
/** The whole capture: the PDF named like the folder, else any PDF that isn't a part, else the newest part. */
const mainFile = (c: Capture) =>
  c.files.find(f => baseOf(f.name) === c.name) ||
  c.files.find(f => f.mimeType === 'application/pdf' && !isPart(f)) ||
  [...c.files].sort((a, b) => b.name.localeCompare(a.name, undefined, {numeric: true}))[0];
// The Drive link (for copying and "Open in Drive"), and this site's own viewer (works where Google Drive is blocked)
const fileLink = (f?: CaptureFile) => (f ? f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` : '');
const viewLink = (f?: CaptureFile) => (f ? driveViewPath(f.id) : '');
const folderLink = (c: Capture) => (c.kind === 'folder' ? c.webViewLink || `https://drive.google.com/drive/folders/${c.id}` : fileLink(c.files[0]));
const fileOf = (n: Node) => (n.type === 'file' ? n.f : mainFile(n.c));

const api = {
  list: async (): Promise<Capture[]> => {
    const res = await fetch('/api/scroll-captures');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load your captures');
    return data.captures || [];
  },
  rename: async (id: string, name: string) => {
    const res = await fetch('/api/scroll-captures', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, name})});
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not rename it');
  },
  remove: async (id: string) => {
    const res = await fetch(`/api/scroll-captures?id=${encodeURIComponent(id)}`, {method: 'DELETE'});
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not delete it');
  },
};

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

export default function ScrollCaptureLibrary({isOpen, onClose, onNewCapture}: {isOpen: boolean; onClose: () => void; onNewCapture?: () => void}) {
  const [mounted, setMounted] = useState(false);
  const [items, setItems] = useState<Capture[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{key: SortKey; desc: boolean}>({key: 'date', desc: true});
  const [selected, setSelected] = useState<string | null>(null); // a node key
  const [expanded, setExpanded] = useState<Set<string>>(new Set()); // capture ids
  const [checked, setChecked] = useState<Set<string>>(new Set()); // node keys
  const [renaming, setRenaming] = useState<{key: string; value: string} | null>(null);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [menu, setMenu] = useState<{key: string; x: number; y: number} | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const [paneW, setPaneW] = useState(520);
  // Opens on the tab used last (this window only ever renders in the browser)
  const [source, setSource] = useState<Source>(() => {
    try {
      return localStorage.getItem(SOURCE_KEY) === 'local' && folderSupported() ? 'local' : 'drive';
    } catch {
      return 'drive';
    }
  });
  const [folder, setFolder] = useState<SaveFolder | null>(null);
  const [folderLoaded, setFolderLoaded] = useState(false);
  const [needsOk, setNeedsOk] = useState(false); // the browser needs an OK to read the folder again
  const [localUrl, setLocalUrl] = useState(''); // the selected local file, for the preview
  const isLocal = source === 'local';
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setMounted(true);
    try {
      const w = Number(localStorage.getItem(PANE_KEY));
      if (w >= 300 && w <= 900) setPaneW(w);
    } catch {
      /* ignore */
    }
    void loadFolder().then(dir => {
      setFolder(dir);
      setFolderLoaded(true);
    });
  }, []);

  const switchSource = (s: Source) => {
    if (s === source) return;
    setSource(s);
    setItems([]);
    setSelected(null);
    setExpanded(new Set());
    setChecked(new Set());
    setLoadError('');
    try {
      localStorage.setItem(SOURCE_KEY, s);
    } catch {
      /* ignore */
    }
  };

  const flash = useCallback((text: string, error = false) => {
    setToast({text, error});
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const loadGen = useRef(0); // a slow Drive answer must not land on the computer tab (or the other way round)
  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    setLoading(true);
    setLoadError('');
    try {
      let list: Capture[];
      if (source === 'local') {
        if (!folderLoaded) return;
        if (!folder) return setItems([]);
        if ((await folderAccess(folder)) !== 'granted') {
          if (gen !== loadGen.current) return;
          setNeedsOk(true);
          return setItems([]);
        }
        setNeedsOk(false);
        list = await listLocal(await capturesRoot(folder));
      } else list = await api.list();
      if (gen !== loadGen.current) return;
      setItems(list);
      setSelected(s => s || (list[0] ? `c:${list[0].id}` : null));
      // Open the newest folder so its files show straight away
      setExpanded(e => (e.size || !list[0] ? e : new Set([list[0].id])));
    } catch (e) {
      if (gen !== loadGen.current) return;
      setLoadError(source === 'local' ? `Could not read ${folder?.name || 'the folder'}. It may have been moved or renamed.` : e instanceof Error ? e.message : 'Could not load your captures');
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [folder, folderLoaded, source]);

  const pickFolder = async () => {
    const dir = await chooseFolder();
    if (dir) setFolder(dir);
  };
  const allowFolder = async () => {
    if (folder && (await folderAccess(folder, true)) === 'granted') void load();
  };
  // A file from the folder on this computer, as a link the browser can show
  const localLink = useCallback(async (f: CaptureFile) => URL.createObjectURL(await localFile(await capturesRoot(folder!), f.id)), [folder]);
  /** Open a file in a new tab: from Drive, or straight from this computer. */
  const openFile = (f?: CaptureFile) => {
    if (!f) return;
    if (!isLocal) return void window.open(viewLink(f), '_blank', 'noopener');
    const w = window.open('', '_blank'); // opened now, while it still counts as a click, then pointed at the file
    localLink(f).then(
      url => {
        if (w) w.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
      () => {
        w?.close();
        flash('Could not open it', true);
      },
    );
  };

  useEffect(() => {
    if (!isOpen) return;
    void load();
    setTimeout(() => searchRef.current?.focus(), 60);
  }, [isOpen, load]);

  // ── The tree, as the rows you can see ──
  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const matches = useCallback((text: string) => words.every(w => text.toLowerCase().includes(w)), [words]);

  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    const by = (a: Capture, b: Capture) =>
      sort.key === 'name' ? a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'}) : sort.key === 'size' ? a.size - b.size : a.createdTime.localeCompare(b.createdTime);
    return [...items].sort((a, b) => by(a, b) * dir);
  }, [items, sort]);

  const rows = useMemo(() => {
    const out: Node[] = [];
    for (const c of sorted) {
      if (c.kind === 'file') {
        if (!words.length || matches(`${c.name} ${when(c.createdTime)}`)) out.push({key: `f:${c.files[0].id}`, type: 'file', c, f: c.files[0], nested: false});
        continue;
      }
      const hitFolder = !words.length || matches(`${c.name} ${when(c.createdTime)}`);
      const hitFiles = words.length ? c.files.filter(f => matches(f.name)) : c.files;
      if (!hitFolder && !hitFiles.length) continue;
      out.push({key: `c:${c.id}`, type: 'folder', c});
      // While searching, folders open to show the files that match
      if (expanded.has(c.id) || (words.length && hitFiles.length)) {
        const files = [...(hitFolder ? c.files : hitFiles)].sort((a, b) => {
          const main = mainFile(c);
          if (a === main) return -1;
          if (b === main) return 1;
          return a.name.localeCompare(b.name, undefined, {numeric: true});
        });
        for (const f of files) out.push({key: `f:${f.id}`, type: 'file', c, f, nested: true});
      }
    }
    return out;
  }, [expanded, matches, sorted, words.length]);

  const nodeOf = useCallback(
    (key: string | null): Node | null => {
      if (!key) return null;
      const id = key.slice(2);
      for (const c of items) {
        if (key.startsWith('c:') && c.id === id) return {key, type: 'folder', c};
        const f = c.files.find(x => x.id === id);
        if (key.startsWith('f:') && f) return {key, type: 'file', c, f, nested: c.kind === 'folder'};
      }
      return null;
    },
    [items],
  );

  const sel = nodeOf(selected);
  // The preview of a file on this computer: read it and hand the browser a link to it
  const localPick = isLocal && sel ? fileOf(sel) : undefined;
  const localPickId = localPick?.id;
  useEffect(() => {
    setLocalUrl('');
    if (!localPick || !folder) return;
    let url = '';
    let gone = false;
    localLink(localPick).then(
      u => (gone ? URL.revokeObjectURL(u) : (setLocalUrl(u), (url = u))),
      () => undefined,
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows the file's id, not the object (rebuilt every render)
  }, [localPickId, folder, localLink]);
  const totalSize = useMemo(() => items.reduce((s, c) => s + c.size, 0), [items]);
  const fileCount = useMemo(() => items.reduce((s, c) => s + c.files.length, 0), [items]);

  const toggleFolder = (id: string, open?: boolean) =>
    setExpanded(e => {
      const n = new Set(e);
      if (open ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  // ── Actions ──
  const download = async (n: Node) => {
    const files = n.type === 'file' ? [n.f] : n.c.files;
    if (!files.length) return flash('This folder is empty', true);
    setBusy(b => ({...b, [n.key]: true}));
    try {
      for (const f of files) {
        if (!isLocal) {
          await downloadFromDrive({id: f.id, name: f.name, mimeType: f.mimeType});
          continue;
        }
        // Already on this computer: this saves another copy (to Downloads)
        const url = await localLink(f);
        const a = document.createElement('a');
        a.href = url;
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch {
      flash(isLocal ? 'Could not read the file.' : 'Could not download it. Try Open in Drive.', true);
    } finally {
      setBusy(b => {
        const next = {...b};
        delete next[n.key];
        return next;
      });
    }
  };

  const commitRename = async () => {
    if (!renaming) return;
    const n = nodeOf(renaming.key);
    const value = renaming.value.trim().replace(/[\\/]+/g, '-');
    setRenaming(null);
    if (!n || !value) return;
    const before = items;
    if (n.type === 'folder') {
      if (value === n.c.name) return;
      // The folder, its PDF and its parts carry the same name
      const old = n.c.name;
      setItems(list =>
        list.map(c =>
          c.id !== n.c.id
            ? c
            : {
                ...c,
                name: value,
                files: c.files.map(f => {
                  const base = baseOf(f.name);
                  if (base === old) return {...f, name: value + extOf(f.name)};
                  if (base.startsWith(`${old} – part `)) return {...f, name: value + base.slice(old.length) + extOf(f.name)};
                  return f;
                }),
              },
        ),
      );
    } else {
      const ext = extOf(n.f.name);
      const name = value.toLowerCase().endsWith(ext.toLowerCase()) ? value : value + ext;
      if (name === n.f.name) return;
      setItems(list => list.map(c => (c.id !== n.c.id ? c : {...c, name: c.kind === 'file' ? baseOf(name) : c.name, files: c.files.map(f => (f.id === n.f.id ? {...f, name} : f))})));
    }
    try {
      if (isLocal) {
        // Paths are the ids here, so they change: read the folder again and keep the same item selected
        const id = await renameLocal(await capturesRoot(folder!), n.type === 'folder' ? n.c.id : n.f.id, value);
        await load();
        setSelected(`${n.type === 'folder' ? 'c' : 'f'}:${id}`);
        if (n.type === 'folder') setExpanded(e => (e.has(n.c.id) ? new Set([...e].filter(x => x !== n.c.id).concat(id)) : e));
      } else await api.rename(n.type === 'folder' ? n.c.id : n.f.id, value);
      flash('Renamed');
    } catch (e) {
      setItems(before);
      flash(e instanceof Error ? e.message : 'Could not rename it', true);
    }
  };

  const remove = async (keys: string[]) => {
    setConfirm(null);
    const nodes = keys.map(nodeOf).filter((n): n is Node => !!n);
    const before = items;
    const goneFolders = new Set(nodes.filter(n => n.type === 'folder' || n.c.kind === 'file').map(n => n.c.id));
    const goneFiles = new Set(nodes.filter(n => n.type === 'file').map(n => (n as {f: CaptureFile}).f.id));
    setItems(list => list.filter(c => !goneFolders.has(c.id)).map(c => ({...c, files: c.files.filter(f => !goneFiles.has(f.id))})));
    setChecked(new Set());
    if (selected && keys.includes(selected)) {
      const i = rows.findIndex(r => r.key === selected);
      setSelected(rows.slice(i + 1).find(r => !keys.includes(r.key))?.key || rows.slice(0, i).reverse().find(r => !keys.includes(r.key))?.key || null);
    }
    let failed = 0;
    for (const n of nodes) {
      // A file inside a folder that is going anyway doesn't need its own call
      if (n.type === 'file' && n.nested && goneFolders.has(n.c.id)) continue;
      try {
        if (isLocal) await removeLocal(await capturesRoot(folder!), n.type === 'folder' ? n.c.id : n.f.id);
        else await api.remove(n.type === 'folder' ? n.c.id : n.f.id);
      } catch {
        failed++;
      }
    }
    if (failed) {
      setItems(before);
      flash(`Could not delete ${failed === 1 ? 'one item' : `${failed} items`}. Refresh to check.`, true);
    } else if (isLocal) flash(nodes.length === 1 ? 'Deleted' : `${nodes.length} items deleted`);
    else flash(nodes.length === 1 ? 'Moved to the Drive trash' : `${nodes.length} items moved to the Drive trash`);
  };

  const copyLink = (n: Node) => {
    const link = n.type === 'folder' ? folderLink(n.c) : fileLink(n.f);
    navigator.clipboard.writeText(link).then(
      () => flash('Link copied'),
      () => flash('Could not copy', true),
    );
  };

  const toggleCheck = (key: string) =>
    setChecked(s => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const pick = (key: string) => {
    setSelected(key);
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-key="${key}"]`)?.scrollIntoView({block: 'nearest'}));
  };

  // ── Keyboard: like a file explorer ──
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (menu) return setMenu(null);
        if (confirm) return setConfirm(null);
        if (renaming) return setRenaming(null);
        if (checked.size) return setChecked(new Set());
        if (query) return setQuery('');
        return onClose();
      }
      if (isTyping(e.target)) return;
      const i = rows.findIndex(r => r.key === selected);
      const cur = i >= 0 ? rows[i] : null;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) pick(next.key);
      } else if (e.key === 'ArrowRight' && cur) {
        e.preventDefault();
        if (cur.type === 'folder') {
          if (!expanded.has(cur.c.id)) toggleFolder(cur.c.id, true);
          else if (rows[i + 1]?.type === 'file' && rows[i + 1].c.id === cur.c.id) pick(rows[i + 1].key);
        }
      } else if (e.key === 'ArrowLeft' && cur) {
        e.preventDefault();
        if (cur.type === 'folder') toggleFolder(cur.c.id, false);
        else if (cur.nested) pick(`c:${cur.c.id}`);
      } else if (e.key === 'Enter' && cur) {
        if (cur.type === 'folder' && !e.ctrlKey && !e.metaKey) toggleFolder(cur.c.id);
        else openFile(fileOf(cur));
      } else if (e.key === 'F2' && cur) {
        e.preventDefault();
        setRenaming({key: cur.key, value: cur.type === 'folder' ? cur.c.name : baseOf(cur.f.name)});
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (checked.size || cur)) {
        e.preventDefault();
        setConfirm(checked.size ? [...checked] : [cur!.key]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openFile only reads the source and folder
  }, [checked, confirm, expanded, isOpen, menu, onClose, query, renaming, rows, selected, isLocal, folder]);

  // ── Dragging the divider ──
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = paneW;
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.max(300, Math.min(900, w0 + ev.clientX - x0));
      setPaneW(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(PANE_KEY, String(Math.round(w)));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  if (!mounted || !isOpen) return null;

  const btn = 'flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50';
  const primary = `${btn} bg-[#405b43] text-white hover:bg-[#2e4731]`;
  const secondary = `${btn} border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`;
  const icon = 'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900';
  const wide = paneW >= 400; // room for the Modified and Size columns
  const cols = wide ? 'grid-cols-[minmax(0,1fr)_92px_64px]' : 'grid-cols-[minmax(0,1fr)_64px]';

  const sortHead = (key: SortKey, label: string, align = '') => (
    <button
      className={`flex items-center gap-1 ${align} rounded px-1 py-0.5 hover:bg-stone-100 hover:text-stone-800 ${sort.key === key ? 'text-stone-800' : ''}`}
      onClick={() => setSort(s => ({key, desc: s.key === key ? !s.desc : key !== 'name'}))}
      type="button">
      {label}
      {sort.key === key && (sort.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
    </button>
  );

  const renderRow = (n: Node) => {
    const active = n.key === selected;
    const isChecked = checked.has(n.key);
    const open = n.type === 'folder' && (expanded.has(n.c.id) || !!words.length);
    const name = n.type === 'folder' ? n.c.name : n.f.name;
    const early = n.type === 'folder' && /\(stopped early\)/i.test(n.c.name);
    const part = n.type === 'file' && isPart(n.f);
    const isMain = n.type === 'file' && n.nested && fileOf({key: '', type: 'folder', c: n.c}) === n.f;
    return (
      <div
        className={`group relative grid h-9 cursor-default select-none items-center gap-2 rounded-md pr-1 text-[13px] ${cols} ${active ? 'bg-[#e6eedf]' : 'hover:bg-stone-100/80'}`}
        data-key={n.key}
        key={n.key}
        onClick={() => setSelected(n.key)}
        onContextMenu={e => {
          e.preventDefault();
          setSelected(n.key);
          setMenu({key: n.key, x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 300)});
        }}
        onDoubleClick={() => (n.type === 'folder' ? toggleFolder(n.c.id) : openFile(n.f))}>
        {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#405b43]" />}
        <div className={`flex min-w-0 items-center gap-1.5 ${n.type === 'file' && n.nested ? 'ml-[26px] h-full border-l border-stone-200 pl-3' : 'pl-1.5'}`}>
          <button
            aria-label={isChecked ? 'Unselect' : 'Select'}
            className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-opacity ${isChecked ? 'border-[#405b43] bg-[#405b43] text-white' : `border-stone-300 bg-white text-transparent ${checked.size ? '' : 'opacity-0 group-hover:opacity-100'}`}`}
            onClick={e => {
              e.stopPropagation();
              toggleCheck(n.key);
            }}
            type="button">
            <Check className="h-3 w-3" />
          </button>
          {n.type === 'folder' ? (
            <>
              <button
                aria-label={open ? 'Close folder' : 'Open folder'}
                className="flex h-6 w-5 flex-shrink-0 items-center justify-center rounded text-stone-400 hover:text-stone-700"
                onClick={e => {
                  e.stopPropagation();
                  toggleFolder(n.c.id);
                }}
                type="button">
                <ChevronRight className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
              </button>
              {open ? <FolderOpen className="h-4 w-4 flex-shrink-0 text-[#7d9b70]" /> : <Folder className="h-4 w-4 flex-shrink-0 text-[#7d9b70]" />}
            </>
          ) : (
            <span className={`flex h-5 w-6 flex-shrink-0 items-center justify-center rounded-[4px] text-[8px] font-semibold ${part ? 'bg-stone-100 text-stone-500' : 'bg-[#fbe9e7] text-[#b42318]'}`}>PDF</span>
          )}
          {renaming?.key === n.key ? (
            <input
              autoFocus
              className="h-7 min-w-0 flex-1 rounded-md border border-[#7d9b70] bg-white px-2 text-[13px] text-stone-900 outline-none ring-2 ring-[#e0e7d9]"
              onBlur={() => void commitRename()}
              onChange={e => setRenaming({key: n.key, value: e.target.value})}
              onClick={e => e.stopPropagation()}
              onFocus={e => e.currentTarget.select()}
              onKeyDown={e => {
                if (e.key === 'Enter') void commitRename();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setRenaming(null);
                }
              }}
              value={renaming.value}
            />
          ) : (
            <span className={`min-w-0 truncate ${n.type === 'folder' ? 'font-medium text-stone-900' : isMain ? 'text-stone-900' : 'text-stone-600'}`} title={name}>
              {name}
            </span>
          )}
          {n.type === 'folder' && n.c.files.length > 0 && !renaming && <span className="flex-shrink-0 text-[11px] tabular-nums text-stone-400">{n.c.files.length}</span>}
          {early && <span className="flex-shrink-0 rounded bg-amber-50 px-1 text-[10.5px] text-amber-700">stopped early</span>}
          {part && <span className="flex-shrink-0 rounded bg-stone-100 px-1 text-[10.5px] text-stone-500">part</span>}
        </div>
        {wide && <span className="truncate text-right text-[12px] tabular-nums text-stone-500">{shortWhen(n.type === 'folder' ? n.c.createdTime : n.f.createdTime)}</span>}
        <span className="truncate text-right text-[12px] tabular-nums text-stone-500">{sizeOf(n.type === 'folder' ? n.c.size : n.f.size)}</span>
        {/* Quick actions float over the date and size on hover, so names keep their room */}
        <span
          className={`absolute right-1 top-1/2 -translate-y-1/2 items-center rounded-md pl-2 ${active ? 'bg-[#e6eedf]' : 'bg-[#f2f1ec]'} ${busy[n.key] ? 'flex' : 'hidden group-hover:flex'}`}>
            {isLocal ? (
              <button
                aria-label="Open"
                className="flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-white hover:text-stone-900"
                onClick={e => {
                  e.stopPropagation();
                  openFile(fileOf(n));
                }}
                title="Open"
                type="button">
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                aria-label="Download"
                className="flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-white hover:text-stone-900"
                disabled={busy[n.key]}
                onClick={e => {
                  e.stopPropagation();
                  void download(n);
                }}
                title={n.type === 'folder' ? 'Download every file in this folder' : 'Download'}
                type="button">
                {busy[n.key] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
              </button>
            )}
            <button
              aria-label="More"
              className="flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-white hover:text-stone-900"
              onClick={e => {
                e.stopPropagation();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setSelected(n.key);
                setMenu({key: n.key, x: Math.min(r.right - 210, window.innerWidth - 230), y: r.bottom + 4});
              }}
              type="button">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
        </span>
      </div>
    );
  };

  const menuNode = menu ? nodeOf(menu.key) : null;
  const confirmNodes = (confirm || []).map(nodeOf).filter((n): n is Node => !!n);
  const confirmName = (n: Node) => (n.type === 'folder' ? n.c.name : n.f.name);
  const preview = sel ? fileOf(sel) : undefined;
  const where = folder ? `${folder.name === 'Scroll captures' ? '' : `${folder.name} / `}Scroll captures` : '';

  return createPortal(
    <div aria-label="Scroll captures" aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center sm:p-3" role="dialog">
      <div className="absolute inset-0 bg-stone-950/30" onClick={onClose} />
      <div
        className="relative flex h-full w-full max-w-[min(1680px,97vw)] flex-col overflow-hidden bg-[#fbfaf7] text-stone-800 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] sm:h-[min(960px,95vh)] sm:rounded-2xl sm:ring-1 sm:ring-black/[0.06]"
        onClick={() => setMenu(null)}>
        {/* Header */}
        <header className="flex flex-shrink-0 flex-wrap items-center gap-3 border-b border-stone-200/80 px-4 py-3 sm:px-5">
          <div className="mr-auto min-w-0">
            <h2 className="text-[16px] font-medium text-stone-900">Scroll captures</h2>
            <p className="text-[12px] tabular-nums text-stone-500">
              {items.filter(c => c.kind === 'folder').length} folders · {fileCount} files{totalSize ? ` · ${sizeOf(totalSize)}` : ''} · {isLocal ? (folder ? `on this computer, in ${where}` : 'on this computer') : 'in Google Drive'}
            </p>
          </div>
          {folderSupported() && (
            <div className="flex rounded-lg border border-stone-200 bg-white p-0.5 text-[12.5px]" role="tablist">
              {(
                [
                  ['drive', 'Google Drive', FolderOpen],
                  ['local', 'This computer', HardDrive],
                ] as const
              ).map(([s, label, Icon]) => (
                <button
                  aria-selected={source === s}
                  className={`flex h-8 items-center gap-1.5 rounded-md px-3 font-medium transition-colors ${source === s ? 'bg-[#e6eedf] text-[#2e4731]' : 'text-stone-500 hover:text-stone-800'}`}
                  key={s}
                  onClick={() => switchSource(s)}
                  role="tab"
                  type="button">
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>
          )}
          <div className="relative order-last w-full sm:order-none sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-[13px] outline-none placeholder:text-stone-400 focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]"
              onChange={e => setQuery(e.target.value)}
              placeholder="Search folders and files"
              ref={searchRef}
              value={query}
            />
            {!query && <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-stone-200 px-1 text-[10px] text-stone-400">/</kbd>}
          </div>
          <button aria-label="Refresh" className={icon} disabled={loading} onClick={() => void load()} title="Refresh" type="button">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onNewCapture && (
            <button className={primary} onClick={onNewCapture} type="button">
              <Plus className="h-4 w-4" /> New capture
            </button>
          )}
          <button aria-label="Close" className={icon} onClick={onClose} title="Close (Esc)" type="button">
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Selection bar */}
        {checked.size > 0 && (
          <div className="flex flex-shrink-0 items-center gap-2 border-b border-stone-200/80 bg-[#eef3e8] px-4 py-2 text-[13px] sm:px-5">
            <span className="font-medium tabular-nums text-[#2e4731]">{checked.size} selected</span>
            <span className="flex-1" />
            <button
              className={secondary}
              onClick={async () => {
                for (const k of checked) {
                  const n = nodeOf(k);
                  if (n) await download(n);
                }
              }}
              type="button">
              <ArrowDownToLine className="h-4 w-4" /> Download
            </button>
            <button className={`${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`} onClick={() => setConfirm([...checked])} type="button">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
            <button className={icon} onClick={() => setChecked(new Set())} title="Clear selection" type="button">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          {/* Explorer: folders, and the files inside them */}
          <div className="flex w-full min-w-0 flex-col md:w-[var(--pane)] md:flex-none" style={{['--pane' as string]: `${paneW}px`}}>
            <div className="flex flex-shrink-0 items-center gap-1 border-b border-stone-200/80 px-3 py-1.5">
              <span className="mr-auto truncate pl-1 text-[12px] text-stone-500" title={isLocal ? where : undefined}>
                {isLocal && folder ? where : 'Scroll captures'}
              </span>
              {isLocal && folder && (
                <button className="mr-1 flex-shrink-0 rounded px-1.5 py-0.5 text-[12px] text-[#405b43] hover:bg-stone-100" onClick={() => void pickFolder()} type="button">
                  Change folder
                </button>
              )}
              <button aria-label="Open all folders" className={icon} onClick={() => setExpanded(new Set(items.filter(c => c.kind === 'folder').map(c => c.id)))} title="Open all folders" type="button">
                <ChevronsUpDown className="h-4 w-4" />
              </button>
              <button aria-label="Close all folders" className={icon} onClick={() => setExpanded(new Set())} title="Close all folders" type="button">
                <ChevronsDownUp className="h-4 w-4" />
              </button>
            </div>
            <div className={`grid flex-shrink-0 items-center gap-2 border-b border-stone-200/80 px-3 py-1 pr-4 text-[11.5px] text-stone-500 ${cols}`}>
              <span className="pl-[34px]">{sortHead('name', 'Name')}</span>
              {wide && <span className="flex justify-end">{sortHead('date', 'Modified')}</span>}
              <span className="flex justify-end">{sortHead('size', 'Size')}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5" ref={listRef}>
              {isLocal && folderLoaded && !folder ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <HardDrive className="h-7 w-7 text-stone-300" />
                  <p className="text-[14px] font-medium text-stone-800">No folder chosen yet</p>
                  <p className="max-w-xs text-[13px] text-stone-500">Pick the folder on this computer to save captures in. It&rsquo;s the same one Scroll capture uses for &ldquo;Save to a folder on this computer&rdquo;.</p>
                  <button className={primary} onClick={() => void pickFolder()} type="button">
                    <FolderOpen className="h-4 w-4" /> Choose a folder
                  </button>
                </div>
              ) : isLocal && needsOk && folder ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <HardDrive className="h-7 w-7 text-stone-300" />
                  <p className="text-[14px] font-medium text-stone-800">Allow access to {folder.name}</p>
                  <p className="max-w-xs text-[13px] text-stone-500">The browser asks once more after a restart. Choose &ldquo;Allow on every visit&rdquo; if it offers it.</p>
                  <button className={primary} onClick={() => void allowFolder()} type="button">
                    Allow access
                  </button>
                </div>
              ) : loading && !items.length ? (
                <div className="space-y-1.5 p-2">
                  {[0, 1, 2, 3, 4, 5].map(i => (
                    <div className="h-8 rounded-md bg-stone-200/50" key={i} />
                  ))}
                </div>
              ) : loadError ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <p className="text-[14px] font-medium text-stone-800">{loadError}</p>
                  <button className={secondary} onClick={() => void load()} type="button">
                    Try again
                  </button>
                </div>
              ) : !rows.length ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <Folder className="h-7 w-7 text-stone-300" />
                  <p className="text-[14px] font-medium text-stone-800">{query ? 'Nothing matches that' : 'No captures yet'}</p>
                  {!query && (
                    <p className="max-w-xs text-[13px] text-stone-500">
                      {isLocal ? `Captures saved to ${folder?.name || 'your folder'} show up here, each in a folder of its own.` : 'Each finished scroll capture is saved here in a folder of its own.'}
                    </p>
                  )}
                  {!query && onNewCapture && (
                    <button className={primary} onClick={onNewCapture} type="button">
                      <Plus className="h-4 w-4" /> New capture
                    </button>
                  )}
                </div>
              ) : (
                rows.map(renderRow)
              )}
            </div>
          </div>

          {/* Divider: drag to resize */}
          <div
            aria-label="Resize the folder list"
            className="group relative hidden w-px flex-shrink-0 cursor-col-resize bg-stone-200/80 md:block"
            onDoubleClick={() => setPaneW(520)}
            onPointerDown={startResize}
            role="separator"
            title="Drag to resize · double-click to reset">
            <span className="absolute inset-y-0 -left-1.5 -right-1.5" />
            <span className="absolute inset-y-0 left-0 w-px transition-colors group-hover:bg-[#9fb592]" />
          </div>

          {/* Preview */}
          <section className="hidden min-w-0 flex-1 flex-col md:flex">
            {sel ? (
              <>
                <div className="flex flex-shrink-0 flex-col gap-1 border-b border-stone-200/80 px-6 py-4">
                  <nav className="flex min-w-0 items-center gap-1 text-[12px] text-stone-500">
                    <span className="truncate">{isLocal ? where : 'Scroll captures'}</span>
                    {sel.c.kind === 'folder' && (
                      <>
                        <ChevronRight className="h-3 w-3 flex-shrink-0" />
                        <button className="truncate hover:text-stone-900" onClick={() => setSelected(`c:${sel.c.id}`)} type="button">
                          {sel.c.name}
                        </button>
                      </>
                    )}
                    {preview && (
                      <>
                        <ChevronRight className="h-3 w-3 flex-shrink-0" />
                        <span className="truncate text-stone-700">{preview.name}</span>
                      </>
                    )}
                  </nav>
                  <button
                    className="group/name flex max-w-full items-center gap-2 text-left"
                    onClick={() => setRenaming({key: sel.key, value: sel.type === 'folder' ? sel.c.name : baseOf(sel.f.name)})}
                    title="Rename (F2)"
                    type="button">
                    <h3 className="truncate font-[Georgia,'Times_New_Roman',serif] text-[22px] leading-tight tracking-[-0.01em] text-stone-900">{sel.type === 'folder' ? sel.c.name : baseOf(sel.f.name)}</h3>
                    <Pencil className="h-3.5 w-3.5 flex-shrink-0 text-stone-400 opacity-0 transition-opacity group-hover/name:opacity-100" />
                  </button>
                  <p className="text-[12px] tabular-nums text-stone-500">
                    {sel.type === 'folder'
                      ? `Folder · ${sel.c.files.length} file${sel.c.files.length === 1 ? '' : 's'} · ${sizeOf(sel.c.size)} · saved ${when(sel.c.createdTime)}`
                      : `PDF · ${sizeOf(sel.f.size)} · saved ${when(sel.f.createdTime)}${isPart(sel.f) ? ' · saved part way through the capture' : ''}`}
                  </p>
                </div>
                <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-stone-200/80 px-6 py-3">
                  {isLocal ? (
                    <>
                      <button className={primary} disabled={!preview} onClick={() => openFile(preview)} type="button">
                        <ExternalLink className="h-4 w-4" /> Open
                      </button>
                      <button className={secondary} disabled={!!busy[sel.key] || (sel.type === 'folder' && !sel.c.files.length)} onClick={() => void download(sel)} title="Save another copy to your Downloads folder" type="button">
                        {busy[sel.key] ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Save a copy
                      </button>
                    </>
                  ) : (
                    <>
                  <button className={primary} disabled={!!busy[sel.key] || (sel.type === 'folder' && !sel.c.files.length)} onClick={() => void download(sel)} type="button">
                    {busy[sel.key] ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                    {sel.type === 'folder' && sel.c.files.length > 1 ? `Download all ${sel.c.files.length}` : 'Download'}
                  </button>
                  {preview && (
                    <a className={secondary} href={viewLink(preview)} rel="noopener noreferrer" target="_blank">
                      <ExternalLink className="h-4 w-4" /> Open
                    </a>
                  )}
                  <a className={secondary} href={folderLink(sel.c)} rel="noopener noreferrer" target="_blank">
                    <FolderOpen className="h-4 w-4" /> Open in Drive
                  </a>
                  <button className={secondary} onClick={() => copyLink(sel)} type="button">
                    <Copy className="h-4 w-4" /> Copy link
                  </button>
                    </>
                  )}
                  <span className="flex-1" />
                  <button className={icon} onClick={() => setConfirm([sel.key])} title="Delete" type="button">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 bg-stone-100/60 p-4">
                  {preview ? (
                    isLocal ? (
                      localUrl ? (
                        <iframe className="h-full w-full rounded-lg border border-stone-200 bg-white" key={localUrl} src={localUrl} title={`Preview of ${preview.name}`} />
                      ) : (
                        <p className="flex items-center justify-center gap-2 pt-16 text-[13px] text-stone-500">
                          <Loader2 className="h-4 w-4 animate-spin" /> Opening…
                        </p>
                      )
                    ) : (
                      <iframe className="h-full w-full rounded-lg border border-stone-200 bg-white" key={preview.id} src={`${driveViewPath(preview.id)}?embed=1`} title={`Preview of ${preview.name}`} />
                    )
                  ) : (
                    <p className="pt-16 text-center text-[13px] text-stone-500">This folder is empty.</p>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-[13px] text-stone-500">
                <FileText className="h-7 w-7 text-stone-300" />
                Pick a folder or a file to preview it
              </div>
            )}
          </section>
        </div>

        <footer className="hidden flex-shrink-0 items-center gap-4 border-t border-stone-200/80 px-5 py-2 text-[11px] text-stone-500 lg:flex">
          <span>
            <kbd className="font-medium text-stone-600">/</kbd> search
          </span>
          <span>
            <kbd className="font-medium text-stone-600">↑ ↓</kbd> move
          </span>
          <span>
            <kbd className="font-medium text-stone-600">← →</kbd> close / open folder
          </span>
          <span>
            <kbd className="font-medium text-stone-600">Enter</kbd> open
          </span>
          <span>
            <kbd className="font-medium text-stone-600">F2</kbd> rename
          </span>
          <span>
            <kbd className="font-medium text-stone-600">Delete</kbd> {isLocal ? 'delete' : 'move to trash'}
          </span>
          <span className="flex-1" />
          <span>Double-click a file to open it · right-click for more</span>
        </footer>

        {/* Menu */}
        {menu && menuNode && (
          <div
            className="fixed z-30 w-56 rounded-xl border border-stone-200 bg-white p-1 text-[13px] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]"
            onClick={e => e.stopPropagation()}
            style={{left: menu.x, top: menu.y}}>
            {[
              ...(menuNode.type === 'folder'
                ? [{label: expanded.has(menuNode.c.id) ? 'Close folder' : 'Open folder', Icon: FolderOpen, run: () => toggleFolder(menuNode.c.id)}]
                : []),
              {label: isLocal ? 'Save a copy to Downloads' : menuNode.type === 'folder' && menuNode.c.files.length > 1 ? 'Download all files' : 'Download', Icon: ArrowDownToLine, run: () => void download(menuNode)},
              {label: menuNode.type === 'folder' ? 'Open the capture' : 'Open', Icon: ExternalLink, run: () => openFile(fileOf(menuNode))},
              ...(isLocal
                ? []
                : [
                    {label: 'Show in Google Drive', Icon: FolderOpen, run: () => window.open(folderLink(menuNode.c), '_blank', 'noopener')},
                    {label: 'Copy link', Icon: Copy, run: () => copyLink(menuNode)},
                  ]),
              {label: 'Rename', Icon: Pencil, run: () => setRenaming({key: menuNode.key, value: menuNode.type === 'folder' ? menuNode.c.name : baseOf(menuNode.f.name)})},
              {label: checked.has(menuNode.key) ? 'Unselect' : 'Select', Icon: Check, run: () => toggleCheck(menuNode.key)},
            ].map(({label, Icon, run}) => (
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-stone-700 hover:bg-stone-100"
                key={label}
                onClick={() => {
                  setMenu(null);
                  run();
                }}
                type="button">
                <Icon className="h-4 w-4 text-stone-400" /> {label}
              </button>
            ))}
            <div className="my-1 h-px bg-stone-100" />
            <button
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-red-700 hover:bg-red-50"
              onClick={() => {
                setMenu(null);
                setConfirm([menuNode.key]);
              }}
              type="button">
              <Trash2 className="h-4 w-4" /> {menuNode.type === 'folder' ? 'Delete folder' : 'Delete file'}
            </button>
          </div>
        )}

        {/* Delete confirmation */}
        {confirm && confirmNodes.length > 0 && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-stone-950/20 p-4" onClick={() => setConfirm(null)}>
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl ring-1 ring-black/[0.06]" onClick={e => e.stopPropagation()} role="alertdialog">
              <h3 className="text-[15px] font-medium text-stone-900">
                Delete {confirmNodes.length === 1 ? `“${confirmName(confirmNodes[0])}”` : `${confirmNodes.length} items`}?
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-stone-500">
                {confirmNodes.some(n => n.type === 'folder') ? 'Folders go with everything in them. ' : ''}
                {isLocal
                  ? `${confirmNodes.length === 1 ? 'It’s' : 'They’re'} deleted from this computer for good. Browsers can’t use the Recycle Bin, so this can’t be undone.`
                  : `${confirmNodes.length === 1 ? 'It moves' : 'They move'} to the trash in Google Drive, where you can restore ${confirmNodes.length === 1 ? 'it' : 'them'} for 30 days.`}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button autoFocus className={secondary} onClick={() => setConfirm(null)} type="button">
                  Cancel
                </button>
                <button className={`${btn} bg-red-600 text-white hover:bg-red-700`} onClick={() => void remove(confirm)} type="button">
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className={`pointer-events-none absolute bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-lg px-3 py-2 text-[13px] shadow-lg ${toast.error ? 'bg-red-600 text-white' : 'bg-stone-900 text-white'}`}>
            {toast.text}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
