// The captures as the lines of a tree: folders, the files inside the open ones, and files on their own.
import {bytesOf, type Capture, type CaptureFile, fullDate, mainFile} from './captures';

export type SortBy = 'date' | 'name' | 'size';
export interface Sort {
  by: SortBy;
  isUp: boolean;
}
export interface Row {
  capture: Capture;
  /** Left out for a folder */
  file?: CaptureFile;
  /** A folder with its files listed below it */
  isOpen?: boolean;
  key: string;
}

export const keyOf = (capture: Capture, file?: CaptureFile) => (file ? `f:${file.id}` : capture.kind === 'file' ? `f:${capture.files[0]?.id}` : `c:${capture.id}`);
/** Its id for the server, or its place in the folder on this computer. */
export const idOf = ({capture, file}: Row) => (file ? file.id : capture.id);
export const nameOf = ({capture, file}: Row) => (file ? file.name : capture.name);
/** What opens: the file itself, or the whole capture in a folder. */
export const fileOf = ({capture, file}: Row) => file || mainFile(capture);
export const isNested = ({capture, file}: Row) => !!file && capture.kind === 'folder';
/** Every file once, also when a folder and something in it are both there. */
export const filesOf = (rows: Row[]) => {
  const files = rows.flatMap(row => (row.file ? [row.file] : row.capture.files));
  return files.filter((file, i) => files.findIndex(f => f.id === file.id) === i);
};

const byName = (a: string, b: string) => a.localeCompare(b, undefined, {numeric: true, sensitivity: 'base'});
const BY: Record<SortBy, (a: Capture, b: Capture) => number> = {
  date: (a, b) => a.createdTime.localeCompare(b.createdTime),
  name: (a, b) => byName(a.name, b.name),
  size: (a, b) => bytesOf(a) - bytesOf(b),
};

/** Looks for every word, in names, dates and the names of files. A folder found by a file in it shows only that one. */
export function rowsOf(captures: Capture[], {isOpen, sort, words}: {isOpen: (id: string) => boolean; sort: Sort; words: string[]}): Row[] {
  const has = (text: string) => words.every(word => text.toLowerCase().includes(word));
  const rows: Row[] = [];
  const sorted = [...captures].sort((a, b) => (sort.isUp ? 1 : -1) * BY[sort.by](a, b) || byName(a.name, b.name));
  for (const capture of sorted) {
    const isHit = has(`${capture.name} ${fullDate(capture.createdTime)}`);
    if (capture.kind === 'file') {
      if (isHit && capture.files[0]) rows.push({capture, file: capture.files[0], key: keyOf(capture)});
      continue;
    }
    const files = isHit ? capture.files : capture.files.filter(f => has(`${capture.name} ${f.name}`));
    if (!isHit && !files.length) continue;
    const row: Row = {capture, isOpen: isOpen(capture.id), key: keyOf(capture)};
    rows.push(row);
    if (!row.isOpen) continue;
    // The whole capture first, then its parts in order
    const main = mainFile(capture);
    const sortedFiles = [...files].sort((a, b) => Number(b === main) - Number(a === main) || byName(a.name, b.name));
    rows.push(...sortedFiles.map(file => ({capture, file, key: keyOf(capture, file)})));
  }
  return rows;
}

/** A line by its key, also when its folder is closed. */
export function findRow(captures: Capture[], key: string | null): Row | null {
  if (!key) return null;
  for (const capture of captures) {
    if (key === keyOf(capture)) return {capture, file: capture.kind === 'file' ? capture.files[0] : undefined, key};
    const file = capture.files.find(f => key === keyOf(capture, f));
    if (file) return {capture, file, key};
  }
  return null;
}
