'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short row of files */
import {ChevronDown, Cloud, FileText, HardDrive, Image as ImageIcon, Loader2, Paperclip, X} from 'lucide-react';
import React, {forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState} from 'react';

import {openLink} from '@/lib/driveFiles';

import {askFirst, notify} from '../shell/feedback';
import {useMenu} from '../shell/Menu';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './note.module.css';

interface NoteFile {
  _id: string;
  contentType?: string;
  createdAt: string;
  fileId?: string;
  filename: string;
  size: number;
  storageType?: 'blob' | 'drive' | 'local';
  webViewLink?: string;
}
type Store = 'blob' | 'drive' | 'local';
export interface NoteFilesHandle {
  add: (files: File[]) => void;
  pick: () => void;
}

const MB = 1024 * 1024;
/** What the website's server takes in one go; Google Drive gets larger files in pieces */
const SITE_MAX = 4 * MB;
const PIECE = 2 * MB;
const STORES: Array<{Icon: typeof Cloud; hint: string; label: string; value: Store}> = [
  {value: 'local', label: 'This site', hint: 'up to 4 MB', Icon: HardDrive},
  {value: 'drive', label: 'Google Drive', hint: 'any size', Icon: Cloud},
  {value: 'blob', label: 'Blob storage', hint: 'up to 4 MB', Icon: HardDrive},
];
const STORE_KEY = 'NOTE_FILES_STORE';
const readStore = (): Store => {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    return saved === 'drive' || saved === 'blob' ? saved : 'local';
  } catch {
    return 'local';
  }
};

const sizeText = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const linkOf = (file: NoteFile) => (file.storageType === 'drive' ? openLink(file.webViewLink, file.fileId) : file.storageType === 'blob' ? file.webViewLink : `/api/attachments/${file._id}`);

async function post(url: string, body: BodyInit, isJson = false) {
  const res = await fetch(url, {body, headers: isJson ? {'Content-Type': 'application/json'} : undefined, method: 'POST'});
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(res.status === 413 ? 'The file is too large for this storage. Choose Google Drive.' : data?.error || `Upload failed (${res.status})`);
  return data;
}
const form = (fields: Record<string, Blob | string>) => {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => data.append(name, value));
  return data;
};

/** Sends one file to where they keep them and records it on the note. */
async function send(file: File, pageId: string, store: Store, onProgress: (part: number) => void): Promise<NoteFile> {
  const type = file.type || 'application/octet-stream';
  if (store === 'local') return (await post('/api/attachments', form({file, pageId}))).data;
  if (store === 'blob') {
    const {url} = await post(`/api/upload?filename=${encodeURIComponent(file.name)}`, file);
    return (await post('/api/attachments', form({contentType: type, filename: file.name, pageId, size: String(file.size), storageType: 'blob', webViewLink: url}))).data;
  }
  const {uploadUrl} = await post('/api/drive/files', JSON.stringify({action: 'initiate', folderName: 'Portfolio Page Attachments', name: file.name, size: file.size, type}), true);
  if (!uploadUrl) throw new Error('Google Drive didn’t accept the file.');
  for (let at = 0; at < file.size; at += PIECE) {
    const chunk = file.slice(at, at + PIECE);
    const answer = await post('/api/drive/files', form({action: 'upload_chunk', chunk, contentRange: `bytes ${at}-${at + chunk.size - 1}/${file.size}`, uploadUrl}));
    onProgress((at + chunk.size) / file.size);
    if (answer.status === 308) continue;
    const made = answer.file;
    if (!made) break;
    return (await post('/api/attachments', form({contentType: made.mimeType || type, fileId: made.id, filename: made.name, pageId, size: String(file.size), storageType: 'drive', webViewLink: made.webViewLink || ''}))).data;
  }
  throw new Error('Google Drive didn’t finish the upload.');
}

/** The files of a note, in the row under its text. */
const NoteFiles = React.memo(
  forwardRef<NoteFilesHandle, {pageId: string}>(function NoteFiles({pageId}, ref) {
    const [files, setFiles] = useState<NoteFile[]>([]);
    const [isLost, setIsLost] = useState(false);
    const [sending, setSending] = useState<Array<{id: number; name: string; part: number}>>([]);
    const [store, setStore] = useState(readStore);
    const input = useRef<HTMLInputElement>(null);
    const nextId = useRef(1);
    const {anchor, menu, open} = useMenu();
    const isOpen = !!anchor;

    const load = useCallback(async () => {
      setIsLost(false);
      const answer = await fetch(`/api/notes/pages/${pageId}/attachments`)
        .then(res => res.json())
        .catch(() => null);
      if (answer?.success) setFiles(now => [...now.filter(file => !answer.data.some((each: NoteFile) => each._id === file._id)), ...answer.data]);
      else setIsLost(true);
    }, [pageId]);
    useEffect(() => void load(), [load]);

    const add = useCallback(
      (chosen: File[]) => {
        chosen.forEach(file => {
          const id = nextId.current++;
          const place = file.size > SITE_MAX ? 'drive' : store;
          if (place !== store) notify(`${file.name} is over 4 MB, so it goes to Google Drive.`);
          setSending(prev => [...prev, {id, name: file.name, part: 0}]);
          send(file, pageId, place, part => setSending(prev => prev.map(item => (item.id === id ? {...item, part} : item))))
            .then(made => setFiles(prev => [made, ...prev]))
            .catch(e => notify(`${file.name}: ${e instanceof Error ? e.message : 'not attached.'}`, {tone: 'error'}))
            .finally(() => setSending(prev => prev.filter(item => item.id !== id)));
        });
      },
      [pageId, store],
    );
    const pick = useCallback(() => input.current?.click(), []);
    useImperativeHandle(ref, () => ({add, pick}), [add, pick]);

    const remove = async (file: NoteFile) => {
      if (!(await askFirst({body: 'It is taken off this note.', confirmLabel: 'Remove', danger: true, title: `Remove ${file.filename}?`}))) return;
      const res = await fetch(`/api/attachments/${file._id}`, {method: 'DELETE'}).catch(() => null);
      if (res?.ok) setFiles(prev => prev.filter(item => item._id !== file._id));
      else notify(`${file.filename} couldn’t be removed.`, {tone: 'error'});
    };
    const chooseStore = (event: React.MouseEvent) =>
      open(
        event,
        [
          {kind: 'heading', label: 'Keep new files in'},
          ...STORES.map(({hint, Icon, label, value}) => ({
            checked: store === value,
            hint,
            Icon,
            label,
            onSelect: () => {
              setStore(value);
              try {
                localStorage.setItem(STORE_KEY, value);
              } catch {
                // storage unavailable
              }
            },
          })),
        ],
        'Where files are kept',
      );

    return (
      <div aria-label="Files" className={styles.files} data-empty={!files.length && !sending.length} role="group">
        <span className={styles.attach}>
          <button aria-label="Attach files" className={ui.btn} data-tip="Attach files. You can also drop them on the note." onClick={pick} type="button">
            <Paperclip />
            {!files.length && !sending.length && 'Attach'}
          </button>
          <button aria-expanded={isOpen} aria-label={`Kept in ${STORES.find(item => item.value === store)?.label}. Change`} className={ui.iconBtn} data-tip={isOpen ? undefined : `New files go to: ${STORES.find(item => item.value === store)?.label}`} onClick={chooseStore} type="button">
            <ChevronDown />
          </button>
        </span>
        {isLost && (
          <span className={styles.lost} role="alert">
            The files couldn’t be loaded.
            <button className={ui.btn} onClick={() => void load()} type="button">
              Try again
            </button>
          </span>
        )}
        <span className={styles.fileList}>
          {sending.map(({id, name, part}) => (
            <span className={styles.file} key={`s${id}`}>
              <Loader2 className={styles.spin} />
              <b>{name}</b>
              {part > 0 && <small>{Math.round(part * 100)}%</small>}
            </span>
          ))}
          {files.map(file => (
            <span className={styles.file} key={file._id}>
              <a data-tip={`${file.filename} · ${sizeText(file.size)} · ${shortDate(file.createdAt)}`} href={linkOf(file)} rel="noopener noreferrer" target="_blank">
                {file.contentType?.startsWith('image/') ? <ImageIcon /> : file.storageType === 'drive' ? <Cloud /> : <FileText />}
                <b>{file.filename}</b>
              </a>
              <button aria-label={`Remove ${file.filename}`} onClick={() => void remove(file)} type="button">
                <X />
              </button>
            </span>
          ))}
        </span>
        <input
          aria-label="Choose files"
          hidden
          multiple
          onChange={e => {
            add(Array.from(e.target.files || []));
            e.target.value = '';
          }}
          ref={input}
          type="file"
        />
        {menu}
      </div>
    );
  }),
);
export default NoteFiles;
