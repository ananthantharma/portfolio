/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element */
'use client';

// Pieces shared by the Bookmarks window and the Saved tab on project, vendor and person pages.
import {ArrowDownToLine, ChevronLeft, ChevronRight, ExternalLink, Globe, Loader2, Pencil, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';

import {Bm, BmFile, coverOf, domainOf, dotOf, faviconOf, filesOf, fileTone, hasLink, sizeOf} from '@/lib/bookmarksClient';
import {driveViewPath} from '@/lib/driveFiles';
import {downloadFromDrive, fetchDriveFile} from '@/lib/driveTransfer';

import type {VendorOption} from '../Tasks/TaskExtras';

export const GREEN = '#405b43';

/** Small square site icon (or file badge). */
export function SiteIcon({b, size = 40}: {b: Bm; size?: number}) {
  const [broken, setBroken] = useState(false);
  const box = {width: size, height: size};
  if (b.kind === 'image' && coverOf(b)) {
    return <img alt="" className="flex-shrink-0 rounded-lg border border-zinc-200/80 object-cover" src={b.pending ? b.cover : coverOf(b)} style={box} />;
  }
  const files = filesOf(b);
  if (!hasLink(b) && files.length) {
    const t = fileTone(files[0]);
    return (
      <span className="flex flex-shrink-0 items-center justify-center rounded-lg text-[9.5px] font-extrabold tracking-wide" style={{...box, background: t.bg, color: t.fg}}>
        {t.label}
      </span>
    );
  }
  const src = faviconOf(b);
  return (
    <span className="flex flex-shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white" style={box}>
      {src && !broken ? (
        <img alt="" className="object-contain" onError={() => setBroken(true)} src={src} style={{width: size * 0.55, height: size * 0.55}} />
      ) : (
        <Globe className="text-zinc-300" style={{width: size * 0.45, height: size * 0.45}} />
      )}
    </span>
  );
}

/**
 * The picture at the top of a card: a saved picture, a link's preview image, or a tidy placeholder.
 * `natural` keeps the picture's own shape (for the moodboard); otherwise it fills the box.
 */
export function Cover({b, natural, className = '', progress}: {b: Bm; natural?: boolean; className?: string; progress?: number}) {
  const src = b.pending ? b.cover || '' : coverOf(b);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const ratio = b.kind === 'image' && b.width && b.height ? `${b.width} / ${b.height}` : undefined;

  let inner: React.ReactNode;
  if (src && !broken) {
    inner = (
      <img
        alt=""
        className={natural ? 'block h-auto w-full' : 'absolute inset-0 h-full w-full object-cover'}
        draggable={false}
        loading="lazy"
        onError={() => setBroken(true)}
        src={src}
        style={natural && ratio ? {aspectRatio: ratio} : undefined}
      />
    );
  } else if (hasLink(b) || b.pending) {
    const domain = b.url ? domainOf(b.url) : '';
    const tint = dotOf(domain || b.title || 'x');
    inner = (
      <div className={`${natural ? 'aspect-[16/9] w-full' : 'absolute inset-0'} flex flex-col items-center justify-center gap-2`} style={{background: `linear-gradient(135deg, ${tint}14, ${tint}2e)`}}>
        <SiteIcon b={b} size={44} />
        {domain && <span className="max-w-[85%] truncate text-[11px] font-semibold text-zinc-500">{domain}</span>}
      </div>
    );
  } else {
    const f = filesOf(b)[0];
    const t = f ? fileTone(f) : {label: 'FILE', bg: '#f1f5f9', fg: '#475569'};
    inner = (
      <div className={`${natural ? 'aspect-[4/3] w-full' : 'absolute inset-0'} flex flex-col items-center justify-center gap-1.5`} style={{background: t.bg}}>
        <span className="rounded-lg bg-white/70 px-2.5 py-1.5 text-[15px] font-extrabold tracking-wide" style={{color: t.fg}}>
          {t.label}
        </span>
        {f?.size ? <span className="text-[10.5px] font-medium" style={{color: t.fg}}>{sizeOf(f.size)}</span> : null}
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden bg-zinc-100 ${natural ? '' : 'aspect-[16/10]'} ${className}`}>
      {inner}
      {b.pending && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/55 backdrop-blur-[1px]">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-600" />
          <span className="text-[11px] font-semibold text-zinc-600">{progress !== undefined ? `Uploading ${Math.round(progress * 100)}%` : 'Saving…'}</span>
        </div>
      )}
    </div>
  );
}

export function FileChip({f, busy, onDownload, onRemove}: {f: BmFile; busy?: boolean; onDownload: () => void; onRemove?: () => void}) {
  const t = fileTone(f);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-1 transition-colors hover:border-zinc-300 hover:bg-white">
      <span className="flex h-6 w-7 flex-shrink-0 items-center justify-center rounded-md text-[8.5px] font-extrabold" style={{background: t.bg, color: t.fg}}>
        {t.label}
      </span>
      <a className="min-w-0 flex-1 truncate text-[12px] font-medium text-zinc-700 hover:text-zinc-900" href={driveViewPath(f.id)} rel="noopener noreferrer" target="_blank" title={`Open ${f.name}`}>
        {f.name}
      </a>
      {f.size ? <span className="flex-shrink-0 text-[10.5px] tabular-nums text-zinc-400">{sizeOf(f.size)}</span> : null}
      <button className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900" disabled={busy} onClick={onDownload} title="Download" type="button">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
      </button>
      {onRemove && (
        <button className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-zinc-400 hover:bg-red-50 hover:text-red-600" onClick={onRemove} title="Remove from this bookmark" type="button">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function TagEditor({tags, onChange, suggestions}: {tags: string[]; onChange: (t: string[]) => void; suggestions: string[]}) {
  const [val, setVal] = useState('');
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, '').replace(/,+$/, '');
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setVal('');
  };
  const hints = suggestions.filter(s => !tags.includes(s) && (!val || s.toLowerCase().includes(val.toLowerCase()))).slice(0, 6);
  return (
    <div>
      <div className="flex min-h-[38px] flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 focus-within:border-[#7d9b70] focus-within:ring-2 focus-within:ring-[#e0e7d9]">
        {tags.map(t => (
          <span className="flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[12px] font-medium text-zinc-700" key={t}>
            #{t}
            <button className="text-zinc-400 hover:text-zinc-700" onClick={() => onChange(tags.filter(x => x !== t))} type="button">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          className="min-w-[90px] flex-1 border-0 bg-transparent p-0 text-[13px] outline-none focus:ring-0"
          onBlur={() => val.trim() && add(val)}
          onChange={e => setVal(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(val);
            } else if (e.key === 'Backspace' && !val && tags.length) onChange(tags.slice(0, -1));
          }}
          placeholder={tags.length ? '' : 'Add tags'}
          value={val}
        />
      </div>
      {hints.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {hints.map(h => (
            <button className="rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800" key={h} onClick={() => add(h)} type="button">
              + #{h}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const KIND_LABEL: Record<VendorOption['kind'], string> = {project: 'Projects', vendor: 'Vendors', person: 'People'};

/** Choose the project, vendor or person page something is saved to. */
export function PagePicker({value, onChange, pages, className = '', emptyLabel = 'No page'}: {value: string | null | undefined; onChange: (id: string | null) => void; pages: VendorOption[] | null; className?: string; emptyLabel?: string}) {
  const groups = (['project', 'vendor', 'person'] as const).map(k => ({k, list: (pages || []).filter(p => p.kind === k).sort((a, b) => a.name.localeCompare(b.name))})).filter(g => g.list.length);
  const known = !value || (pages || []).some(p => p._id === value);
  return (
    <select aria-label="Page" className={className} onChange={e => onChange(e.target.value || null)} value={value || ''}>
      <option value="">{emptyLabel}</option>
      {!known && <option value={value || ''}>(a page that was removed)</option>}
      {groups.map(g => (
        <optgroup key={g.k} label={KIND_LABEL[g.k]}>
          {g.list.map(p => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/**
 * Full-screen picture viewer. Shows the small preview straight away, then the full picture
 * (fetched through this site in pieces, so it works where Google Drive is blocked).
 */
export function Lightbox({list, id, onId, onClose, onEdit}: {list: Bm[]; id: string; onId: (id: string) => void; onClose: () => void; onEdit?: (b: Bm) => void}) {
  const idx = list.findIndex(b => b._id === id);
  const b = idx >= 0 ? list[idx] : undefined;
  const file = b ? filesOf(b)[0] : undefined;
  const [full, setFull] = useState<{id: string; url: string} | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) return undefined;
    let alive = true;
    let url = '';
    fetchDriveFile(file.id)
      .then(({blob}) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setFull({id: file.id, url});
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && list[idx + 1]) onId(list[idx + 1]._id);
      else if (e.key === 'ArrowLeft' && list[idx - 1]) onId(list[idx - 1]._id);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [idx, list, onClose, onId]);

  if (!b) return null;
  const src = full && full.id === file?.id ? full.url : coverOf(b);
  const btn = 'flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-white/85 hover:bg-white/10 hover:text-white';
  return createPortal(
    <div className="fixed inset-0 z-[140] flex flex-col bg-zinc-950/90 backdrop-blur-sm" onClick={onClose} role="dialog" aria-label={b.title} aria-modal="true">
      <header className="flex items-center gap-2 px-4 py-3" onClick={e => e.stopPropagation()}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-white">{b.title}</p>
          <p className="text-[11.5px] text-white/50">
            {idx + 1} of {list.length}
            {b.width && b.height ? ` · ${b.width}×${b.height}` : ''}
            {file?.size ? ` · ${sizeOf(file.size)}` : ''}
          </p>
        </div>
        {onEdit && (
          <button className={btn} onClick={() => onEdit(b)} type="button">
            <Pencil className="h-4 w-4" /> Edit
          </button>
        )}
        {file && (
          <>
            <button
              className={btn}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                downloadFromDrive(file).finally(() => setBusy(false));
              }}
              type="button">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download
            </button>
            <a className={btn} href={driveViewPath(file.id)} rel="noopener noreferrer" target="_blank">
              <ExternalLink className="h-4 w-4" /> Open
            </a>
          </>
        )}
        <button aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white" onClick={onClose} type="button">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-16">
        {src ? <img alt={b.title} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onClick={e => e.stopPropagation()} src={src} /> : <Loader2 className="h-6 w-6 animate-spin text-white/60" />}
        {list[idx - 1] && (
          <button
            aria-label="Previous"
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            onClick={e => (e.stopPropagation(), onId(list[idx - 1]._id))}
            type="button">
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}
        {list[idx + 1] && (
          <button
            aria-label="Next"
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            onClick={e => (e.stopPropagation(), onId(list[idx + 1]._id))}
            type="button">
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
