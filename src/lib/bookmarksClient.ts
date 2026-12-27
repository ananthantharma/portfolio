'use client';

// Bookmarks in the browser: the shared types, the server calls, and "save what was pasted / dropped".
// Used by the Bookmarks window and by the Saved tab on project, vendor and person pages.

import {driveFilePath} from './driveFiles';
import {uploadToDrive} from './driveTransfer';
import {readPaste} from './pasted';

export const BOOKMARK_DRIVE_FOLDER = 'Portfolio Bookmarks';
/** Where quick saves go when no collection is picked */
export const UNSORTED = 'Unsorted';

export interface BmFile {
  id: string; // Google Drive file id
  name: string;
  mimeType?: string;
  size?: number;
  webViewLink?: string;
  addedAt?: number;
}

export interface Bm {
  _id: string;
  url: string;
  title: string;
  description: string;
  notes?: string;
  category: string;
  tags?: string[];
  added_timestamp?: string;
  icon?: string;
  favorite?: boolean;
  attachments?: BmFile[];
  openCount?: number;
  lastOpenedAt?: number;
  /** 'image': a pasted/dropped picture. 'file': older entries where the whole bookmark is one Drive document */
  kind?: 'file' | 'image';
  driveFileId?: string;
  fileName?: string;
  mimeType?: string;
  size?: number;
  /** Link preview picture and site name, read from the page */
  cover?: string;
  siteName?: string;
  /** The project / vendor / person page it's saved to */
  sectionId?: string | null;
  hasThumb?: boolean;
  width?: number;
  height?: number;
  /** Shown while it's still being saved */
  pending?: boolean;
}

export type BmDraft = Partial<
  Pick<Bm, 'title' | 'url' | 'category' | 'description' | 'notes' | 'tags' | 'favorite' | 'attachments' | 'cover' | 'siteName' | 'sectionId' | 'kind' | 'width' | 'height'>
> & {thumb?: string};

export type BmType = 'link' | 'image' | 'file';

/** The collection things saved on a page go to: Projects, Vendors or People. */
export const pageCollection = (kind?: string) => (kind === 'project' ? 'Projects' : kind === 'person' ? 'People' : 'Vendors');

// ── Server ─────────────────────────────────────────────────────────────────
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {...init, headers: init?.body ? {'Content-Type': 'application/json'} : undefined});
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body as T;
}

export const bmApi = {
  list: (sectionId?: string) => call<{bookmarks: Bm[]}>(`/api/bookmarks${sectionId ? `?sectionId=${sectionId}` : ''}`).then(r => r.bookmarks || []),
  create: (d: BmDraft) => call<{id: string; icon?: string; hasThumb?: boolean}>('/api/bookmarks', {method: 'POST', body: JSON.stringify(d)}),
  update: (id: string, patch: BmDraft & {opened?: boolean}) => call<{icon?: string}>(`/api/bookmarks/${id}`, {method: 'PUT', body: JSON.stringify(patch)}),
  remove: (id: string) => call(`/api/bookmarks/${id}`, {method: 'DELETE'}),
  bulkUpdate: (ids: string[], set: {category?: string; sectionId?: string | null; favorite?: boolean; addTags?: string[]}) =>
    call('/api/bookmarks', {method: 'PATCH', body: JSON.stringify({action: 'bulkUpdate', ids, set})}),
  /** `isLeaving`: the page is closing, the request goes on without it. */
  bulkDelete: (ids: string[], isLeaving = false) => call('/api/bookmarks', {method: 'PATCH', keepalive: isLeaving, body: JSON.stringify({action: 'bulkDelete', ids})}),
  renameCategory: (from: string, to: string) => call('/api/bookmarks', {method: 'PATCH', body: JSON.stringify({action: 'renameCategory', from, to})}),
  preview: (url: string) =>
    call<{url: string; title?: string; description?: string; image?: string; siteName?: string}>(`/api/bookmarks/preview?url=${encodeURIComponent(url)}`).catch(() => ({url}) as {url: string; title?: string; description?: string; image?: string; siteName?: string}),
};

// ── Links ──────────────────────────────────────────────────────────────────
export const hrefOf = (url: string) => (/^[a-z]+:/i.test(url) ? url : `https://${url}`);
export const hasLink = (b: Pick<Bm, 'url' | 'kind'>) => b.kind !== 'file' && b.kind !== 'image' && !!b.url && !/^https?:\/\/?$/i.test(b.url.trim());
export const domainOf = (url: string) => {
  try {
    return new URL(hrefOf(url)).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
/** Two links count as the same bookmark when site and path match. */
export const linkKey = (url: string) => {
  try {
    const u = new URL(hrefOf(url.trim()));
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
};
export const looksLikeUrl = (s: string) => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(s.trim()) && !/\s/.test(s.trim());
/** Every web address in a piece of text (one per line, or mixed in with words). */
export function urlsIn(text: string): string[] {
  const found = text.match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) || [];
  const bare = !found.length && looksLikeUrl(text) ? [text.trim()] : [];
  return [...new Set([...found, ...bare].map(u => u.replace(/[.,;:!?]+$/, '')))].slice(0, 30);
}
/** A readable title from a link ("https://acme.com/pricing-2027" → "Acme · Pricing 2027"). */
export function titleFromUrl(url: string) {
  try {
    const u = new URL(hrefOf(url));
    const site = u.hostname.replace(/^www\./, '').split('.')[0];
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    return last && last.length < 60 && !/^\d+$/.test(last) ? `${cap(site)} · ${cap(last)}` : cap(site);
  } catch {
    return url;
  }
}
export const faviconOf = (b: Pick<Bm, 'icon' | 'url' | 'kind'>) => b.icon || (hasLink(b) ? `https://www.google.com/s2/favicons?domain=${domainOf(b.url)}&sz=64` : '');

// ── Kinds, pictures, dates ───────────────────────────────────────────────────
/** Every file on an entry, including the single file of older document bookmarks. */
export const filesOf = (b: Bm): BmFile[] => {
  const list = b.attachments || [];
  if (b.kind === 'file' && b.driveFileId && !list.some(a => a.id === b.driveFileId)) return [{id: b.driveFileId, name: b.fileName || b.title, mimeType: b.mimeType, size: b.size}, ...list];
  return list;
};
export const typeOf = (b: Bm): BmType => (b.kind === 'image' ? 'image' : hasLink(b) ? 'link' : 'file');
/** The picture to show for an entry: a saved picture's preview, a link's preview image, or none. */
export function coverOf(b: Bm): string {
  if (b.kind === 'image') {
    if (b.hasThumb) return `/api/bookmarks/thumb/${b._id}`;
    const f = filesOf(b)[0];
    return f ? driveFilePath(f.id, true) : '';
  }
  return b.cover || '';
}
export const addedAt = (b: Bm) => {
  if (b.added_timestamp && /^\d+$/.test(b.added_timestamp)) return Number(b.added_timestamp) * 1000;
  return /^[0-9a-f]{24}$/i.test(b._id) ? parseInt(b._id.slice(0, 8), 16) * 1000 : Date.now();
};
export const ago = (ms?: number) => {
  if (!ms) return '';
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return d < 365 ? `${Math.floor(d / 30)}mo ago` : `${Math.floor(d / 365)}y ago`;
};
export const sizeOf = (bytes?: number) =>
  !bytes ? '' : bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
export function fileTone(f: Pick<BmFile, 'name' | 'mimeType'>): {label: string; bg: string; fg: string} {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const mime = f.mimeType || '';
  if (ext === 'pdf' || mime.includes('pdf')) return {label: 'PDF', bg: '#fee2e2', fg: '#b91c1c'};
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext) || mime.includes('word') || mime.includes('google-apps.document')) return {label: 'DOC', bg: '#dbeafe', fg: '#1d4ed8'};
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext) || mime.includes('sheet') || mime.includes('excel')) return {label: 'XLS', bg: '#dcfce7', fg: '#15803d'};
  if (['ppt', 'pptx', 'odp'].includes(ext) || mime.includes('presentation')) return {label: 'PPT', bg: '#ffedd5', fg: '#c2410c'};
  if (mime.startsWith('image/')) return {label: 'IMG', bg: '#f3e8ff', fg: '#7e22ce'};
  if (['zip', 'rar', '7z'].includes(ext) || mime.includes('zip')) return {label: 'ZIP', bg: '#f1f5f9', fg: '#475569'};
  if (['msg', 'eml'].includes(ext)) return {label: 'MAIL', bg: '#fce7f3', fg: '#be185d'};
  return {label: (ext || 'FILE').slice(0, 4).toUpperCase(), bg: '#f1f5f9', fg: '#475569'};
}
const DOTS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#84cc16'];
export const dotOf = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = s.charCodeAt(i) + ((h << 5) - h);
  return DOTS[Math.abs(h) % DOTS.length];
};

/** A small JPEG preview of a picture (longest side 640px), plus its real size. */
export async function makeThumb(file: Blob, max = 640): Promise<{thumb: string; width: number; height: number}> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That picture could not be read'));
      el.src = url;
    });
    const {naturalWidth: w, naturalHeight: h} = img;
    const scale = Math.min(1, max / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('That picture could not be read');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {thumb: canvas.toDataURL('image/jpeg', 0.8), width: w, height: h};
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── Saving what was pasted or dropped ───────────────────────────────────────
export interface Scope {
  category: string;
  sectionId?: string | null;
}

/** Pictures straight from the clipboard are all called "image.png"; give them a dated name. */
export function namePasted(file: File): File {
  if (!/^image\.(png|jpe?g|gif|webp)$/i.test(file.name) && file.name) return file;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  return new File([file], `Pasted image ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}.${ext}`, {type: file.type});
}

/** What's in a paste or a drop: web addresses, pictures and other files. */
export function readTransfer(data: DataTransfer | null): {urls: string[]; images: File[]; files: File[]} {
  if (!data) return {urls: [], images: [], files: []};
  const all = [...(data.files || [])];
  // Some clipboards carry the picture only as an item, not in .files
  if (!all.length) {
    [...(data.items || [])].forEach(i => {
      if (i.kind === 'file') {
        const f = i.getAsFile();
        if (f) all.push(f);
      }
    });
  }
  const images = all.filter(f => f.type.startsWith('image/')).map(namePasted);
  const files = all.filter(f => !f.type.startsWith('image/'));
  const text = data.getData('text/uri-list') || data.getData('text/plain') || '';
  const urls = all.length ? [] : urlsIn(text.split('\n').filter(l => !l.startsWith('#')).join('\n'));
  return {urls, images, files};
}

/** What's in a paste. Copied cells bring a picture of themselves along: only their words count. */
export function readPasted(data: DataTransfer | null): ReturnType<typeof readTransfer> {
  const {text} = readPaste(data);
  return text.trim() ? {files: [], images: [], urls: urlsIn(text)} : readTransfer(data);
}

/** What's on the clipboard, read on a button press (the browser may ask for permission). */
export async function readClipboard(): Promise<{urls: string[]; images: File[]; files: File[]}> {
  const out = {urls: [] as string[], images: [] as File[], files: [] as File[]};
  if (navigator.clipboard?.read) {
    const entries = await navigator.clipboard.read();
    for (const it of entries) {
      const imgType = it.types.find(t => t.startsWith('image/'));
      if (imgType) {
        const blob = await it.getType(imgType);
        out.images.push(namePasted(new File([blob], `image.${imgType.split('/')[1] || 'png'}`, {type: imgType})));
      } else if (it.types.includes('text/plain')) {
        out.urls.push(...urlsIn(await (await it.getType('text/plain')).text()));
      }
    }
  } else if (navigator.clipboard?.readText) {
    out.urls = urlsIn(await navigator.clipboard.readText());
  }
  out.urls = [...new Set(out.urls)];
  return out;
}

/** A local placeholder shown while something is being saved. */
export const pendingItem = (p: Partial<Bm>): Bm => ({
  _id: `pending-${Math.random().toString(36).slice(2)}`,
  url: '',
  title: '',
  description: '',
  category: UNSORTED,
  pending: true,
  added_timestamp: String(Math.floor(Date.now() / 1000)),
  ...p,
});

/** Save a link with its preview (title, summary, picture) read from the page. */
export async function saveLink(raw: string, scope: Scope): Promise<Bm> {
  const url = /^[a-z]+:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  const meta = await bmApi.preview(url);
  const draft: BmDraft = {
    url,
    title: (meta.title || '').trim() || titleFromUrl(url),
    description: (meta.description || '').trim(),
    cover: meta.image || '',
    siteName: meta.siteName || '',
    category: scope.category,
    sectionId: scope.sectionId || null,
    tags: [],
    notes: '',
  };
  const r = await bmApi.create(draft);
  return {...(draft as Bm), _id: String(r.id), icon: r.icon, added_timestamp: String(Math.floor(Date.now() / 1000))};
}

/** Save a picture: the file goes to Google Drive, a small preview is kept with the bookmark. */
export async function saveImage(file: File, scope: Scope, onProgress?: (f: number) => void): Promise<Bm> {
  const [{thumb, width, height}, meta] = await Promise.all([makeThumb(file).catch(() => ({thumb: '', width: 0, height: 0})), uploadToDrive(file, BOOKMARK_DRIVE_FOLDER, onProgress)]);
  const att: BmFile = {id: meta.id, name: meta.name || file.name, mimeType: meta.mimeType || file.type, size: file.size, webViewLink: meta.webViewLink, addedAt: Date.now()};
  const draft: BmDraft = {
    kind: 'image',
    url: '',
    title: file.name.replace(/\.[^.]+$/, ''),
    description: '',
    category: scope.category,
    sectionId: scope.sectionId || null,
    attachments: [att],
    thumb,
    width,
    height,
    tags: [],
    notes: '',
  };
  const r = await bmApi.create(draft);
  const rest: BmDraft = {...draft};
  delete rest.thumb; // the list never carries the preview itself
  return {...(rest as Bm), _id: String(r.id), hasThumb: !!r.hasThumb, added_timestamp: String(Math.floor(Date.now() / 1000))};
}

/** Save any other file as a document entry (the file goes to Google Drive). */
export async function saveFile(file: File, scope: Scope, onProgress?: (f: number) => void): Promise<Bm> {
  const meta = await uploadToDrive(file, BOOKMARK_DRIVE_FOLDER, onProgress);
  const att: BmFile = {id: meta.id, name: meta.name || file.name, mimeType: meta.mimeType || file.type, size: file.size, webViewLink: meta.webViewLink, addedAt: Date.now()};
  const draft: BmDraft = {url: '', title: file.name.replace(/\.[^.]+$/, '') || file.name, description: '', category: scope.category, sectionId: scope.sectionId || null, attachments: [att], tags: [], notes: ''};
  const r = await bmApi.create(draft);
  return {...(draft as Bm), _id: String(r.id), added_timestamp: String(Math.floor(Date.now() / 1000))};
}
