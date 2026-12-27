// What the two windows share: a capture as Google Drive and the folder on this computer both list it, and the server calls.
import {driveViewPath} from '@/lib/driveFiles';

export interface CaptureFile {
  createdTime: string;
  id: string;
  mimeType: string;
  name: string;
  size: number;
  webViewLink?: string;
}
/** A folder with the whole capture and the parts saved along the way, or a file on its own (older saves). */
export interface Capture {
  createdTime: string;
  files: CaptureFile[];
  id: string;
  kind: 'file' | 'folder';
  modifiedTime: string;
  name: string;
  size: number;
  webViewLink?: string;
}
export type Source = 'drive' | 'local';

const LIST = '/api/scroll-captures';
async function answer<T>(call: Promise<Response>, otherwise: string): Promise<T> {
  let res: Response;
  try {
    res = await call;
  } catch {
    throw new Error('There is no connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || otherwise);
  return data as T;
}
const send = (method: string, body: object) => fetch(LIST, {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, method});

export const captureApi = {
  async create(name: string) {
    const {folder} = await answer<{folder?: {id?: string; webViewLink?: string}}>(send('POST', {action: 'create', name}), 'Could not make the capture folder');
    if (!folder?.id) throw new Error('Could not make the capture folder');
    return {id: folder.id, link: folder.webViewLink || driveFolder(folder.id)};
  },
  list: async () => (await answer<{captures?: Capture[]}>(fetch(LIST), 'Could not load your captures')).captures || [],
  rename: (id: string, name: string) => answer(send('PATCH', {id, name}), 'Could not rename it'),
  /** To the Drive trash, where it stays for 30 days. */
  trash: (id: string, isLeaving = false) => answer(fetch(`${LIST}?id=${encodeURIComponent(id)}`, {keepalive: isLeaving, method: 'DELETE'}), 'Could not delete it'),
};

export const driveFolder = (id: string) => `https://drive.google.com/drive/folders/${id}`;
export const words = (cause: unknown, otherwise: string) => (cause instanceof Error && cause.message ? cause.message : otherwise);
export const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

export const extOf = (name: string) => name.match(/\.[^.]+$/)?.[0] || '';
export const baseOf = (name: string) => name.slice(0, name.length - extOf(name).length);
export const isPart = (file: CaptureFile) => / – part \d+\.[a-z]+$/i.test(file.name);
/** The whole capture: the PDF named like the folder, else any PDF that isn't a part, else the newest part. */
export const mainFile = (c: Capture): CaptureFile | undefined =>
  c.files.find(f => baseOf(f.name) === c.name) ||
  c.files.find(f => f.mimeType === 'application/pdf' && !isPart(f)) ||
  [...c.files].sort((a, b) => b.name.localeCompare(a.name, undefined, {numeric: true}))[0];
export const bytesOf = (c: Capture) => c.files.reduce((sum, f) => sum + f.size, 0);
/** Its name without "(stopped early)", which the list shows as a tag. */
export const isEarly = (c: Capture) => c.kind === 'folder' && /\(stopped early\)/i.test(c.name);

/** This site's own viewer (works where Google Drive is blocked), and the places in Drive itself. */
export const viewLink = (file: CaptureFile) => driveViewPath(file.id);
export const fileLink = (file?: CaptureFile) => (file ? file.webViewLink || `https://drive.google.com/file/d/${file.id}/view` : '');
export const folderLink = (c: Capture) => (c.kind === 'folder' ? c.webViewLink || driveFolder(c.id) : fileLink(c.files[0]));

export const sizeOf = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : n ? `${n} B` : '');
/** An empty folder on this computer has no time of its own. */
export const hasDate = (iso: string) => new Date(iso).getTime() > 0;
const isThisYear = (date: Date) => date.getFullYear() === new Date().getFullYear();
/** "Dec 20, 2:03 PM", with the year when it's another one. This is what the search looks in, too. */
export const fullDate = (iso: string) => {
  const date = new Date(iso);
  return hasDate(iso) ? date.toLocaleString('en-US', {day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short', ...(isThisYear(date) ? {} : {year: 'numeric'})}) : '';
};
/** "2:03 PM" today, then the date. */
export const briefDate = (iso: string) => {
  if (!hasDate(iso)) return '';
  const date = new Date(iso);
  if (date.toDateString() === new Date().toDateString()) return date.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
  return date.toLocaleDateString('en-US', {day: 'numeric', month: 'short', ...(isThisYear(date) ? {} : {year: 'numeric'})});
};
