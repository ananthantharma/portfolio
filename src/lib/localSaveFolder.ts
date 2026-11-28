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
  getFile(): Promise<File>;
  readonly kind: 'file';
  readonly name: string;
}
export interface SaveFolder {
  getFileHandle(name: string, opts?: {create?: boolean}): Promise<FileHandle>;
  getDirectoryHandle(name: string, opts?: {create?: boolean}): Promise<SaveFolder>;
  removeEntry(name: string, opts?: {recursive?: boolean}): Promise<void>;
  values(): AsyncIterable<FileHandle | SaveFolder>;
  queryPermission(m: Mode): Promise<Access>;
  requestPermission(m: Mode): Promise<Access>;
  readonly kind: 'directory';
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

// ── Laid out like Drive: <chosen folder>/Scroll captures/<capture name>/<capture name>.pdf ──

const CAPTURES = 'Scroll captures';

/** The "Scroll captures" folder inside the chosen one (or the chosen one, if that's what it's called). */
export const capturesRoot = (dir: SaveFolder) => (dir.name === CAPTURES ? Promise.resolve(dir) : dir.getDirectoryHandle(CAPTURES, {create: true}));

async function hasEntry(dir: SaveFolder, name: string) {
  for await (const e of dir.values()) if (e.name === name) return true;
  return false;
}

/** A folder for one capture: `name`, or "name (2)" etc. if that's taken (unless it's `reuse`, the folder of its own parts). */
export async function captureFolder(root: SaveFolder, name: string, reuse?: string): Promise<SaveFolder> {
  let used = name;
  for (let i = 2; used !== reuse && (await hasEntry(root, used)); i++) used = `${name} (${i})`;
  return root.getDirectoryHandle(used, {create: true});
}

/** Remove a folder only if nothing is left in it. */
export async function removeIfEmpty(root: SaveFolder, name: string) {
  await root.removeEntry(name).catch(() => undefined); // fails (and keeps it) when it isn't empty
}

export interface LocalFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdTime: string;
}
export interface LocalCapture {
  id: string;
  kind: 'folder' | 'file';
  name: string;
  createdTime: string;
  modifiedTime: string;
  files: LocalFile[];
  size: number;
}

const mimeOf = (name: string) => (/\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : 'application/octet-stream');
const iso = (t: number) => new Date(t).toISOString();
// Ids are paths inside the captures folder: "<folder>" for a capture, "<folder>/<file>" or "/<file>" for a file
const split = (id: string) => {
  const i = id.indexOf('/');
  return i < 0 ? {folder: id, file: ''} : {folder: id.slice(0, i), file: id.slice(i + 1)};
};

/** Every capture in the folder, in the same shape as the Drive list. */
export async function listLocal(root: SaveFolder): Promise<LocalCapture[]> {
  const out: LocalCapture[] = [];
  for await (const e of root.values()) {
    if (e.kind === 'file') {
      const f = await e.getFile();
      const file = {id: `/${e.name}`, name: e.name, mimeType: mimeOf(e.name), size: f.size, createdTime: iso(f.lastModified)};
      out.push({id: `/${e.name}`, kind: 'file', name: e.name.replace(/\.[^.]+$/, ''), createdTime: file.createdTime, modifiedTime: file.createdTime, files: [file], size: f.size});
      continue;
    }
    const files: LocalFile[] = [];
    for await (const x of e.values()) {
      if (x.kind !== 'file') continue;
      const f = await x.getFile();
      files.push({id: `${e.name}/${x.name}`, name: x.name, mimeType: mimeOf(x.name), size: f.size, createdTime: iso(f.lastModified)});
    }
    const newest = files.reduce((t, f) => (f.createdTime > t ? f.createdTime : t), '');
    out.push({id: e.name, kind: 'folder', name: e.name, createdTime: newest || iso(0), modifiedTime: newest || iso(0), files, size: files.reduce((s, f) => s + f.size, 0)});
  }
  return out;
}

const parentOf = async (root: SaveFolder, folder: string) => (folder ? root.getDirectoryHandle(folder) : root);

export async function localFile(root: SaveFolder, id: string): Promise<File> {
  const {folder, file} = split(id);
  return (await (await parentOf(root, folder)).getFileHandle(file)).getFile();
}

async function copyFile(from: SaveFolder, name: string, to: SaveFolder, newName: string) {
  const blob = await (await from.getFileHandle(name)).getFile();
  const w = await (await to.getFileHandle(newName, {create: true})).createWritable();
  await w.write(blob);
  await w.close();
}

/** Rename a capture folder (and the files in it that carry its name), or one file. Copies, then removes the old one.
 *  Returns the new id. */
export async function renameLocal(root: SaveFolder, id: string, value: string): Promise<string> {
  const {folder, file} = split(id);
  const ext = (n: string) => n.match(/\.[^.]+$/)?.[0] || '';
  if (!id.includes('/')) {
    if (value === folder) return id;
    if (await hasEntry(root, value)) throw new Error(`There’s already a folder called “${value}”`);
    const from = await root.getDirectoryHandle(folder);
    const to = await root.getDirectoryHandle(value, {create: true});
    for await (const x of from.values()) {
      if (x.kind !== 'file') continue;
      const base = x.name.slice(0, x.name.length - ext(x.name).length);
      const name = base === folder ? value + ext(x.name) : base.startsWith(`${folder} – part `) ? value + base.slice(folder.length) + ext(x.name) : x.name;
      await copyFile(from, x.name, to, name);
    }
    await root.removeEntry(folder, {recursive: true});
    return value;
  }
  const dir = await parentOf(root, folder);
  const name = value.toLowerCase().endsWith(ext(file).toLowerCase()) ? value : value + ext(file);
  if (name === file) return id;
  if (await hasEntry(dir, name)) throw new Error(`There’s already a file called “${name}”`);
  await copyFile(dir, file, dir, name);
  await dir.removeEntry(file);
  return `${folder}/${name}`;
}

/** Delete a capture folder with everything in it, or one file. Permanent: it doesn't go to the Recycle Bin. */
export async function removeLocal(root: SaveFolder, id: string) {
  const {folder, file} = split(id);
  if (!file) return root.removeEntry(folder, {recursive: true});
  return (await parentOf(root, folder)).removeEntry(file);
}
