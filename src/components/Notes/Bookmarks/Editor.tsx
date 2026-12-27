'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {ExternalLink, Loader2, Paperclip, RefreshCw, Star, Trash2, Upload, X} from 'lucide-react';
import React, {forwardRef, useEffect, useId, useImperativeHandle, useRef, useState} from 'react';

import {addedAt, type Bm, bmApi, type BmDraft, type BmFile, domainOf, filesOf, hasLink, hrefOf, looksLikeUrl, sizeOf, titleFromUrl, UNSORTED} from '@/lib/bookmarksClient';
import {downloadFromDrive} from '@/lib/driveTransfer';

import type {VendorOption} from '../../Tasks/TaskExtras';
import {askFirst, notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './Bookmarks.module.css';
import {Cover, FileChip, PagePicker, TagEditor} from './parts';
import {type Bookmarks, plural, words} from './useBookmarks';

export interface Draft {
  category: string;
  cover: string;
  description: string;
  favorite: boolean;
  notes: string;
  sectionId: string | null;
  siteName: string;
  tags: string[];
  title: string;
  url: string;
}
export const draftOf = (b: Partial<Bm>): Draft => ({
  category: b.category || UNSORTED,
  cover: b.cover || '',
  description: b.description || '',
  favorite: !!b.favorite,
  notes: b.notes || '',
  sectionId: b.sectionId || null,
  siteName: b.siteName || '',
  tags: b.tags || [],
  title: b.title || '',
  url: b.url && hasLink(b as Bm) ? b.url : '',
});
export interface EditorHandle {
  addFiles: (files: File[]) => void;
  /** Asks first when something would be lost */
  leave: () => Promise<boolean>;
}

interface Props {
  actions: Bookmarks;
  collections: string[];
  /** Left out: a new one */
  item?: Bm;
  onClose: () => void;
  onDelete: (b: Bm) => void;
  onShow: (b: Bm) => void;
  pages: VendorOption[] | null;
  start: Draft;
  tags: string[];
}

/** The pane for a new bookmark, or to change one. */
const Editor = forwardRef<EditorHandle, Props>(function Editor({actions, collections, item, onClose, onDelete, onShow, pages, start, tags}, ref) {
  const [draft, setDraft] = useState(start);
  const [files, setFiles] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const listId = useId();
  const isPicture = item?.kind === 'image';
  const url = draft.url.trim();
  const upload = actions.uploads[item?._id || 'draft'];
  const change = (with_: Partial<Draft>) => setDraft(d => ({...d, ...with_}));

  const addFiles = (more: File[]) => {
    if (item) void actions.attach(item, more);
    else setFiles(all => [...all, ...more]);
  };
  const isChanged = files.length > 0 || JSON.stringify(draft) !== JSON.stringify(start);
  const leave = async () => {
    if (isSaving) return false;
    const isSure = !isChanged || (await askFirst({body: item ? 'What you changed here isn’t saved.' : 'It isn’t saved yet.', confirmLabel: item ? 'Discard the changes' : 'Discard it', danger: true, title: item ? 'Leave without saving?' : 'Leave the new bookmark?'}));
    if (isSure) onClose();
    return isSure;
  };
  useImperativeHandle(ref, () => ({addFiles, leave}));

  /** The title, summary and picture the page itself gives. What you typed stays. */
  const read = async (isAsked: boolean) => {
    if (!url || isReading) return;
    setIsReading(true);
    const page = await bmApi.preview(hrefOf(url));
    setIsReading(false);
    if (isAsked && !page.title && !page.image) notify('That page has no title or picture to read.', {tone: 'error'});
    setDraft(d => ({
      ...d,
      cover: page.image || d.cover,
      description: d.description.trim() ? d.description : page.description || '',
      siteName: page.siteName || d.siteName,
      title: d.title.trim() ? d.title : page.title || titleFromUrl(url),
    }));
  };

  const submit = async () => {
    if (isSaving) return;
    const link = url && looksLikeUrl(url) && !/^[a-z]+:/i.test(url) ? `https://${url}` : url;
    const title = draft.title.trim() || (link ? titleFromUrl(link) : files[0]?.name.replace(/\.[^.]+$/, '') || '');
    if (!title) return notify('Give it a name or a link.', {tone: 'error'});
    if (!isPicture && !link && !files.length && !(item && filesOf(item).length)) return notify('Add a link or a file.', {tone: 'error'});
    const all = {...draft, category: draft.category.trim() || UNSORTED, title};
    setIsSaving(true);
    try {
      if (item) {
        // A picture or a file has no link of its own to change
        const isDone = await actions.save(item, {...all, url: isPicture || (item.kind === 'file' && !link) ? item.url : link});
        if (!isDone) return;
      } else {
        const extra: BmDraft = {};
        if (link && !draft.cover) {
          const page = await bmApi.preview(link);
          Object.assign(extra, {cover: page.image || '', description: draft.description || page.description || '', siteName: page.siteName || draft.siteName});
        }
        const attachments = files.length ? await actions.upload('draft', files) : [];
        await actions.create({...all, ...extra, attachments, url: link});
        notify('Saved');
      }
      onClose();
    } catch (cause) {
      notify(words(cause), {tone: 'error'});
    } finally {
      setIsSaving(false);
    }
  };
  const download = async (file: BmFile) => {
    setBusy(file.id);
    try {
      await downloadFromDrive({id: file.id, mimeType: file.mimeType, name: file.name});
      if (item) actions.markOpened(item);
    } catch (cause) {
      notify(words(cause), {tone: 'error'});
    } finally {
      setBusy(null);
    }
  };
  const takeOff = async (file: BmFile) => {
    if (!item) return;
    if (item.kind === 'file' && item.driveFileId === file.id) return notify('This bookmark is that file. Delete the bookmark instead.', {tone: 'error'});
    const isSure = await askFirst({body: 'The file itself stays in your Google Drive.', confirmLabel: 'Remove', title: `Remove “${file.name}” from this bookmark?`});
    if (isSure) void actions.save(item, {attachments: (item.attachments || []).filter(a => a.id !== file.id)});
  };

  // Shown under a link: what its page looks like
  const shown = {...(item || ({_id: 'draft'} as Bm)), category: draft.category, cover: draft.cover, kind: undefined, title: draft.title, url: draft.url};
  const heading = item ? (isPicture ? 'Edit picture' : 'Edit bookmark') : 'New bookmark';
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus({preventScroll: true}), []);
  return (
    <form
      aria-label={heading}
      className={lib.pane}
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        void submit();
      }}
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}>
      <header>
        <h3>{heading}</h3>
        <button aria-label="Favourite" aria-pressed={draft.favorite} className={ui.iconBtn} data-tip={draft.favorite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => change({favorite: !draft.favorite})} type="button">
          <Star className={draft.favorite ? styles.star : undefined} />
        </button>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" onClick={() => void leave()} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        {isPicture ? (
          <button aria-label="Show the picture" className={styles.preview} onClick={() => onShow(item)} type="button">
            <Cover b={item} natural />
          </button>
        ) : (
          <label>
            <span>Link</span>
            <div className={styles.withButton}>
              <input
                className={ui.field}
                onBlur={() => {
                  if (!item && !draft.cover) void read(false);
                }}
                onChange={e => change({url: e.target.value})}
                placeholder="https://… (leave empty for a file)"
                ref={item ? undefined : first}
                type="text"
                value={draft.url}
              />
              {url && (
                <a aria-label="Open the link" className={ui.iconBtn} data-tip="Open it" href={hrefOf(url)} rel="noopener noreferrer" target="_blank">
                  <ExternalLink />
                </a>
              )}
            </div>
          </label>
        )}
        {!isPicture && url && (
          <div className={styles.site}>
            {draft.cover && <Cover b={shown} className={styles.small} />}
            <span>{draft.siteName || domainOf(url)}</span>
            {draft.cover && (
              <button className={ui.btn} onClick={() => change({cover: ''})} type="button">
                Remove picture
              </button>
            )}
            <button className={ui.btn} disabled={isReading} onClick={() => void read(true)} type="button">
              {isReading ? <Loader2 className={styles.spin} /> : <RefreshCw />}
              {isReading ? 'Reading…' : 'Read the page'}
            </button>
          </div>
        )}
        <label>
          <span>Name</span>
          <input className={ui.field} onChange={e => change({title: e.target.value})} placeholder={url ? titleFromUrl(url) : 'What is it?'} ref={item ? first : undefined} type="text" value={draft.title} />
        </label>
        <div className={lib.two}>
          <label>
            <span>Collection</span>
            <input className={ui.field} list={listId} onChange={e => change({category: e.target.value})} placeholder={UNSORTED} type="text" value={draft.category} />
            <datalist id={listId}>
              {[UNSORTED, ...collections].map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            <span>Page</span>
            <PagePicker className={ui.field} onChange={sectionId => change({sectionId})} pages={pages} value={draft.sectionId} />
          </label>
        </div>
        <label>
          <span>Description</span>
          <textarea className={ui.field} onChange={e => change({description: e.target.value})} placeholder="A line or two about it" rows={2} value={draft.description} />
        </label>
        <div className={lib.labelled}>
          <span>Tags</span>
          <TagEditor onChange={next => change({tags: next})} suggestions={tags} tags={draft.tags} />
        </div>
        <label>
          <span>Notes</span>
          <textarea className={ui.field} onChange={e => change({notes: e.target.value})} placeholder="Who owns it, how to find things in it. The search looks here too." rows={3} value={draft.notes} />
        </label>
        <div className={lib.labelled}>
          <span>
            {isPicture ? 'The picture' : 'Files'}
            <small>Kept in Google Drive</small>
          </span>
          <div className={styles.fileList}>
            {item && filesOf(item).map(file => <FileChip busy={busy === file.id} f={file} key={file.id} onDownload={() => void download(file)} onRemove={isPicture ? undefined : () => void takeOff(file)} />)}
            {files.map((file, i) => (
              <div className={styles.waiting} key={`${file.name}${i}`}>
                <Paperclip />
                <span>{file.name}</span>
                <small>{sizeOf(file.size)}</small>
                <button aria-label={`Leave out ${file.name}`} className={`${ui.iconBtn} ${ui.small}`} onClick={() => setFiles(files.filter((_, at) => at !== i))} type="button">
                  <X />
                </button>
              </div>
            ))}
            {upload && (
              <div className={styles.waiting} role="status">
                <Loader2 className={styles.spin} />
                <span>{upload.name}</span>
                <small>{Math.round(upload.progress * 100)}%</small>
              </div>
            )}
            {!isPicture && (
              <button className={`${ui.btn} ${ui.outline}`} onClick={() => picker.current?.click()} type="button">
                <Upload /> Add files
              </button>
            )}
          </div>
          <input
            hidden
            multiple
            onChange={e => {
              const picked = Array.from(e.target.files || []);
              e.target.value = '';
              if (picked.length) addFiles(picked);
            }}
            ref={picker}
            type="file"
          />
        </div>
        {item && (
          <p className={styles.history}>
            Added {timeAgo(addedAt(item))}
            {!!item.openCount && `, opened ${plural(item.openCount, 'time')}`}
            {!!item.lastOpenedAt && `, last ${timeAgo(item.lastOpenedAt)}`}
          </p>
        )}
      </div>
      <footer>
        {item && (
          <button aria-label="Delete" className={ui.iconBtn} data-tip="Delete" onClick={() => onDelete(item)} type="button">
            <Trash2 />
          </button>
        )}
        <span />
        <button className={ui.btn} onClick={() => void leave()} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={isSaving} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </footer>
    </form>
  );
});

export default Editor;
