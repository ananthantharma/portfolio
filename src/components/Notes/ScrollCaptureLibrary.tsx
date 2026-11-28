/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// Saved scroll captures: every capture is a folder in Google Drive ("Scroll captures/<name>/<name>.pdf").
// Browse, preview, download, rename, open in Drive, copy links and delete (to the Drive trash).
import {
  ArrowDownToLine,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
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

import {downloadFromDrive} from '@/lib/driveTransfer';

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
type Sort = 'newest' | 'oldest' | 'name';

const sizeOf = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : n ? `${n} B` : '');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
const isPart = (f: CaptureFile) => / – part \d+\.[a-z]+$/i.test(f.name);
/** The whole capture: the PDF named like the folder, else any PDF that isn't a part, else the newest part. */
const mainFile = (c: Capture) =>
  c.files.find(f => f.name.replace(/\.[^.]+$/, '') === c.name) ||
  c.files.find(f => f.mimeType === 'application/pdf' && !isPart(f)) ||
  [...c.files].sort((a, b) => b.name.localeCompare(a.name, undefined, {numeric: true}))[0];
const folderLink = (c: Capture) => (c.kind === 'folder' ? c.webViewLink || `https://drive.google.com/drive/folders/${c.id}` : mainFile(c)?.webViewLink);
const fileLink = (f?: CaptureFile) => (f ? f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` : '');

function groupOf(iso: string) {
  const d = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = 86400000;
  if (d >= start) return 'Today';
  if (d.getTime() >= start.getTime() - day) return 'Yesterday';
  if (d.getTime() >= start.getTime() - 6 * day) return 'This week';
  return d.toLocaleDateString(undefined, {month: 'long', year: 'numeric'});
}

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
  const [sort, setSort] = useState<Sort>('newest');
  const [current, setCurrent] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<{id: string; value: string} | null>(null);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [menu, setMenu] = useState<{id: string; x: number; y: number} | null>(null);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => setMounted(true), []);

  const flash = useCallback((text: string, error = false) => {
    setToast({text, error});
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await api.list();
      setItems(list);
      setCurrent(c => (c && list.some(x => x.id === c) ? c : list[0]?.id || null));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your captures');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void load();
    setTimeout(() => searchRef.current?.focus(), 60);
  }, [isOpen, load]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = items.filter(c => {
      const hay = `${c.name} ${c.files.map(f => f.name).join(' ')} ${when(c.createdTime)}`.toLowerCase();
      return words.every(w => hay.includes(w));
    });
    if (sort === 'oldest') list.sort((a, b) => a.createdTime.localeCompare(b.createdTime));
    else if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'}));
    else list.sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    return list;
  }, [items, query, sort]);

  const cur = items.find(c => c.id === current) || null;
  const totalSize = useMemo(() => items.reduce((s, c) => s + c.size, 0), [items]);

  // ── Actions ──
  const setBusyFor = (id: string, what: string) => setBusy(b => {
    const next = {...b};
    if (what) next[id] = what;
    else delete next[id];
    return next;
  });

  const download = async (c: Capture) => {
    const f = mainFile(c);
    if (!f) return flash('This capture has no file in it', true);
    setBusyFor(c.id, 'download');
    try {
      await downloadFromDrive({id: f.id, name: f.name, mimeType: f.mimeType});
    } catch {
      flash('Could not download it. Try Open in Drive.', true);
    } finally {
      setBusyFor(c.id, '');
    }
  };

  const downloadMany = async (ids: string[]) => {
    for (const id of ids) {
      const c = items.find(x => x.id === id);
      if (c) await download(c);
    }
  };

  const commitRename = async () => {
    if (!renaming) return;
    const c = items.find(x => x.id === renaming.id);
    const name = renaming.value.trim();
    setRenaming(null);
    if (!c || !name || name === c.name) return;
    const before = items;
    // The capture and the files named after it change together
    setItems(list =>
      list.map(x =>
        x.id !== c.id
          ? x
          : {
              ...x,
              name,
              files: x.files.map(f => {
                const ext = f.name.match(/\.[^.]+$/)?.[0] || '';
                const base = f.name.slice(0, f.name.length - ext.length);
                if (base === c.name || x.kind === 'file') return {...f, name: name + ext};
                if (base.startsWith(`${c.name} – part `)) return {...f, name: name + base.slice(c.name.length) + ext};
                return f;
              }),
            },
      ),
    );
    try {
      await api.rename(c.kind === 'folder' ? c.id : mainFile(c)!.id, name);
      flash('Renamed');
    } catch (e) {
      setItems(before);
      flash(e instanceof Error ? e.message : 'Could not rename it', true);
    }
  };

  const remove = async (ids: string[]) => {
    setConfirm(null);
    const doomed = items.filter(c => ids.includes(c.id));
    setItems(list => list.filter(c => !ids.includes(c.id)));
    setChecked(new Set());
    if (current && ids.includes(current)) setCurrent(shown.find(c => !ids.includes(c.id))?.id || null);
    const failed: Capture[] = [];
    for (const c of doomed) {
      try {
        await api.remove(c.kind === 'folder' ? c.id : mainFile(c)!.id);
      } catch {
        failed.push(c);
      }
    }
    if (failed.length) {
      setItems(list => [...list, ...failed]);
      flash(`Could not delete ${failed.length === 1 ? failed[0].name : `${failed.length} captures`}`, true);
    } else flash(doomed.length === 1 ? 'Moved to the Drive trash' : `${doomed.length} captures moved to the Drive trash`);
  };

  const copyLink = (c: Capture) => {
    const link = fileLink(mainFile(c)) || folderLink(c) || '';
    navigator.clipboard.writeText(link).then(
      () => flash('Link copied'),
      () => flash('Could not copy', true),
    );
  };

  const toggleCheck = (id: string) =>
    setChecked(s => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // ── Keyboard: / search, ↑↓ move, Enter open, F2 rename, Delete, Esc ──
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
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) {
        e.preventDefault();
        const i = shown.findIndex(c => c.id === current);
        const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        setCurrent(next.id);
        listRef.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView({block: 'nearest'});
      } else if (e.key === 'Enter' && cur) {
        window.open(fileLink(mainFile(cur)), '_blank', 'noopener');
      } else if (e.key === 'F2' && cur) {
        e.preventDefault();
        setRenaming({id: cur.id, value: cur.name});
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (checked.size || cur)) {
        e.preventDefault();
        setConfirm(checked.size ? [...checked] : [cur!.id]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checked, confirm, cur, current, isOpen, menu, onClose, query, renaming, shown]);

  if (!mounted || !isOpen) return null;

  const btn = 'flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50';
  const primary = `${btn} bg-[#405b43] text-white hover:bg-[#2e4731]`;
  const secondary = `${btn} border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`;
  const icon = 'flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900';

  // Rows, grouped by when they were made (only when sorted by date)
  const rows: React.ReactNode[] = [];
  let lastGroup = '';
  for (const c of shown) {
    const g = sort === 'name' ? '' : groupOf(c.createdTime);
    if (g && g !== lastGroup) {
      rows.push(
        <p className="px-4 pb-1 pt-4 text-[12px] font-medium text-stone-500" key={`g-${g}`}>
          {g}
        </p>,
      );
      lastGroup = g;
    }
    const active = c.id === current;
    const isChecked = checked.has(c.id);
    const early = /\(stopped early\)/i.test(c.name);
    rows.push(
      <div
        className={`group relative mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors ${active ? 'bg-[#eef3e8]' : 'hover:bg-stone-100/70'}`}
        data-id={c.id}
        key={c.id}
        onClick={() => setCurrent(c.id)}
        onContextMenu={e => {
          e.preventDefault();
          setCurrent(c.id);
          setMenu({id: c.id, x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - 260)});
        }}
        onDoubleClick={() => setRenaming({id: c.id, value: c.name})}>
        {active && <span className="absolute -left-2 top-2 bottom-2 w-[2px] rounded-full bg-[#405b43]" />}
        <button
          aria-label={isChecked ? 'Unselect' : 'Select'}
          className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border transition-colors ${isChecked ? 'border-[#405b43] bg-[#405b43] text-white' : 'border-stone-300 bg-white text-transparent opacity-0 group-hover:opacity-100'} ${checked.size ? 'opacity-100' : ''}`}
          onClick={e => {
            e.stopPropagation();
            toggleCheck(c.id);
          }}
          type="button">
          <Check className="h-3.5 w-3.5" />
        </button>
        <span className="flex h-9 w-8 flex-shrink-0 items-center justify-center rounded-md bg-[#fbe9e7] text-[9px] font-semibold text-[#b42318]">PDF</span>
        <div className="min-w-0 flex-1">
          {renaming?.id === c.id ? (
            <input
              autoFocus
              className="h-7 w-full rounded-md border border-[#7d9b70] bg-white px-2 text-[13px] text-stone-900 outline-none ring-2 ring-[#e0e7d9]"
              onBlur={() => void commitRename()}
              onChange={e => setRenaming({id: c.id, value: e.target.value})}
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
            <p className="truncate text-[13.5px] font-medium text-stone-900" title={c.name}>
              {c.name}
            </p>
          )}
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] tabular-nums text-stone-500">
            {when(c.createdTime)}
            {c.size ? <span>· {sizeOf(c.size)}</span> : null}
            {c.files.length > 1 && <span>· {c.files.length} files</span>}
            {early && <span className="text-amber-700">· stopped early</span>}
          </p>
        </div>
        <div className={`flex flex-shrink-0 items-center ${busy[c.id] ? '' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}>
          <button
            aria-label="Download"
            className={icon}
            disabled={!!busy[c.id]}
            onClick={e => {
              e.stopPropagation();
              void download(c);
            }}
            title="Download"
            type="button">
            {busy[c.id] ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
          </button>
          <button
            aria-label="More"
            className={icon}
            onClick={e => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setCurrent(c.id);
              setMenu({id: c.id, x: Math.min(r.right - 200, window.innerWidth - 220), y: r.bottom + 4});
            }}
            title="More"
            type="button">
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>,
    );
  }

  const menuItem = menu ? items.find(c => c.id === menu.id) : undefined;
  const confirmNames = confirm ? items.filter(c => confirm.includes(c.id)) : [];
  const curFile = cur ? mainFile(cur) : undefined;

  return createPortal(
    <div aria-label="Scroll captures" aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center sm:p-4" role="dialog">
      <div className="absolute inset-0 bg-stone-950/30" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-6xl flex-col overflow-hidden bg-[#fbfaf7] text-stone-800 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] sm:h-[min(860px,92vh)] sm:rounded-2xl sm:ring-1 sm:ring-black/[0.06]" onClick={() => setMenu(null)}>
        {/* Header */}
        <header className="flex flex-shrink-0 flex-wrap items-center gap-3 border-b border-stone-200/80 px-4 py-3 sm:px-6">
          <div className="mr-auto min-w-0">
            <h2 className="text-[16px] font-medium text-stone-900">Scroll captures</h2>
            <p className="text-[12px] tabular-nums text-stone-500">
              {items.length} capture{items.length === 1 ? '' : 's'}
              {totalSize ? ` · ${sizeOf(totalSize)}` : ''} · in Google Drive
            </p>
          </div>
          <div className="relative order-last w-full sm:order-none sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-[13px] outline-none placeholder:text-stone-400 focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]"
              onChange={e => setQuery(e.target.value)}
              placeholder="Search captures"
              ref={searchRef}
              value={query}
            />
            {!query && <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-stone-200 px-1 text-[10px] text-stone-400">/</kbd>}
          </div>
          <select
            aria-label="Sort"
            className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-[13px] text-stone-700 outline-none focus:border-[#7d9b70]"
            onChange={e => setSort(e.target.value as Sort)}
            value={sort}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name</option>
          </select>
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
          <div className="flex flex-shrink-0 items-center gap-2 border-b border-stone-200/80 bg-[#eef3e8] px-4 py-2 text-[13px] sm:px-6">
            <span className="font-medium tabular-nums text-[#2e4731]">{checked.size} selected</span>
            <span className="flex-1" />
            <button className={secondary} onClick={() => void downloadMany([...checked])} type="button">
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
          {/* List */}
          <div className="flex min-w-0 flex-1 flex-col border-stone-200/80 md:max-w-[420px] md:border-r" ref={listRef}>
            <div className="min-h-0 flex-1 overflow-y-auto pb-4">
              {loading && !items.length ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2, 3, 4].map(i => (
                    <div className="h-12 rounded-lg bg-stone-200/50" key={i} />
                  ))}
                </div>
              ) : loadError ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <p className="text-[14px] font-medium text-stone-800">{loadError}</p>
                  <button className={secondary} onClick={() => void load()} type="button">
                    Try again
                  </button>
                </div>
              ) : !shown.length ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <FileText className="h-7 w-7 text-stone-300" />
                  <p className="text-[14px] font-medium text-stone-800">{query ? 'Nothing matches that' : 'No captures yet'}</p>
                  {!query && <p className="max-w-xs text-[13px] text-stone-500">Finished scroll captures are saved here, each in a folder of its own.</p>}
                  {!query && onNewCapture && (
                    <button className={primary} onClick={onNewCapture} type="button">
                      <Plus className="h-4 w-4" /> New capture
                    </button>
                  )}
                </div>
              ) : (
                rows
              )}
            </div>
          </div>

          {/* Preview */}
          <section className="hidden min-w-0 flex-1 flex-col md:flex">
            {cur ? (
              <>
                <div className="flex flex-shrink-0 items-start gap-3 border-b border-stone-200/80 px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <button className="group/name flex max-w-full items-center gap-2 text-left" onClick={() => setRenaming({id: cur.id, value: cur.name})} title="Rename (F2)" type="button">
                      <h3 className="truncate font-[Georgia,'Times_New_Roman',serif] text-[22px] leading-tight tracking-[-0.01em] text-stone-900">{cur.name}</h3>
                      <Pencil className="h-3.5 w-3.5 flex-shrink-0 text-stone-400 opacity-0 transition-opacity group-hover/name:opacity-100" />
                    </button>
                    <p className="mt-1 text-[12px] tabular-nums text-stone-500">
                      Saved {when(cur.createdTime)}
                      {cur.size ? ` · ${sizeOf(cur.size)}` : ''}
                      {curFile ? ` · ${curFile.name}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-stone-200/80 px-6 py-3">
                  <button className={primary} disabled={!!busy[cur.id]} onClick={() => void download(cur)} type="button">
                    {busy[cur.id] ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download
                  </button>
                  <a className={secondary} href={fileLink(curFile)} rel="noopener noreferrer" target="_blank">
                    <ExternalLink className="h-4 w-4" /> Open
                  </a>
                  <a className={secondary} href={folderLink(cur)} rel="noopener noreferrer" target="_blank">
                    <FolderOpen className="h-4 w-4" /> Folder
                  </a>
                  <button className={secondary} onClick={() => copyLink(cur)} type="button">
                    <Copy className="h-4 w-4" /> Copy link
                  </button>
                  <span className="flex-1" />
                  <button className={icon} onClick={() => setConfirm([cur.id])} title="Delete" type="button">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 bg-stone-100/60 p-4">
                  {curFile ? (
                    <iframe
                      className="h-full w-full rounded-lg border border-stone-200 bg-white"
                      key={curFile.id}
                      src={`https://drive.google.com/file/d/${curFile.id}/preview`}
                      title={`Preview of ${cur.name}`}
                    />
                  ) : (
                    <p className="pt-16 text-center text-[13px] text-stone-500">This capture folder is empty.</p>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-[13px] text-stone-500">Pick a capture to preview it</div>
            )}
          </section>
        </div>

        <footer className="hidden flex-shrink-0 items-center gap-4 border-t border-stone-200/80 px-6 py-2 text-[11px] text-stone-500 lg:flex">
          <span>
            <kbd className="font-medium text-stone-600">/</kbd> search
          </span>
          <span>
            <kbd className="font-medium text-stone-600">↑ ↓</kbd> move
          </span>
          <span>
            <kbd className="font-medium text-stone-600">Enter</kbd> open
          </span>
          <span>
            <kbd className="font-medium text-stone-600">F2</kbd> rename
          </span>
          <span>
            <kbd className="font-medium text-stone-600">Delete</kbd> move to trash
          </span>
          <span className="flex-1" />
          <span>Double-click to rename · right-click for more</span>
        </footer>

        {/* Menu */}
        {menu && menuItem && (
          <div
            className="fixed z-30 w-52 rounded-xl border border-stone-200 bg-white p-1 text-[13px] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]"
            onClick={e => e.stopPropagation()}
            style={{left: menu.x, top: menu.y}}>
            {[
              {label: 'Download', Icon: ArrowDownToLine, run: () => void download(menuItem)},
              {label: 'Open', Icon: ExternalLink, run: () => window.open(fileLink(mainFile(menuItem)), '_blank', 'noopener')},
              {label: 'Open folder in Drive', Icon: FolderOpen, run: () => window.open(folderLink(menuItem), '_blank', 'noopener')},
              {label: 'Copy link', Icon: Copy, run: () => copyLink(menuItem)},
              {label: 'Rename', Icon: Pencil, run: () => setRenaming({id: menuItem.id, value: menuItem.name})},
              {label: checked.has(menuItem.id) ? 'Unselect' : 'Select', Icon: Check, run: () => toggleCheck(menuItem.id)},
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
                setConfirm([menuItem.id]);
              }}
              type="button">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        )}

        {/* Delete confirmation */}
        {confirm && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-stone-950/20 p-4" onClick={() => setConfirm(null)}>
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl ring-1 ring-black/[0.06]" onClick={e => e.stopPropagation()} role="alertdialog">
              <h3 className="text-[15px] font-medium text-stone-900">
                Delete {confirmNames.length === 1 ? `“${confirmNames[0].name}”` : `${confirmNames.length} captures`}?
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-stone-500">
                {confirmNames.length === 1 ? 'It moves' : 'They move'} to the trash in Google Drive, where you can restore {confirmNames.length === 1 ? 'it' : 'them'} for 30 days.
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
