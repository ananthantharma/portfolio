'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Download, ExternalLink, FolderOpen, HardDrive, Link2, RefreshCw, Search, Trash2, Upload as UploadIcon, X} from 'lucide-react';
import {useSession} from 'next-auth/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {isTyping} from '@/lib/bookmarksClient';
import {downloadFromDrive} from '@/lib/driveTransfer';

import ConnectGoogle from '../shell/ConnectGoogle';
import {notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {type MenuEntry, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {CloseButton, type FrameControls, MaxButton, useIsOnTop, usePasteAnywhere} from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './Drive.module.css';
import FileRow, {type FileActions} from './FileRow';
import {downloadsOf, type DriveFile, isFolder, linkOf} from './kinds';
import {type Drive, useDrive, words} from './useDrive';

type SortBy = 'modified' | 'name' | 'size';
interface Sort {
  by: SortBy;
  isUp: boolean;
}
const SORT_KEY = 'DRIVE_SORT_V1';
const SORTS: {id: SortBy; label: string}[] = [
  {id: 'name', label: 'Name'},
  {id: 'modified', label: 'Modified'},
  {id: 'size', label: 'Size'},
];
const readSort = (): Sort => {
  try {
    const kept = JSON.parse(localStorage.getItem(SORT_KEY) || '') as Sort;
    if (SORTS.some(s => s.id === kept.by)) return {by: kept.by, isUp: !!kept.isUp};
  } catch {
    // nothing kept, or storage unavailable
  }
  return {by: 'name', isUp: true};
};
const VALUE: Record<SortBy, (file: DriveFile) => number | string> = {
  modified: f => new Date(f.modifiedTime || 0).getTime(),
  name: f => f.name.toLowerCase(),
  size: f => Number(f.size) || 0,
};
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Your Google Drive: browse, open, upload and download, all through this site. */
export default function DriveWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {data: session} = useSession();
  const isConnected = !!session?.googleConnected;
  const drive = useDrive(isOpen, isConnected);
  if (!isOpen) return null;
  return (
    <Window height="min(780px, 90dvh)" label="Google Drive" maxKey="DRIVE_WINDOW_MAX" onClose={onClose} width="980px">
      {frame => <Board drive={drive} frame={frame} isConnected={isConnected} />}
    </Window>
  );
}

function Board({drive, frame, isConnected}: {drive: Drive; frame: FrameControls; isConnected: boolean}) {
  const {files, path} = drive;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(readSort);
  const [isOver, setIsOver] = useState(false);
  const [downloading, setDownloading] = useState<string[]>([]);
  const {menu, open: openMenu} = useMenu();
  const isOnTop = useIsOnTop();
  const isNarrow = useMedia('(max-width: 760px)');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const folder = path[path.length - 1];

  const shown = useMemo(() => {
    const asked = query.trim().toLowerCase();
    const value = VALUE[sort.by];
    return (files || [])
      .filter(f => !asked || f.name.toLowerCase().includes(asked))
      .sort((a, b) => {
        // Folders always come first
        const kinds = Number(isFolder(b)) - Number(isFolder(a));
        if (kinds) return kinds;
        const [one, two] = [value(a), value(b)];
        const by = typeof one === 'string' ? one.localeCompare(two as string, undefined, {numeric: true}) : one - (two as number);
        return (sort.isUp ? by : -by) || a.name.localeCompare(b.name);
      });
  }, [files, query, sort]);
  const folders = shown.filter(isFolder).length;

  // ─── What can be done ──────────────────────────────────────────────────────
  const go = (places: typeof path) => {
    setQuery('');
    void drive.open(places);
  };
  const sortBy = (by: SortBy) => {
    const next = sort.by === by ? {by, isUp: !sort.isUp} : {by, isUp: by === 'name'};
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  };
  const take = (files: File[]) => {
    if (!isConnected || !files.length) return;
    drive.upload(files);
  };
  const download = async (file: DriveFile, format?: string) => {
    setDownloading(all => [...all, file.id]);
    try {
      await downloadFromDrive({id: file.id, mimeType: file.mimeType, name: file.name}, {format});
    } catch (cause) {
      notify(`“${file.name}” wasn’t downloaded. ${words(cause)}`, {tone: 'error'});
    } finally {
      setDownloading(all => all.filter(id => id !== file.id));
    }
  };
  const entries = (file: DriveFile): MenuEntry[] => {
    const link = linkOf(file);
    return [
      isFolder(file) ? {Icon: FolderOpen, label: 'Open', onSelect: () => go([...path, file])} : !!link && {Icon: ExternalLink, label: 'Open in a new tab', onSelect: () => window.open(link, '_blank', 'noopener')},
      ...downloadsOf(file).map(({format, label}) => ({Icon: Download, label, onSelect: () => void download(file, format)})),
      {kind: 'separator'},
      !!file.webViewLink && {Icon: HardDrive, label: 'Show in Google Drive', onSelect: () => window.open(file.webViewLink, '_blank', 'noopener')},
      !!file.webViewLink && {
        Icon: Link2,
        label: 'Copy link',
        onSelect: () =>
          void navigator.clipboard.writeText(file.webViewLink || '').then(
            () => notify('Link copied'),
            () => notify('Could not copy the link', {tone: 'error'}),
          ),
      },
      {kind: 'separator'},
      {danger: true, Icon: Trash2, label: 'Delete', onSelect: () => void drive.remove(file)},
    ];
  };
  const on = useStable<FileActions>({
    download: (file, format) => void download(file, format),
    menu: (e, file) => openMenu(e, entries(file), file.name, 'end'),
    open: file => go([...path, {id: file.id, name: file.name}]),
  });
  /** Moves the keyboard to the next line. */
  const step = (by: number) => {
    const lines = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-name]') || []);
    const at = lines.findIndex(line => line === document.activeElement);
    lines[at < 0 ? 0 : Math.min(lines.length - 1, Math.max(0, at + by))]?.focus();
  };

  // ─── Keys, pastes and drops ────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !isOnTop() || (e.target instanceof Element && e.target.closest('dialog'))) return;
    const isIn = isTyping(e.target);
    if (e.key === 'Escape' && query) setQuery('');
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!isIn || e.target === search.current)) step(e.key === 'ArrowDown' ? 1 : -1);
    else if (isIn || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === '/') search.current?.focus();
    else if (e.key === 'Backspace' && path.length > 1) go(path.slice(0, -1));
    else if (e.key === 'u' && isConnected) input.current?.click();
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
  // The line that had the keyboard is gone once another folder shows: it goes to the list
  useEffect(() => {
    if (document.activeElement === document.body) list.current?.focus({preventScroll: true});
  }, [files]);
  usePasteAnywhere(e => {
    const pasted = Array.from(e.clipboardData?.files || []);
    if (!pasted.length) return;
    e.preventDefault();
    // A picture straight from the clipboard has no name of its own
    const now = new Date();
    const stamp = `${now.toLocaleDateString('en-CA')} ${now.toTimeString().slice(0, 8).replace(/:/g, '.')}`;
    take(pasted.map(f => (/^image\.\w+$/.test(f.name) ? new File([f], `Pasted ${stamp}.${f.name.split('.').pop()}`, {type: f.type}) : f)));
  });
  const hasFiles = (e: React.DragEvent) => isConnected && e.dataTransfer.types.includes('Files');
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setIsOver(false);
    const isDirectory = Array.from(e.dataTransfer.items).map(item => item.webkitGetAsEntry?.()?.isDirectory);
    const dropped = Array.from(e.dataTransfer.files);
    if (isDirectory.some(Boolean)) notify('Folders can’t be uploaded here. Open the folder and drop its files.', {tone: 'error'});
    take(dropped.filter((_, i) => !isDirectory[i]));
  };

  const SortIcon = sort.isUp ? ArrowUp : ArrowDown;
  const folderUrl = folder.id === 'root' ? 'https://drive.google.com/drive/my-drive' : `https://drive.google.com/drive/folders/${folder.id}`;
  const chooser = (
    <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="U" onClick={() => input.current?.click()} type="button">
      <UploadIcon /> Upload
    </button>
  );

  return (
    <div
      className={styles.window}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDragOver={e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setIsOver(true);
      }}
      onDrop={onDrop}>
      <header className={`${lib.head} ${styles.top}`}>
        <h2>
          <HardDrive /> Google Drive
        </h2>
        <label className={ui.search}>
          <Search />
          <input aria-label="Filter this folder" disabled={!isConnected} onChange={e => setQuery(e.target.value)} placeholder={path.length > 1 ? `Filter ${folder.name}` : 'Filter this folder'} ref={search} type="search" value={query} />
          {query ? (
            <button aria-label="Clear the filter" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          ) : (
            !isNarrow && <kbd className={ui.kbd}>/</kbd>
          )}
        </label>
        <div className={lib.ends}>
          {isConnected && chooser}
          <input
            hidden
            multiple
            onChange={e => {
              take(Array.from(e.target.files || []));
              e.target.value = '';
            }}
            ref={input}
            type="file"
          />
          {!isNarrow && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
          <CloseButton onClose={frame.close} />
        </div>
      </header>

      {isConnected ? (
        <main className={lib.main}>
          <div className={`${lib.bar} ${styles.bar}`}>
            <button aria-label="Up one folder" className={ui.iconBtn} data-tip="Up one folder" disabled={path.length < 2} onClick={() => go(path.slice(0, -1))} type="button">
              <ArrowLeft />
            </button>
            <nav aria-label="Folder path" className={styles.path}>
              {path.map((place, i) => (
                <React.Fragment key={place.id}>
                  {i > 0 && <ChevronRight />}
                  <button aria-current={i === path.length - 1 ? 'page' : undefined} disabled={i === path.length - 1} onClick={() => go(path.slice(0, i + 1))} type="button">
                    {place.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
            {files && !isNarrow && (
              <small className={styles.count}>
                {[folders > 0 && count(folders, 'folder'), count(shown.length - folders, 'file')].filter(Boolean).join(', ')}
                {drive.hasMore && ', and more'}
              </small>
            )}
            <span className={lib.gap} />
            <button aria-label="Refresh" className={ui.iconBtn} data-tip="Refresh" onClick={() => void drive.refresh()} type="button">
              <RefreshCw className={drive.isBusy ? styles.spin : ''} />
            </button>
            <a aria-label="Open this folder in Google Drive" className={isNarrow ? ui.iconBtn : ui.btn} href={folderUrl} rel="noopener noreferrer" target="_blank">
              <ExternalLink /> {!isNarrow && 'Open in Drive'}
            </a>
          </div>
          {drive.note && <p className={styles.note}>{drive.note}</p>}

          <div className={`${lib.scroll} ${styles.scroll}`} ref={list} tabIndex={-1}>
            {drive.error && (
              <div className={files ? styles.failed : lib.empty} role="alert">
                <b>{files ? 'Not up to date' : 'This folder couldn’t be loaded'}</b>
                <p>{drive.error}</p>
                {/sign in/.test(drive.error) ? <ConnectGoogle /> : (
                  <button className={`${ui.btn} ${files ? ui.outline : ui.primary}`} onClick={() => void drive.refresh()} type="button">
                    Try again
                  </button>
                )}
              </div>
            )}
            {!files && !drive.error && (
              <div aria-label="Loading" className={styles.loading} role="status">
                {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                  <i key={i} />
                ))}
              </div>
            )}
            {shown.length > 0 && (
              <>
                <div className={styles.head}>
                  <span />
                  {SORTS.map(({id, label}) => (
                    <button aria-label={sort.by === id ? `${label}, ${sort.isUp ? 'smallest or first on top' : 'largest or last on top'}` : `${label}, sort by it`} data-by={id} data-on={sort.by === id} key={id} onClick={() => sortBy(id)} type="button">
                      {label} {sort.by === id && <SortIcon />}
                    </button>
                  ))}
                  <span />
                </div>
                <ul aria-label={folder.name} className={styles.list}>
                  {shown.map(file => (
                    <FileRow file={file} isDownloading={downloading.includes(file.id)} key={file.id} on={on} query={query} />
                  ))}
                </ul>
              </>
            )}
            {files && !shown.length && !drive.error && (
              <div className={lib.empty}>
                <b>{query ? `Nothing here matches “${query.trim()}”` : 'This folder is empty'}</b>
                <p>{query ? 'The filter looks at the names in this folder only.' : 'Drop files anywhere in this window, or paste a screenshot.'}</p>
                {!query && chooser}
              </div>
            )}
            {drive.hasMore && (
              <button className={`${ui.btn} ${ui.outline} ${styles.more}`} disabled={drive.isAdding} onClick={() => void drive.more()} type="button">
                {drive.isAdding ? 'Loading…' : query ? 'Load more and look there too' : 'Load more'}
              </button>
            )}
          </div>
          {drive.uploads.length > 0 && <Uploads drive={drive} />}
        </main>
      ) : (
        <div className={lib.empty}>
          <b>Connect your Google account</b>
          <p>Your Drive files then show here, and you can upload to them. You go to Google to agree and come right back.</p>
          <ConnectGoogle />
        </div>
      )}
      {isOver && <div className={lib.drop}>Drop to upload to {folder.name}</div>}
      {menu}
    </div>
  );
}

/** What is on its way, and what didn't make it. */
function Uploads({drive}: {drive: Drive}) {
  const failed = drive.uploads.filter(u => u.error);
  const going = drive.uploads.filter(u => !u.error);
  return (
    <div aria-label="Uploads" className={styles.uploads} role="region">
      {going[0] && (
        <div className={styles.upload}>
          <span>
            Uploading {going[0].file.name}
            {going.length > 1 && <small>{going.length - 1} more to go</small>}
          </span>
          <progress aria-label={`Uploading ${going[0].file.name}`} max={1} value={going[0].done} />
          <small>{Math.round(going[0].done * 100)}%</small>
        </div>
      )}
      {failed.map(job => (
        <div className={styles.upload} data-failed="true" key={job.id}>
          <span>
            {job.file.name}
            <small>{job.error}</small>
          </span>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => drive.retry(job)} type="button">
            Try again
          </button>
          <button aria-label={`Forget ${job.file.name}`} className={ui.iconBtn} data-tip="Forget it" onClick={() => drive.dismiss(job.id)} type="button">
            <X />
          </button>
        </div>
      ))}
    </div>
  );
}
