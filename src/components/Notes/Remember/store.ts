import {REMEMBER_MAX_FILE, type RememberDto, type RememberFileDto} from '@/lib/remember';

import {shrinkImage} from '../Vendor/vendorApi';

export type {RememberDto, RememberFileDto};
/** Something parked, or on its way there. */
export type Parked = RememberDto & {isSaving?: boolean};

/** One request may hold 4.5 MB. */
const BATCH = 4 * 1024 * 1024;

/** Pictures parked from here are shown from this computer: no waiting for them to come back. */
const local = new Map<string, string>();
export const keepLocal = (fileId: string, file: File) => {
  // Opened from here, any other file would be part of this site: a web page in it could run
  if (isPicture({mime: file.type})) local.set(fileId, URL.createObjectURL(file));
};
export const fileUrl = (item: Parked, file: RememberFileDto) => local.get(file.id) || `/api/remember/${item.id}/files/${file.id}`;
export const isPicture = (file: {mime: string}) => ['image/gif', 'image/jpeg', 'image/png', 'image/webp'].includes(file.mime);
export const tooBig = (file: File) => !file.type.startsWith('image/') && file.size > REMEMBER_MAX_FILE;
export const tooBigText = (file: File) => `“${file.name}” is over 4 MB. Put it in Google Drive and park its link instead.`;

async function answer<T>(asked: Promise<Response>): Promise<T> {
  const res = await asked.catch(() => null);
  if (!res) throw new Error('The website can’t be reached. Check your connection.');
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.error || `The website answered with an error (${res.status}). Try again.`);
  return body.data as T;
}

/** Large pictures are made smaller; everything has to stay under the limit for one file. */
const fit = (files: File[]) =>
  Promise.all(
    files.map(async file => {
      const small = await shrinkImage(file).catch(() => file);
      const ready = small === file ? file : new File([small], `${file.name.replace(/\.\w+$/, '')}.jpg`, {type: small.type});
      if (ready.size > REMEMBER_MAX_FILE) throw new Error(tooBigText(file));
      return ready;
    }),
  );

/** Together the files can be more than one request may hold: they go in turns. */
function turns(files: File[]) {
  const all: File[][] = [];
  let size = Infinity;
  for (const file of files) {
    if (size + file.size > BATCH) {
      all.push([]);
      size = 0;
    }
    all[all.length - 1].push(file);
    size += file.size;
  }
  return all;
}

function form(files: File[], text?: string) {
  const data = new FormData();
  if (text !== undefined) data.append('text', text);
  files.forEach(file => data.append('file', file, file.name || 'Picture.png'));
  return data;
}

export const listParked = () => answer<RememberDto[]>(fetch('/api/remember', {cache: 'no-store'}));

export async function addFiles(id: string, files: File[]) {
  let item: RememberDto | undefined;
  for (const some of turns(await fit(files))) item = await answer<RememberDto>(fetch(`/api/remember/${id}/files`, {body: form(some), method: 'POST'}));
  return item as RememberDto;
}

/** Parks it. Once the words are safe it counts as saved; files that didn't make it are named in `left`. */
export async function park(text: string, files: File[]): Promise<{item: RememberDto; left: File[]}> {
  const [first = [], ...rest] = turns(await fit(files));
  let item = await answer<RememberDto>(fetch('/api/remember', {body: form(first, text), method: 'POST'}));
  while (rest.length) {
    try {
      item = await answer<RememberDto>(fetch(`/api/remember/${item.id}/files`, {body: form(rest[0]), method: 'POST'}));
      rest.shift();
    } catch {
      return {item, left: rest.flat()};
    }
  }
  return {item, left: []};
}

export const changeWords = (id: string, text: string) => answer<RememberDto>(fetch(`/api/remember/${id}`, {body: JSON.stringify({text}), headers: {'Content-Type': 'application/json'}, method: 'PATCH'}));
export const removeFile = (id: string, fileId: string) => answer(fetch(`/api/remember/${id}/files/${fileId}`, {method: 'DELETE'}));
/** `isLeaving`: the page is closing, the request goes on without it. */
export const removeParked = (id: string, isLeaving = false) => answer(fetch(`/api/remember/${id}`, {keepalive: isLeaving, method: 'DELETE'}));

/** One of its files, as a file. */
export async function readFile(item: Parked, file: RememberFileDto) {
  const res = await fetch(fileUrl(item, file));
  if (!res.ok) throw new Error('That file couldn’t be read.');
  return new File([await res.blob()], file.name, {type: file.mime});
}

// ─── When it was parked ──────────────────────────────────────────────────────

const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** The heading it belongs under: Today, Yesterday, Earlier this week, then the month. */
export function dayLabel(iso: string) {
  const date = new Date(iso);
  const days = Math.round((dayOf(new Date()) - dayOf(date)) / 86_400_000);
  if (days < 1) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Earlier this week';
  return date.toLocaleDateString('en-US', date.getFullYear() === new Date().getFullYear() ? {month: 'long'} : {month: 'long', year: 'numeric'});
}
/** The time for the last two days, the date before that. */
export function whenText(iso: string) {
  const date = new Date(iso);
  const isRecent = dayOf(new Date()) - dayOf(date) < 2 * 86_400_000 - 1;
  return isRecent ? date.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'}) : date.toLocaleDateString('en-US', {day: 'numeric', month: 'short'});
}

/** Text in pieces: plain words, and web addresses without the full stop that follows them. */
export function pieces(text: string): {href?: string; text: string}[] {
  return text.split(/(https?:\/\/[^\s<>"]+)/g).flatMap(part => {
    if (!/^https?:\/\//.test(part)) return part ? [{text: part}] : [];
    const end = part.match(part.includes('(') ? /[.,;:!?]+$/ : /[.,;:!?)]+$/)?.[0] || '';
    const href = end ? part.slice(0, -end.length) : part;
    return end ? [{href, text: href}, {text: end}] : [{href, text: href}];
  });
}
