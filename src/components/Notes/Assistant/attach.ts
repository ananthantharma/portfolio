'use client';
import {useCallback, useSyncExternalStore} from 'react';

import {uploadChatFile} from '@/lib/chatUpload';

import {isPicture} from '../ai/picture';

/** A file as the AI gets it: a picture and text as they are, a PDF as a reference to the upload. */
export interface Attachment {
  content?: string;
  mimeType?: string;
  name: string;
  type: 'image' | 'pdf' | 'text';
  url?: string;
}
interface FileState {
  /** Trying again won't help */
  isFinal?: boolean;
  made?: Attachment;
  problem?: string;
  status: 'busy' | 'failed' | 'ready';
}
/** A file that goes along with a question. Reading or uploading it starts at once. */
export interface Attached {
  file: File;
  get: () => FileState;
  id: string;
  kind: Attachment['type'];
  /** What to send. After a failure this tries again. */
  load: () => Promise<Attachment>;
  name: string;
  size: number;
  subscribe: (tell: () => void) => () => void;
}
class Unreadable extends Error {}

export const ACCEPT = 'image/*,.pdf,.docx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,.xml,.html,.log,.eml';
const LARGEST = 50 * 1024 * 1024;
// A request may hold 4.5 MB
const LONGEST_TEXT = 4_000_000;
const WIDEST = 800;
const QUALITY = 0.6;

const endOf = (name: string) => name.toLowerCase().split('.').pop() || '';
const words = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong.');

/** Why a file isn't taken, or null when it is. */
export function refusal({name, size}: File) {
  if (size > LARGEST) return `“${name}” is larger than 50 MB. Use a smaller file.`;
  if (['doc', 'dot'].includes(endOf(name))) return `“${name}” is in Word’s old format. Save it as .docx or PDF, then add that.`;
  return null;
}

/** Makes a picture small enough to send. */
async function shrink(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    // A drawing (SVG) may not say how large it is
    const [width, height] = [picture.naturalWidth || WIDEST, picture.naturalHeight || WIDEST];
    const scale = Math.min(1, WIDEST / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    // What is see-through would turn black
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', QUALITY);
  } catch {
    throw new Unreadable(`“${file.name}” can’t be read as a picture. Use a PNG, JPG or WebP file.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function textOf(file: File) {
  const data = new Uint8Array(await file.arrayBuffer());
  // The readers for Word and Excel are large: they load when a file needs them
  if (endOf(file.name) === 'docx') return (await (await import('mammoth')).default.extractRawText({arrayBuffer: data.buffer})).value;
  if (['xls', 'xlsx'].includes(endOf(file.name))) {
    const XLSX = await import('xlsx');
    const {SheetNames, Sheets} = XLSX.read(data, {type: 'array'});
    return SheetNames.map(name => `${SheetNames.length > 1 ? `Sheet “${name}”\n` : ''}${XLSX.utils.sheet_to_csv(Sheets[name])}`).join('\n\n');
  }
  const isWide = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
  const text = new TextDecoder(isWide ? (data[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8').decode(data);
  if (text.slice(0, 8000).includes('\0')) throw new Unreadable(`“${file.name}” can’t be read here. Use a picture, a PDF, a Word or Excel file, or plain text.`);
  // Excel on Windows still writes accents the old way
  return text.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(data) : text;
}

async function read(file: File, kind: Attachment['type'], name: string): Promise<Attachment> {
  if (kind === 'image') return {type: kind, content: await shrink(file), name, mimeType: 'image/jpeg'};
  if (kind === 'pdf')
    return {
      type: kind,
      url: await uploadChatFile(file).catch(cause => {
        throw new Error(`“${name}” wasn’t uploaded. ${cause instanceof TypeError ? 'You seem to be offline.' : words(cause)}`);
      }),
      name,
      mimeType: 'application/pdf',
    };
  const content = await textOf(file).catch(cause => {
    throw cause instanceof Unreadable ? cause : new Unreadable(`“${name}” can’t be opened. It may be damaged or locked with a password.`);
  });
  if (!content.trim()) throw new Unreadable(`There is no text in “${name}”.`);
  if (content.length > LONGEST_TEXT) throw new Unreadable(`“${name}” is too long to send. Use a smaller part of it.`);
  return {type: kind, content, name};
}

let count = 0;
export function attach(file: File): Attached {
  const kind = isPicture(file) ? 'image' : file.type === 'application/pdf' || endOf(file.name) === 'pdf' ? 'pdf' : 'text';
  const name = file.name || 'Pasted picture';
  const listeners = new Set<() => void>();
  let state: FileState = {status: 'busy'};
  let work: Promise<Attachment> | null = null;
  const set = (next: FileState) => {
    state = next;
    listeners.forEach(tell => tell());
  };
  const load = () => {
    if (!work) {
      if (state.status !== 'busy') set({status: 'busy'});
      work = read(file, kind, name);
      work.then(
        made => set({made, status: 'ready'}),
        cause => {
          work = null;
          set({isFinal: cause instanceof Unreadable, problem: words(cause), status: 'failed'});
        },
      );
    }
    return work;
  };
  void load();
  return {
    file,
    get: () => state,
    id: `file-${++count}`,
    kind,
    load,
    name,
    size: file.size,
    subscribe: tell => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
  };
}

/** Draws again whenever one of the files gets further. */
export function useFiles(files: Attached[]) {
  const subscribe = useCallback(
    (tell: () => void) => {
      const stops = files.map(file => file.subscribe(tell));
      return () => stops.forEach(stop => stop());
    },
    [files],
  );
  const now = () => files.map(file => file.get().status).join();
  return useSyncExternalStore(subscribe, now, now);
}
