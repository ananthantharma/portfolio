// What one capture holds. It changes many times a second, so it lives outside React; `View` is what the window shows of it.
import type {SaveFolder} from '@/lib/localSaveFolder';
import {pagePlan, type PageSize, type SessionMeta, type Strip} from '@/lib/scrollCaptureStore';
import type {Gray} from '@/lib/scrollStitch';

import type {Floating, Ticker} from './floating';

/** How often the shared window is looked at. */
export const TICK_MS = 120;
/** A part is saved to Drive this often while capturing continues. */
export const PART_MS = 15 * 60 * 1000;
/** …or sooner, once this many rows are waiting. */
export const PART_MAX_ROWS = 60000;
/** Retry a part that failed to save after this long. */
export const PART_RETRY_MS = 60 * 1000;
/** The half-filled block is saved in the browser this often (crash recovery). */
export const CHECKPOINT_MS = 20 * 1000;
/** A frame that takes longer than this is given up on. */
export const GRAB_TIMEOUT_MS = 3000;
/** If no frame can be read for this long, the capture stops and saves. */
export const FAIL_LIMIT_MS = 45 * 1000;
/** How long the shared window may stay a different size before the capture stops and saves. */
export const RESIZE_GRACE_MS = 15 * 1000;
/** If new frames still can't be lined up after this long, carry on from the current view (marked with a dashed line). */
export const JUMP_MS = 1500;
/** Views kept to find our place again after a fast scroll: one every half a box height. */
export const HISTORY = 24;

export type Phase = 'capturing' | 'done' | 'intro' | 'paused' | 'select';
export type Busy = '' | 'drive' | 'local' | 'pdf' | 'png' | 'recover' | 'seal';
/** Fractions of the shared picture */
export interface Box {
  h: number;
  w: number;
  x: number;
  y: number;
}
export const WHOLE: Box = {h: 1, w: 1, x: 0, y: 0};
export interface FrameGrabber {
  grabFrame(): Promise<ImageBitmap>;
}
/** Remembered from one capture to the next */
export interface Choices {
  autoDrive: boolean;
  folder: SaveFolder | null;
  /** Whether the browser may write there right now: after a reload it can need one more OK */
  isFolderOk: boolean;
  size: PageSize;
}
/** Where the whole capture is by now, under which name and with which pages. */
export interface Saved {
  drive?: {fileId: string; link: string; name: string; size: PageSize};
  isDownloaded?: boolean;
  local?: {dir: string; file: string; folder: SaveFolder; name: string; path: string; size: PageSize};
}

/** Somewhere else than in this browser. */
export const isSafe = ({drive, isDownloaded, local}: Saved) => !!(drive || local || isDownloaded);

export const newLive = () => ({
  /** The half-filled block that is being saved in the browser right now */
  checkpointJob: null as Promise<void> | null,
  crop: null as Box | null,
  // Rows at the edges of the box that belong to the window (they stay put while the document scrolls). The capture
  // never includes them: `cut` is how many bottom rows of the last kept view are left out of the strip.
  edges: {bottom: 0, cut: 0, seen: [] as number[], seenTop: [] as number[], top: 0},
  floating: null as Floating | null,
  /** The Drive folder that is being made right now */
  folderJob: null as Promise<string> | null,
  frac: WHOLE,
  frameSize: {h: 0, w: 0},
  grabber: null as FrameGrabber | null,
  /** Earlier views, and the strip row their top edge stands for */
  history: [] as {gray: Gray; top: number}[],
  isAsking: false,
  /** The window closed, or another capture took its place: what is still on its way ends quietly */
  isOver: false,
  isStarting: false,
  /** The name it is saved under */
  name: '',
  /** How far off true matches usually are for this window */
  noise: [] as number[],
  /** The last view found to be content we already have */
  oldView: null as Gray | null,
  /** The part being saved right now, if any */
  partJob: null as Promise<void> | null,
  phase: 'intro' as Phase,
  prev: null as Gray | null,
  /** Only blank paper went by since the last kept view (the space between pages) */
  sawBlank: false,
  saved: {} as Saved,
  session: null as SessionMeta | null,
  skips: 0,
  /** Blocks on their way into the browser's storage */
  stored: Promise.resolve() as Promise<unknown>,
  stream: null as MediaStream | null,
  strip: null as Strip | null,
  ticker: null as Ticker | null,
  /** Measured on the worker's clock */
  timers: {checkpointBusy: false, failingSince: 0, gen: 0, inflightSince: 0, lastCheckpoint: 0, lastPart: 0, lostSince: 0, partBusy: false, resizedSince: 0},
  track: null as MediaStreamTrack | null,
  work: null as HTMLCanvasElement | null,
});
export type Live = ReturnType<typeof newLive>;

export interface View {
  /** How saving by itself went. 'driveFailed': only the folder on this computer has it. 'failed': it only waits in this browser. */
  autoStatus: '' | 'downloaded' | 'driveFailed' | 'failed' | 'saved' | 'saving';
  busy: Busy;
  /** Whether this browser keeps an unsaved one, so that it can be recovered */
  canRecover: boolean;
  error: string;
  isFloating: boolean;
  /** The folder on this computer needs the browser's OK again */
  localFailed: boolean;
  /** What is in the name field */
  name: string;
  nameError: string;
  partNote: string;
  phase: Phase;
  /** The finished picture, block by block */
  pictures: {rows: number; url: string}[];
  progress: number;
  rows: number;
  saved: Saved;
  /** Goes up with every window that is shared */
  share: number;
  skips: number;
  stopReason: string;
  warn: string;
  width: number;
}
export const START: View = {
  autoStatus: '',
  busy: '',
  canRecover: true,
  error: '',
  isFloating: false,
  localFailed: false,
  name: '',
  nameError: '',
  partNote: '',
  phase: 'intro',
  pictures: [],
  progress: 0,
  rows: 0,
  saved: {},
  share: 0,
  skips: 0,
  stopReason: '',
  warn: '',
  width: 0,
};
export type Show = (part: Partial<View>) => void;
/** What a capture needs from the window it runs in */
export interface Stage {
  change: (part: Partial<Choices>) => void;
  choices: () => Choices;
  preview: () => HTMLCanvasElement | null;
  show: Show;
  video: () => HTMLVideoElement | null;
}

export const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
};
export const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim();
export const pagesFor = (rows: number, width: number, size: PageSize) => Math.max(1, Math.ceil(rows / pagePlan(width, size).target));
