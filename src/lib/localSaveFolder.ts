// A folder on this computer that scroll captures are saved into (File System Access API, Chrome and Edge).
// The folder is picked once and remembered in the browser until it's turned off. After a reload the browser
// may ask once more for permission to write there; Chrome offers "Allow on every visit" so it stops asking.

type Mode = {mode: 'readwrite'};
type Access = 'granted' | 'denied' | 'prompt';
interface Writable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}
interface FileHandle {
  createWritable(): Promise<Writable>;
}
export interface SaveFolder {
  getFileHandle(name: string, opts?: {create?: boolean}): Promise<FileHandle>;
  removeEntry(name: string): Promise<void>;
  queryPermission(m: Mode): Promise<Access>;
  requestPermission(m: Mode): Promise<Access>;
  readonly name: string;
}

const DB = 'scroll-capture-prefs';
const KEY = 'saveFolder';
const RW: Mode = {mode: 'readwrite'};

export const folderSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => (db.close(), resolve(req ? (req.result as T) : undefined));
      tx.onerror = () => (db.close(), reject(tx.error));
    };
  });
}

/** The remembered folder, if one was chosen. */
export async function loadFolder(): Promise<SaveFolder | null> {
  if (!folderSupported()) return null;
  try {
    return (await store<SaveFolder>('readonly', s => s.get(KEY))) || null;
  } catch {
    return null;
  }
}

/** Ask where to save, and remember it. Null if the picker was closed. */
export async function chooseFolder(): Promise<SaveFolder | null> {
  const pick = (window as unknown as {showDirectoryPicker(o: {id: string; mode: 'readwrite'; startIn: string}): Promise<SaveFolder>}).showDirectoryPicker;
  try {
    const dir = await pick({id: 'scroll-capture', mode: 'readwrite', startIn: 'documents'});
    await store('readwrite', s => s.put(dir, KEY)).catch(() => undefined);
    return dir;
  } catch {
    return null; // closed the picker, or picked a folder the browser won't allow (like Windows itself)
  }
}

export async function forgetFolder() {
  await store('readwrite', s => s.delete(KEY)).catch(() => undefined);
}

/** Whether the folder can be written to. With `ask`, the browser asks (only works right after a click). */
export async function folderAccess(dir: SaveFolder, ask = false): Promise<Access> {
  try {
    const now = await dir.queryPermission(RW);
    if (now === 'granted' || !ask) return now;
    return await dir.requestPermission(RW);
  } catch {
    return 'denied';
  }
}

async function exists(dir: SaveFolder, name: string) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/** Write `blob` as `name` (or "name (2)" etc. if that's taken, unless `replace`). Returns the name used. */
export async function writeFile(dir: SaveFolder, name: string, blob: Blob, replace = false): Promise<string> {
  let used = name;
  if (!replace) {
    const dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let i = 2; await exists(dir, used); i++) used = `${base} (${i})${ext}`;
  }
  const w = await (await dir.getFileHandle(used, {create: true})).createWritable();
  await w.write(blob);
  await w.close();
  return used;
}

export async function removeFile(dir: SaveFolder, name: string) {
  await dir.removeEntry(name).catch(() => undefined);
}
