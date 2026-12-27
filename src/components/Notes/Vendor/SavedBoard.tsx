/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// The Saved tab on a project, vendor or person page: paste or drop links, screenshots and files,
// and they're kept here, sorted into pictures, links and files. They also show in Bookmarks.
import {
  ArrowDownToLine,
  ArrowUpRight,
  Bookmark,
  Check,
  ClipboardPaste,
  Copy,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {
  addedAt,
  ago,
  Bm,
  bmApi,
  BmType,
  BOOKMARK_DRIVE_FOLDER,
  domainOf,
  filesOf,
  hasLink,
  hrefOf,
  isTyping,
  linkKey,
  pageCollection,
  pendingItem,
  readClipboard,
  readTransfer,
  saveFile,
  saveImage,
  saveLink,
  Scope,
  sizeOf,
  typeOf,
} from '@/lib/bookmarksClient';
import {driveViewPath} from '@/lib/driveFiles';
import {downloadFromDrive} from '@/lib/driveTransfer';

import {Cover, Lightbox, SiteIcon, TagEditor} from '../Bookmarks/parts';
import styles from './VendorPage.module.css';

interface Props {
  sectionId: string;
  name: string;
  kind: 'project' | 'vendor' | 'person';
  onCount?: (n: number) => void;
}

type Filter = 'any' | BmType;
type Edit = {id: string; title: string; url: string; description: string; tags: string[]; notes: string};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export default function SavedBoard({sectionId, name, kind, onCount}: Props) {
  const [items, setItems] = useState<Bm[]>([]);
  const itemsRef = useRef<Bm[]>([]);
  itemsRef.current = items;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('any');
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const scope: Scope = useMemo(() => ({category: pageCollection(kind), sectionId}), [kind, sectionId]);

  const flash = useCallback((text: string, isError = false) => {
    setToast({text, error: isError});
    setTimeout(() => setToast(t => (t?.text === text ? null : t)), isError ? 6000 : 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    bmApi
      .list(sectionId)
      .then(list => alive && setItems(list))
      .catch(e => alive && setError(e instanceof Error ? e.message : 'Could not load what’s saved here'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [sectionId]);
  const realCount = items.filter(b => !b.pending).length;
  useEffect(() => {
    if (!loading) onCount?.(realCount);
  }, [realCount, loading, onCount]);

  // ── Saving ────────────────────────────────────────────────────────────────
  const ingest = async ({urls, images, files}: {urls: string[]; images: File[]; files: File[]}) => {
    const known = new Set(itemsRef.current.filter(hasLink).map(b => linkKey(b.url)));
    const fresh = urls.filter(u => !known.has(linkKey(u)));
    const dupes = urls.length - fresh.length;
    if (!fresh.length && !images.length && !files.length) {
      if (dupes) flash(dupes === 1 ? 'That link is already saved here' : 'Those links are already saved here');
      return;
    }
    const replace = (pid: string, b: Bm) => setItems(prev => prev.map(x => (x._id === pid ? b : x)));
    const drop = (pid: string) => setItems(prev => prev.filter(x => x._id !== pid));
    const base = {category: scope.category, sectionId};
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
    const jobs = [...images, ...files].map(f => {
      const isImg = f.type.startsWith('image/');
      const local = isImg ? URL.createObjectURL(f) : '';
      const p = pendingItem({...base, kind: isImg ? 'image' : undefined, title: f.name.replace(/\.[^.]+$/, ''), cover: local, attachments: isImg ? [] : [{id: 'x', name: f.name, mimeType: f.type, size: f.size}]});
      setItems(prev => [p, ...prev]);
      return {f, p, isImg, local};
    });
    const uploadsDone = (async () => {
      for (const {f, p, isImg, local} of jobs) {
        const onProgress = (v: number) => setUploads(u => ({...u, [p._id]: v}));
        try {
          replace(p._id, isImg ? await saveImage(f, scope, onProgress) : await saveFile(f, scope, onProgress));
          ok++;
        } catch (e) {
          drop(p._id);
          flash(`${f.name}: ${e instanceof Error ? e.message : 'not saved'}`, true);
        } finally {
          setUploads(u => {
            const next = {...u};
            delete next[p._id];
            return next;
          });
          if (local) setTimeout(() => URL.revokeObjectURL(local), 4000);
        }
      }
    })();
    await Promise.all([...linkJobs, uploadsDone]);
    if (ok) flash(`Saved ${plural(ok, 'item')}${dupes ? ` (${dupes} already here)` : ''}`);
  };

  // Paste anywhere on the page (not while typing, and not when a window is open on top)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target) || edit || lightbox || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      const got = readTransfer(e.clipboardData);
      if (!got.urls.length && !got.images.length && !got.files.length) return;
      e.preventDefault();
      void ingest(got);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const pasteButton = async () => {
    try {
      const got = await readClipboard();
      if (!got.urls.length && !got.images.length) return flash('No link or picture on the clipboard', true);
      await ingest(got);
    } catch {
      flash('The browser didn’t allow reading the clipboard. Press Ctrl+V instead.', true);
    }
  };

  // ── Actions ───────────────────────────────────────────────────────────────
  const patchLocal = (id: string, p: Partial<Bm>) => setItems(prev => prev.map(b => (b._id === id ? {...b, ...p} : b)));
  const open = (b: Bm) => {
    if (b.pending) return;
    if (b.kind === 'image') return setLightbox(b._id);
    const f = filesOf(b)[0];
    if (hasLink(b)) window.open(hrefOf(b.url), '_blank', 'noopener,noreferrer');
    else if (f) window.open(driveViewPath(f.id), '_blank', 'noopener,noreferrer');
    patchLocal(b._id, {openCount: (b.openCount || 0) + 1, lastOpenedAt: Date.now()});
    void bmApi.update(b._id, {opened: true}).catch(() => undefined);
  };
  const toggleFav = (b: Bm) => {
    patchLocal(b._id, {favorite: !b.favorite});
    bmApi.update(b._id, {favorite: !b.favorite}).catch(e => {
      patchLocal(b._id, {favorite: b.favorite});
      flash(e instanceof Error ? e.message : 'Not saved', true);
    });
  };
  const remove = async (b: Bm) => {
    const files = filesOf(b).length;
    if (!confirm(`Delete “${b.title}”?${files ? `\n\nThe ${files === 1 ? 'file stays' : 'files stay'} in your Google Drive (folder “${BOOKMARK_DRIVE_FOLDER}”).` : ''}`)) return;
    setItems(prev => prev.filter(x => x._id !== b._id));
    if (lightbox === b._id) setLightbox(null);
    try {
      await bmApi.remove(b._id);
    } catch (e) {
      setItems(prev => [b, ...prev]);
      flash(e instanceof Error ? e.message : 'Could not delete', true);
    }
  };
  const copyLink = (b: Bm) =>
    navigator.clipboard
      .writeText(hrefOf(b.url))
      .then(() => {
        setCopied(b._id);
        setTimeout(() => setCopied(c => (c === b._id ? null : c)), 1500);
      })
      .catch(() => flash('Couldn’t copy', true));
  const download = async (b: Bm) => {
    const f = filesOf(b)[0];
    if (!f || busyFile) return;
    setBusyFile(b._id);
    try {
      await downloadFromDrive(f);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not download', true);
    } finally {
      setBusyFile(null);
    }
  };
  const startEdit = (b: Bm) => {
    setLightbox(null);
    setEdit({id: b._id, title: b.title, url: hasLink(b) ? b.url : '', description: b.description || '', tags: b.tags || [], notes: b.notes || ''});
  };
  const saveEdit = async () => {
    if (!edit) return;
    const b = items.find(x => x._id === edit.id);
    if (!b) return setEdit(null);
    const patch = {title: edit.title.trim() || b.title, description: edit.description, tags: edit.tags, notes: edit.notes, ...(hasLink(b) && edit.url.trim() ? {url: hrefOf(edit.url.trim())} : {})};
    patchLocal(b._id, patch);
    setEdit(null);
    try {
      await bmApi.update(b._id, patch);
    } catch (e) {
      patchLocal(b._id, b);
      flash(e instanceof Error ? e.message : 'Not saved', true);
    }
  };

  // ── Grouping ──────────────────────────────────────────────────────────────
  const sorted = useMemo(() => [...items].sort((a, b) => Number(!!b.pending) - Number(!!a.pending) || Number(!!b.favorite) - Number(!!a.favorite) || addedAt(b) - addedAt(a)), [items]);
  const groups = useMemo(() => {
    const g = {image: [] as Bm[], link: [] as Bm[], file: [] as Bm[]};
    sorted.forEach(b => g[typeOf(b)].push(b));
    return g;
  }, [sorted]);
  const pictures = groups.image.filter(b => !b.pending);

  const hover = 'flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-zinc-600 shadow-sm backdrop-blur hover:bg-white hover:text-zinc-900';
  const tools = (b: Bm) =>
    b.pending ? null : (
      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button aria-label="Favourite" className={hover} onClick={() => toggleFav(b)} type="button">
          <Star className={`h-3.5 w-3.5 ${b.favorite ? 'text-amber-400' : ''}`} fill={b.favorite ? 'currentColor' : 'none'} />
        </button>
        {hasLink(b) && (
          <button aria-label="Copy link" className={hover} onClick={() => copyLink(b)} type="button">
            {copied === b._id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        )}
        {filesOf(b)[0] && (
          <button aria-label="Download" className={hover} onClick={() => void download(b)} type="button">
            {busyFile === b._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
          </button>
        )}
        <button aria-label="Edit" className={hover} onClick={() => startEdit(b)} type="button">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button aria-label="Delete" className={`${hover} hover:!text-red-600`} onClick={() => void remove(b)} type="button">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  const clickable = (b: Bm) => ({
    onClick: (e: React.MouseEvent) => !(e.target as HTMLElement).closest('a,button') && open(b),
    onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && e.target === e.currentTarget && open(b),
    role: 'button',
    tabIndex: 0,
  });

  const heading = (icon: React.ReactNode, label: string, n: number) => (
    <h3 className="mb-2.5 mt-1 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
      {icon}
      {label}
      <span className="font-medium tabular-nums">{n}</span>
    </h3>
  );
  const show = (t: BmType) => (filter === 'any' || filter === t) && groups[t].length > 0;

  return (
    <section
      aria-label="Saved"
      className={`${styles.card} ${styles.wide} relative`}
      data-drop={dragging || undefined}
      id="vendor-saved"
      onDragEnter={e => {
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
          if (files.length) void ingest({urls: [], images: files.filter(f => f.type.startsWith('image/')), files: files.filter(f => !f.type.startsWith('image/'))});
        }}
        ref={fileInput}
        type="file"
      />
      <div className={styles.cardHead}>
        <h2>
          <Bookmark className="h-4 w-4" />
          Saved
          {realCount > 0 && <small>{realCount}</small>}
        </h2>
        {realCount > 0 && (
          <div className="flex items-center rounded-lg bg-zinc-100 p-0.5">
            {(
              [
                ['any', 'All', realCount],
                ['image', 'Pictures', groups.image.length],
                ['link', 'Links', groups.link.length],
                ['file', 'Files', groups.file.length],
              ] as [Filter, string, number][]
            )
              .filter(([id, , n]) => id === 'any' || n > 0)
              .map(([id, label, n]) => (
                <button
                  className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] font-semibold ${filter === id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'}`}
                  key={id}
                  onClick={() => setFilter(id)}
                  type="button">
                  {label}
                  {id !== 'any' && <span className="text-[10.5px] font-medium tabular-nums text-zinc-400">{n}</span>}
                </button>
              ))}
          </div>
        )}
        <button className={styles.btn} onClick={() => void pasteButton()} type="button">
          <ClipboardPaste className="h-3.5 w-3.5" /> Paste
        </button>
        <button className={styles.btn} onClick={() => fileInput.current?.click()} type="button">
          <Upload className="h-3.5 w-3.5" /> Upload
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {[0, 1, 2, 3].map(i => (
            <div className="h-[180px] animate-pulse rounded-xl bg-zinc-100" key={i} />
          ))}
        </div>
      ) : error ? (
        <p className="py-6 text-center text-[13px] text-red-600">{error}</p>
      ) : !items.length ? (
        <button
          className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-zinc-200 px-6 py-10 text-center transition-colors hover:border-[#9fb592] hover:bg-[#f7faf4]"
          onClick={() => void pasteButton()}
          type="button">
          <ClipboardPaste className="h-7 w-7 text-zinc-300" />
          <span className="text-[14px] font-semibold text-zinc-700">Paste links and screenshots for {name}</span>
          <span className="max-w-md text-[12.5px] leading-relaxed text-zinc-500">
            Copy a link or a picture anywhere, come back here and press <b className="font-semibold text-zinc-700">Ctrl+V</b>. You can also drop files, pictures or links on this box. Links get their page’s picture and summary; pictures and files are kept in your
            Google Drive.
          </span>
        </button>
      ) : (
        <div className="space-y-6">
          <p className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-[12px] text-zinc-500">
            <ClipboardPaste className="h-3.5 w-3.5 flex-shrink-0 text-zinc-400" />
            <span>
              Press <b className="font-semibold text-zinc-700">Ctrl+V</b> on this page to save a copied link or picture here, or drop files on this box. Everything here also appears in Bookmarks.
            </span>
          </p>

          {show('image') && (
            <div>
              {filter === 'any' && heading(<ImageIcon className="h-3.5 w-3.5" />, 'Pictures', groups.image.length)}
              <div className="columns-2 gap-3 sm:columns-3 xl:columns-4">
                {groups.image.map(b => (
                  <figure className="group relative mb-3 cursor-zoom-in break-inside-avoid overflow-hidden rounded-xl border border-zinc-200 bg-white" key={b._id} {...clickable(b)}>
                    <Cover b={b} natural progress={uploads[b._id]} />
                    {tools(b)}
                    {b.favorite && <Star className="absolute left-2 top-2 h-4 w-4 text-amber-400 drop-shadow" fill="currentColor" />}
                    <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/60 to-transparent px-2.5 pb-2 pt-6 text-[11.5px] font-medium text-white opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                      <span className="block truncate">{b.title}</span>
                      <span className="block text-[10.5px] text-white/70">{ago(addedAt(b))}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}

          {show('link') && (
            <div>
              {filter === 'any' && heading(<Link2 className="h-3.5 w-3.5" />, 'Links', groups.link.length)}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
                {groups.link.map(b => (
                  <article className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-shadow hover:shadow-[0_12px_30px_-20px_rgba(0,0,0,0.45)]" key={b._id} {...clickable(b)}>
                    <Cover b={b} progress={uploads[b._id]} />
                    {tools(b)}
                    <div className="flex flex-1 flex-col gap-1 px-3 pb-2.5 pt-2">
                      <h4 className="line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-900">
                        {b.favorite && <Star className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-amber-400" fill="currentColor" />}
                        {b.title}
                      </h4>
                      {b.description && b.description !== b.title && <p className="line-clamp-2 text-[12px] leading-relaxed text-zinc-500">{b.description}</p>}
                      <p className="mt-auto flex min-w-0 items-center gap-1.5 pt-1 text-[11px] text-zinc-400">
                        <SiteIcon b={b} size={15} />
                        <span className="truncate">{b.siteName || domainOf(b.url)}</span>
                        <span className="flex-shrink-0">· {ago(addedAt(b))}</span>
                        <ArrowUpRight className="ml-auto h-3.5 w-3.5 flex-shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {show('file') && (
            <div>
              {filter === 'any' && heading(<FileText className="h-3.5 w-3.5" />, 'Files', groups.file.length)}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-2">
                {groups.file.map(b => (
                  <li className="group relative flex cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 bg-white p-2.5 pr-3 hover:border-zinc-300" key={b._id} {...clickable(b)}>
                    {b.pending ? <Loader2 className="m-2 h-5 w-5 animate-spin text-zinc-400" /> : <SiteIcon b={b} size={38} />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-zinc-900">{b.title}</p>
                      <p className="truncate text-[11px] text-zinc-400">
                        {b.pending ? `Uploading ${Math.round((uploads[b._id] || 0) * 100)}%` : [sizeOf(filesOf(b)[0]?.size), ago(addedAt(b))].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {tools(b)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[14px] bg-[#f3f7ef]/85 backdrop-blur-[1px]">
          <div className="text-center">
            <Upload className="mx-auto h-7 w-7" style={{color: 'var(--n-accent)'}} />
            <p className="mt-1.5 text-[14px] font-bold text-zinc-800">Drop to save to {name}</p>
          </div>
        </div>
      )}

      {edit && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-zinc-950/30 p-4" onMouseDown={e => e.target === e.currentTarget && setEdit(null)}>
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
            onKeyDown={e => {
              if (e.key === 'Escape') setEdit(null);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void saveEdit();
            }}
            role="dialog"
            aria-label="Edit saved item">
            <div className="mb-4 flex items-center gap-2">
              <h3 className="flex-1 text-[15px] font-bold">Edit</h3>
              <button aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100" onClick={() => setEdit(null)} type="button">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Name</span>
                <input autoFocus className="h-9 w-full rounded-lg border border-zinc-200 px-2.5 text-[14px] font-semibold outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]" onChange={e => setEdit({...edit, title: e.target.value})} value={edit.title} />
              </label>
              {edit.url && (
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Link</span>
                  <input className="h-9 w-full rounded-lg border border-zinc-200 px-2.5 text-[13px] text-blue-700 outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]" onChange={e => setEdit({...edit, url: e.target.value})} value={edit.url} />
                </label>
              )}
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Description</span>
                <textarea className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[13px] outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]" onChange={e => setEdit({...edit, description: e.target.value})} rows={2} value={edit.description} />
              </label>
              <div>
                <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Tags</span>
                <TagEditor onChange={tags => setEdit({...edit, tags})} suggestions={[...new Set(items.flatMap(b => b.tags || []))]} tags={edit.tags} />
              </div>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-zinc-600">Notes</span>
                <textarea className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-[13px] outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]" onChange={e => setEdit({...edit, notes: e.target.value})} rows={3} value={edit.notes} />
              </label>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button className="h-9 rounded-lg px-3 text-[13px] font-medium text-zinc-500 hover:bg-zinc-100" onClick={() => setEdit(null)} type="button">
                Cancel
              </button>
              <button className="h-9 rounded-lg px-4 text-[13px] font-semibold text-white" onClick={() => void saveEdit()} style={{background: 'var(--n-accent)'}} type="button">
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`pointer-events-none fixed bottom-6 left-1/2 z-[120] max-w-[90%] -translate-x-1/2 rounded-full px-4 py-2 text-center text-[12.5px] font-semibold shadow-lg ${toast.error ? 'bg-red-600 text-white' : 'bg-zinc-900 text-white'}`}
          role="status">
          {toast.text}
        </div>
      )}
      {lightbox && <Lightbox id={lightbox} list={pictures} onClose={() => setLightbox(null)} onEdit={startEdit} onId={setLightbox} />}
    </section>
  );
}
