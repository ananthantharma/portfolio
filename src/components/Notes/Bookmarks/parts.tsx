'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- small pieces; pictures come from the site, the page's own preview or this computer */

// Pieces shared by the Bookmarks window and the Saved tab on project, vendor and person pages.
import {ArrowDownToLine, Globe, Loader2, Pencil, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {type Bm, type BmFile, coverOf, domainOf, dotOf, faviconOf, filesOf, fileTone, hasLink, sizeOf} from '@/lib/bookmarksClient';
import {driveViewPath} from '@/lib/driveFiles';
import {downloadFromDrive, fetchDriveFile} from '@/lib/driveTransfer';

import type {VendorOption} from '../../Tasks/TaskExtras';
import {notify} from '../shell/feedback';
import PictureViewer from '../shell/PictureViewer';
import ui from '../shell/ui.module.css';
import styles from './parts.module.css';

/** The site's small icon, a tiny picture, or what kind of file it is. */
export function SiteIcon({b, size = 20}: {b: Bm; size?: number}) {
  const [broken, setBroken] = useState('');
  const box = {height: size, width: size};
  const picture = b.kind === 'image' && (b.pending ? b.cover : coverOf(b));
  if (picture) return <img alt="" className={styles.tiny} decoding="async" loading="lazy" src={picture} style={box} />;
  const file = filesOf(b)[0];
  if (!hasLink(b) && file) return <FileBadge file={file} />;
  const src = faviconOf(b);
  if (!src || broken === src) return <Globe className={styles.globe} style={box} />;
  return <img alt="" className={styles.tiny} decoding="async" loading="lazy" onError={() => setBroken(src)} src={src} style={box} />;
}

export function FileBadge({file, isLarge = false}: {file: Pick<BmFile, 'mimeType' | 'name'>; isLarge?: boolean}) {
  const {bg, fg, label} = fileTone(file);
  return (
    <span className={styles.badge} data-large={isLarge} style={{background: isLarge ? undefined : bg, color: fg}}>
      {label}
    </span>
  );
}

/** The picture of a bookmark: its own, the one its page shows, or a quiet stand-in. `natural` keeps the picture's own shape. */
export function Cover({b, className = '', natural = false, progress}: {b: Bm; className?: string; natural?: boolean; progress?: number}) {
  const src = b.pending ? b.cover || '' : coverOf(b);
  const [broken, setBroken] = useState('');
  const file = filesOf(b)[0];
  const hasPicture = !!src && broken !== src;
  return (
    <div className={`${styles.cover} ${className}`} data-natural={natural}>
      {hasPicture ? (
        <img alt="" decoding="async" draggable={false} loading="lazy" onError={() => setBroken(src)} src={src} style={natural && b.width && b.height ? {aspectRatio: `${b.width} / ${b.height}`} : undefined} />
      ) : (
        <div className={styles.blank} style={{background: !hasLink(b) && file ? fileTone(file).bg : `${dotOf(b.url ? domainOf(b.url) : b.title)}17`}}>
          {!hasLink(b) && file ? <FileBadge file={file} isLarge /> : <SiteIcon b={b} size={26} />}
        </div>
      )}
      {b.pending && (
        <div className={styles.busy} role="status">
          <Loader2 />
          {progress !== undefined ? `${Math.round(progress * 100)}%` : 'Saving…'}
        </div>
      )}
    </div>
  );
}

export function FileChip({busy, f, onDownload, onRemove}: {busy?: boolean; f: BmFile; onDownload: () => void; onRemove?: () => void}) {
  return (
    <div className={styles.file}>
      <FileBadge file={f} />
      <a href={driveViewPath(f.id)} rel="noopener noreferrer" target="_blank" title={`Open ${f.name}`}>
        {f.name}
      </a>
      {!!f.size && <small>{sizeOf(f.size)}</small>}
      <button aria-label={`Download ${f.name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Download" disabled={busy} onClick={onDownload} type="button">
        {busy ? <Loader2 className={styles.spin} /> : <ArrowDownToLine />}
      </button>
      {onRemove && (
        <button aria-label={`Remove ${f.name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Remove from this bookmark" onClick={onRemove} type="button">
          <X />
        </button>
      )}
    </div>
  );
}

export function TagEditor({onChange, suggestions, tags}: {onChange: (tags: string[]) => void; suggestions: string[]; tags: string[]}) {
  const [text, setText] = useState('');
  const add = (raw: string) => {
    const tag = raw.trim().replace(/^#/, '').replace(/,+$/, '');
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setText('');
  };
  const typed = text.trim().toLowerCase();
  const offers = suggestions.filter(s => !tags.includes(s) && (!typed || s.toLowerCase().includes(typed))).slice(0, 6);
  return (
    <div>
      <div className={styles.tags}>
        {tags.map(tag => (
          <span key={tag}>
            #{tag}
            <button aria-label={`Remove the tag ${tag}`} onClick={() => onChange(tags.filter(t => t !== tag))} type="button">
              <X />
            </button>
          </span>
        ))}
        <input
          aria-label="Tags"
          onBlur={() => typed && add(text)}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === ',') {
              e.preventDefault();
              add(text);
            } else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
          }}
          placeholder={tags.length ? '' : 'Add tags'}
          type="text"
          value={text}
        />
      </div>
      {offers.length > 0 && (
        <div className={styles.offers}>
          {offers.map(tag => (
            <button key={tag} onClick={() => add(tag)} type="button">
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const KINDS: [VendorOption['kind'], string][] = [
  ['project', 'Projects'],
  ['vendor', 'Vendors'],
  ['person', 'People'],
];
/** The project, vendor and person pages, by kind and name. */
export const pagesByKind = (pages: VendorOption[] | null) =>
  KINDS.map(([kind, label]) => ({kind, label, pages: (pages || []).filter(p => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name))})).filter(group => group.pages.length);

/** Choose the page something is saved to. */
export function PagePicker({className = '', emptyLabel = 'No page', onChange, pages, value}: {className?: string; emptyLabel?: string; onChange: (id: string | null) => void; pages: VendorOption[] | null; value: string | null | undefined}) {
  const isKnown = !value || (pages || []).some(p => p._id === value);
  return (
    <select aria-label="Page" className={className} onChange={e => onChange(e.target.value || null)} value={value || ''}>
      <option value="">{emptyLabel}</option>
      {!isKnown && <option value={value || ''}>(a page that was removed)</option>}
      {pagesByKind(pages).map(group => (
        <optgroup key={group.kind} label={group.label}>
          {group.pages.map(p => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** The saved pictures over the whole screen: the small one at once, then the real one from Google Drive (through this site, so it works where Drive is blocked). */
export function Lightbox({id, list, onClose, onEdit, onId}: {id: string; list: Bm[]; onClose: () => void; onEdit?: (b: Bm) => void; onId: (id: string) => void}) {
  const at = list.findIndex(b => b._id === id);
  const b = list[at];
  const file = b && filesOf(b)[0];
  const fileId = file?.id;
  const [full, setFull] = useState<{id: string; url: string} | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!fileId) return undefined;
    let isGone = false;
    let url = '';
    fetchDriveFile(fileId)
      .then(({blob}) => {
        if (isGone) return;
        url = URL.createObjectURL(blob);
        setFull({id: fileId, url});
      })
      .catch(() => undefined);
    return () => {
      isGone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileId]);

  if (!b) return null;
  const download = () => {
    if (!file) return;
    setIsBusy(true);
    downloadFromDrive(file)
      .catch(cause => notify(cause instanceof Error ? cause.message : 'The picture couldn’t be downloaded.', {tone: 'error'}))
      .finally(() => setIsBusy(false));
  };
  return (
    <PictureViewer
      actions={
        <>
          {onEdit && (
            <button aria-label="Edit" onClick={() => onEdit(b)} title="Edit" type="button">
              <Pencil />
            </button>
          )}
          {file && (
            <button aria-label="Download" disabled={isBusy} onClick={download} title="Download" type="button">
              {isBusy ? <Loader2 className={styles.spin} /> : <ArrowDownToLine />}
            </button>
          )}
        </>
      }
      at={at}
      onAt={next => onId(list[next]._id)}
      onClose={onClose}
      pictures={list.map(each => {
        const own = filesOf(each)[0];
        return {
          href: own ? driveViewPath(own.id) : undefined,
          name: each.title,
          note: [each.width && each.height ? `${each.width} × ${each.height}` : '', sizeOf(own?.size)].filter(Boolean).join(', '),
          src: full && full.id === own?.id ? full.url : coverOf(each),
        };
      })}
    />
  );
}
