/* eslint-disable @typescript-eslint/member-ordering */
'use client';

// Storage for long scroll captures.
// - Strip: the stitched image, kept as PNG-compressed blocks of BLOCK_ROWS rows, so an hour of
//   scrolling stays small in memory. Only the block being filled is a live canvas.
// - buildPdf: turns any row range of a strip into PDF pages, cutting pages on blank rows.
// - captureDb: the blocks and progress, saved in the browser (IndexedDB) as the capture grows,
//   so a crash or a closed tab loses at most the last few seconds.
import {PDFDocument} from 'pdf-lib';

import {bestBreakRow} from '@/lib/scrollStitch';

export const BLOCK_ROWS = 4000;

export type PageSize = 'letter' | 'a4' | 'long';
export const PAGES: Record<PageSize, {w: number; h: number; label: string}> = {
  letter: {w: 612, h: 792, label: 'Letter pages'},
  a4: {w: 595.28, h: 841.89, label: 'A4 pages'},
  long: {w: 612, h: 14400, label: 'One long page'},
};
const MARGIN = 24;

export function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

/** Let the page breathe between pages. A message, not a timer: Chrome slows timers in background tabs
 *  (down to once a minute), and parts are built while you're scrolling another app. */
const yieldToPage = () =>
  new Promise<void>(resolve => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
  });

const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Could not compress the capture'))), 'image/png'));

export interface Block {
  start: number;
  rows: number;
  blob: Blob | null;
  canvas: HTMLCanvasElement | null; // only until the PNG is ready
}

export class Strip {
  blocks: Block[] = [];
  total = 0;
  /** Called when a full block has been compressed (to save it to the browser). */
  onSealed?: (b: Block) => void;
  private live: {canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; start: number; used: number};
  private pending = new Set<Promise<void>>();
  private cache: {block: Block; bitmap: ImageBitmap}[] = [];

  constructor(public width: number) {
    this.live = this.newLive(0);
  }

  static fromBlocks(width: number, blocks: {start: number; rows: number; blob: Blob}[]) {
    const s = new Strip(width);
    for (const b of [...blocks].sort((x, y) => x.start - y.start)) {
      if (b.start !== s.total) break; // a gap means a damaged save: keep what is continuous
      s.blocks.push({start: b.start, rows: b.rows, blob: b.blob, canvas: null});
      s.total += b.rows;
    }
    s.live = s.newLive(s.total);
    return s;
  }

  private newLive(start: number) {
    const canvas = canvasOf(this.width, BLOCK_ROWS);
    return {canvas, ctx: canvas.getContext('2d')!, start, used: 0};
  }

  append(src: CanvasImageSource, srcY: number, rows: number) {
    let left = rows;
    let y = srcY;
    while (left > 0) {
      const n = Math.min(left, BLOCK_ROWS - this.live.used);
      this.live.ctx.drawImage(src, 0, y, this.width, n, 0, this.live.used, this.width, n);
      this.live.used += n;
      this.total += n;
      y += n;
      left -= n;
      if (this.live.used >= BLOCK_ROWS) this.seal(this.live.canvas, this.live.start, this.live.used);
    }
  }

  /** Take back the last `rows` rows, if they're still in the block being filled and not below `keep`. */
  trimEnd(rows: number, keep = 0) {
    if (rows <= 0) return true;
    if (rows > this.live.used || this.total - rows < keep) return false;
    this.live.used -= rows;
    this.total -= rows;
    return true;
  }

  private seal(canvas: HTMLCanvasElement, start: number, rows: number) {
    const block: Block = {start, rows, blob: null, canvas};
    this.blocks.push(block);
    if (canvas === this.live.canvas) this.live = this.newLive(start + rows);
    const job = toPng(canvas)
      .then(blob => {
        block.blob = blob;
        block.canvas = null;
        canvas.width = canvas.height = 0; // hand the pixels back
        this.onSealed?.(block);
      })
      .catch(() => undefined) // keeps the canvas; still drawable
      .finally(() => this.pending.delete(job));
    this.pending.add(job);
  }

  /** Close the half-filled block too, and wait until every block is compressed. */
  async finish() {
    if (this.live.used > 0) {
      const old = this.live.canvas;
      const c = canvasOf(this.width, this.live.used);
      c.getContext('2d')!.drawImage(old, 0, 0);
      this.seal(c, this.live.start, this.live.used);
      this.live = this.newLive(this.total);
      old.width = old.height = 0;
    }
    await Promise.all([...this.pending]);
  }

  /** A PNG of the half-filled block, for the crash save. */
  async liveSnapshot() {
    const {start, used} = this.live;
    if (!used) return null;
    const c = canvasOf(this.width, used);
    c.getContext('2d')!.drawImage(this.live.canvas, 0, 0);
    return {start, rows: used, blob: await toPng(c)};
  }

  private async sourceOf(b: Block): Promise<CanvasImageSource> {
    if (b.canvas) return b.canvas;
    const hit = this.cache.find(c => c.block === b);
    if (hit) return hit.bitmap;
    const bitmap = await createImageBitmap(b.blob!);
    this.cache.push({block: b, bitmap});
    // Keep at most three blocks unpacked at a time
    while (this.cache.length > 3) this.cache.shift()!.bitmap.close();
    return bitmap;
  }

  /** Copy strip rows [y, y + rows) onto ctx at dy (scaled). */
  async draw(ctx: CanvasRenderingContext2D, y: number, rows: number, dy = 0, scale = 1) {
    const parts: {start: number; rows: number; src: () => Promise<CanvasImageSource>}[] = [
      ...this.blocks.map(b => ({start: b.start, rows: b.rows, src: () => this.sourceOf(b)})),
      {start: this.live.start, rows: this.live.used, src: async () => this.live.canvas},
    ];
    for (const p of parts) {
      const a = Math.max(y, p.start);
      const b = Math.min(y + rows, p.start + p.rows);
      if (b <= a) continue;
      ctx.drawImage(await p.src(), 0, a - p.start, this.width, b - a, 0, (dy + a - y) * scale, this.width * scale, (b - a) * scale);
    }
  }

  /** The row nearest `row` (looking up to `radius` rows back) where nothing is written, so a cut there splits no text. */
  async cleanCut(row: number, radius = 200) {
    const r = Math.min(radius, row);
    if (r < 4) return row;
    const c = canvasOf(this.width, r);
    const ctx = c.getContext('2d', {willReadFrequently: true})!;
    await this.draw(ctx, row - r, r);
    const best = bestBreakRow(ctx.getImageData(0, 0, this.width, r).data, this.width, r, this.width > 200 ? 24 : 0);
    return row - r + Math.max(1, best);
  }

  dispose() {
    for (const c of this.cache) c.bitmap.close();
    this.cache = [];
    for (const b of this.blocks) if (b.canvas) b.canvas.width = b.canvas.height = 0;
    this.live.canvas.width = this.live.canvas.height = 0;
  }
}

export function pagePlan(width: number, size: PageSize) {
  const p = PAGES[size];
  const contentW = p.w - MARGIN * 2;
  const pxPerPt = width / contentW;
  return {p, contentW, pxPerPt, target: Math.floor((p.h - MARGIN * 2) * pxPerPt)};
}

/** PDF of strip rows [from, to). Pages are written into the document one by one, so memory stays flat. */
export async function buildPdf(strip: Strip, size: PageSize, from: number, to: number, onProgress?: (f: number) => void): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const {p, contentW, pxPerPt, target} = pagePlan(strip.width, size);
  let cursor = from;
  while (cursor < to) {
    let rows = Math.min(target, to - cursor);
    // Not the last page: cut on the emptiest row near the bottom, so no line of text is split
    if (cursor + rows < to) rows = (await strip.cleanCut(cursor + rows, Math.min(Math.floor(target * 0.15), 200))) - cursor;
    const page = canvasOf(strip.width, rows);
    const ctx = page.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, page.width, page.height);
    await strip.draw(ctx, cursor, rows);
    // PNG keeps text sharp (JPEG blurs the edges of letters)
    const img = await pdf.embedPng(await (await toPng(page)).arrayBuffer());
    page.width = page.height = 0;
    await img.embed(); // write it now instead of holding every page until the end
    const drawH = rows / pxPerPt;
    const pageH = size === 'long' ? drawH + MARGIN * 2 : p.h;
    pdf.addPage([p.w, pageH]).drawImage(img, {x: MARGIN, y: pageH - MARGIN - drawH, width: contentW, height: drawH});
    cursor += rows;
    onProgress?.((cursor - from) / (to - from));
    await yieldToPage();
  }
  return new Blob([await pdf.save()], {type: 'application/pdf'});
}

// ── Saved in the browser, for recovery ──
export interface SessionMeta {
  id: string;
  name: string;
  startedAt: number;
  updatedAt: number;
  width: number;
  rows: number;
  folderId?: string;
  folderLink?: string;
  /** Part files already in Drive, and how many rows they cover. */
  parts: {n: number; id: string; name: string}[];
  /** Part files already in the folder on this computer, and the capture folder they're in. */
  localParts?: {dir: string; files: string[]};
  savedThrough: number;
}

const DB_NAME = 'scroll-capture';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('sessions', {keyPath: 'id'});
      db.createObjectStore('blocks', {keyPath: ['sid', 'start']}).createIndex('sid', 'sid');
      db.createObjectStore('live', {keyPath: 'sid'});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ||= openDb().catch(e => ((dbPromise = null), Promise.reject(e))));

function run<T>(stores: string[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    d =>
      new Promise((resolve, reject) => {
        const t = d.transaction(stores, mode);
        const req = work(t);
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const captureDb = {
  saveSession: (m: SessionMeta) => run(['sessions'], 'readwrite', t => t.objectStore('sessions').put({...m, updatedAt: Date.now()})),
  saveBlock: (sid: string, b: {start: number; rows: number; blob: Blob}) => run(['blocks'], 'readwrite', t => t.objectStore('blocks').put({sid, ...b})),
  saveLive: (sid: string, b: {start: number; rows: number; blob: Blob}) => run(['live'], 'readwrite', t => t.objectStore('live').put({sid, ...b})),
  sessions: async () => ((await run<SessionMeta[]>(['sessions'], 'readonly', t => t.objectStore('sessions').getAll())) || []).sort((a, b) => b.startedAt - a.startedAt),
  async load(sid: string) {
    const blocks = (await run<{start: number; rows: number; blob: Blob}[]>(['blocks'], 'readonly', t => t.objectStore('blocks').index('sid').getAll(sid))) || [];
    const live = await run<{start: number; rows: number; blob: Blob}>(['live'], 'readonly', t => t.objectStore('live').get(sid));
    // The half-filled block counts only if it continues where the full ones end
    const end = blocks.reduce((m, b) => Math.max(m, b.start + b.rows), 0);
    return live && live.start === end ? [...blocks, live] : blocks;
  },
  remove: (sid: string) =>
    run(['sessions', 'blocks', 'live'], 'readwrite', t => {
      t.objectStore('sessions').delete(sid);
      t.objectStore('live').delete(sid);
      t.objectStore('blocks').delete(IDBKeyRange.bound([sid, -Infinity], [sid, Infinity]));
    }),
};
