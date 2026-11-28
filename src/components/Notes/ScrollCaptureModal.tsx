/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// Scroll capture: share another window, mark the scrolling area, scroll it normally,
// and get one clean PDF. Frames are stitched by finding how far the content moved
// (src/lib/scrollStitch.ts). A small floating window (Document Picture-in-Picture) keeps
// the controls on screen while you scroll the other app.
//
// Built for long sessions: the image is kept compressed, everything is saved in the browser
// as it grows (so a crash can be recovered), and every 15 minutes a part is saved to Drive
// while capturing carries on. At the end the whole capture is saved as one PDF.
import {ArrowDownToLine, CheckCircle2, CloudUpload, Crop, ExternalLink, FolderOpen, HardDrive, History, Loader2, MonitorUp, Pause, Play, RotateCcw, Square, Trash2, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {uploadToDrive} from '@/lib/driveTransfer';
import {captureFolder, capturesRoot, chooseFolder, folderAccess, folderSupported, forgetFolder, loadFolder, removeFile, removeIfEmpty, type SaveFolder, writeFile} from '@/lib/localSaveFolder';
import {buildPdf, canvasOf, captureDb, pagePlan, PAGES, type PageSize, type SessionMeta, Strip} from '@/lib/scrollCaptureStore';
import {firstDetailRow, fixedEdges, type Gray, hasDetail, innerView, lastDetailRow, matchFrames, toGray} from '@/lib/scrollStitch';

const GREEN = '#405b43';
const TICK_MS = 120;
const DRIVE_FOLDER = 'Scroll captures';
const AUTO_KEY = 'SCROLL_CAPTURE_AUTO_DRIVE';
/** A part is saved to Drive this often while capturing continues. */
const PART_MS = 15 * 60 * 1000;
/** …or sooner, once this many rows are waiting. */
const PART_MAX_ROWS = 60000;
/** Retry a part that failed to save after this long. */
const PART_RETRY_MS = 60 * 1000;
/** The half-filled block is saved in the browser this often (crash recovery). */
const CHECKPOINT_MS = 20 * 1000;
/** A frame that takes longer than this is given up on. */
const GRAB_TIMEOUT_MS = 3000;
/** If no frame can be read for this long, the capture stops and saves. */
const FAIL_LIMIT_MS = 45 * 1000;
/** How long the shared window may stay a different size before the capture stops and saves. */
const RESIZE_GRACE_MS = 15 * 1000;
/** If new frames still can't be lined up after this long, carry on from the current view (marked with a dashed line). */
const JUMP_MS = 1500;
/** Views kept to find our place again after a fast scroll: one every half a box height. */
const HISTORY = 24;

type Phase = 'intro' | 'select' | 'capturing' | 'paused' | 'done';
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
};
const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim();
const pagesFor = (rows: number, width: number, s: PageSize) => Math.max(1, Math.ceil(rows / pagePlan(width, s).target));

// A timer in a worker keeps ticking at full speed while this tab sits behind the app you're scrolling.
// It is also the clock for everything time-based here, since page timers get slowed down in the background.
function makeTicker(onTick: () => void) {
  const url = URL.createObjectURL(new Blob(['let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'], {type: 'text/javascript'}));
  const w = new Worker(url);
  w.onmessage = onTick;
  return {
    start: (ms: number) => w.postMessage(ms),
    end: () => (w.terminate(), URL.revokeObjectURL(url)),
  };
}

interface ImageCaptureLike {
  grabFrame(): Promise<ImageBitmap>;
}

const api = {
  async createFolder(name: string) {
    const res = await fetch('/api/scroll-captures', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: 'create', name})});
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.folder?.id) throw new Error(data.error || 'Could not make the capture folder');
    return {id: data.folder.id as string, link: (data.folder.webViewLink as string) || `https://drive.google.com/drive/folders/${data.folder.id}`};
  },
  async rename(id: string, name: string) {
    const res = await fetch('/api/scroll-captures', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, name})});
    if (!res.ok) throw new Error('Could not rename');
  },
  trash: (id: string) => fetch(`/api/scroll-captures?id=${encodeURIComponent(id)}`, {method: 'DELETE'}).catch(() => undefined),
};

// ── Floating controls (Document Picture-in-Picture) ──
interface Pip {
  win: Window;
  root: HTMLElement;
  status: HTMLElement;
  part: HTMLElement;
  warn: HTMLElement;
  pause: HTMLButtonElement;
}
async function openPip(onPause: () => void, onStop: () => void, onClosed: () => void): Promise<Pip | null> {
  const dpip = (window as unknown as {documentPictureInPicture?: {requestWindow(o: {width: number; height: number}): Promise<Window>}}).documentPictureInPicture;
  if (!dpip) return null;
  try {
    const win = await dpip.requestWindow({width: 320, height: 190});
    const d = win.document;
    d.title = 'Scroll capture';
    d.body.style.cssText = 'margin:0;font:13px/1.4 Inter,-apple-system,"Segoe UI",sans-serif;background:#fbfaf7;color:#292d29;';
    d.body.innerHTML = `
      <div id="r" style="min-height:100vh;box-sizing:border-box;padding:12px 14px;display:flex;flex-direction:column;gap:6px;transition:background-color .2s">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="width:8px;height:8px;border-radius:50%;background:#c2410c"></span>
          <strong id="s" style="font-weight:500;font-variant-numeric:tabular-nums">Capturing</strong>
        </div>
        <div id="pt" style="font-size:12px;color:#5f6a58;min-height:16px"></div>
        <div id="w" style="min-height:16px;font-size:12px;color:#a16207"></div>
        <div style="display:flex;gap:8px;margin-top:auto">
          <button id="p" style="flex:1;height:32px;border:1px solid #dcdfd3;border-radius:8px;background:#fff;color:#292d29;font:inherit;cursor:pointer">Pause</button>
          <button id="x" style="flex:1.4;height:32px;border:0;border-radius:8px;background:${GREEN};color:#fff;font:inherit;font-weight:500;cursor:pointer">Stop and save</button>
        </div>
      </div>`;
    const $ = (id: string) => d.getElementById(id)!;
    const pause = $('p') as HTMLButtonElement;
    pause.onclick = onPause;
    ($('x') as HTMLButtonElement).onclick = onStop;
    win.addEventListener('pagehide', onClosed);
    return {win, root: $('r'), status: $('s'), part: $('pt'), warn: $('w'), pause};
  } catch {
    return null;
  }
}

export default function ScrollCaptureModal({isOpen, onClose, onOpenLibrary}: {isOpen: boolean; onClose: () => void; onOpenLibrary?: () => void}) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [error, setError] = useState('');
  const [warn, setWarn] = useState('');
  const [skips, setSkips] = useState(0); // times it had to carry on without lining up
  const [box, setBox] = useState<Box | null>(null); // fractions of the video frame
  const [drag, setDrag] = useState<{x: number; y: number} | null>(null);
  const [height, setHeight] = useState(0);
  const [partNote, setPartNote] = useState('');
  const [pipOpen, setPipOpen] = useState(false);
  const [size, setSize] = useState<PageSize>('letter');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'' | 'pdf' | 'drive' | 'local' | 'png' | 'recover'>('');
  const [progress, setProgress] = useState(0);
  const [driveLink, setDriveLink] = useState('');
  const [autoDrive, setAutoDrive] = useState(true);
  const [autoStatus, setAutoStatus] = useState<'' | 'saving' | 'saved' | 'driveFailed' | 'downloaded' | 'failed'>('');
  // The folder on this computer captures are saved into (remembered until it's turned off), and whether the browser
  // may write there right now (after a reload it can need one more OK)
  const [folder, setFolder] = useState<SaveFolder | null>(null);
  const [folderOk, setFolderOk] = useState(false);
  const [localSaved, setLocalSaved] = useState(''); // the file name it was saved as
  const [localFailed, setLocalFailed] = useState(false);
  const [stopReason, setStopReason] = useState('');
  const [recoverable, setRecoverable] = useState<SessionMeta[]>([]);
  const [discarding, setDiscarding] = useState('');
  const [doneUrls, setDoneUrls] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const grabberRef = useRef<ImageCaptureLike | null>(null);
  const tickerRef = useRef<ReturnType<typeof makeTicker> | null>(null);
  const pipRef = useRef<Pip | null>(null);
  const stripRef = useRef<Strip | null>(null);
  const sessionRef = useRef<SessionMeta | null>(null);
  const prevRef = useRef<Gray | null>(null);
  const fracRef = useRef<Box>({x: 0, y: 0, w: 1, h: 1});
  const cropRef = useRef<Box | null>(null);
  const frameSizeRef = useRef({w: 0, h: 0});
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const matchNoiseRef = useRef<number[]>([]); // how far off true matches usually are for this window
  const historyRef = useRef<{gray: Gray; top: number}[]>([]); // earlier views, and the strip row their top edge stands for
  // Rows at the edges of the box that belong to the window (they stay put while the document scrolls). The capture
  // never includes them: `cut` is how many bottom rows of the last kept view are left out of the strip.
  const edgesRef = useRef({top: 0, bottom: 0, cut: 0, seen: [] as number[], seenTop: [] as number[]});
  const skipsRef = useRef(0);
  const oldViewRef = useRef<Gray | null>(null); // the last view found to be content we already have
  const sawBlankRef = useRef(false); // only blank paper went by since the last kept view (the space between pages)
  const phaseRef = useRef<Phase>('intro');
  const sizeRef = useRef<PageSize>('letter');
  const autoDriveRef = useRef(true);
  const folderRef = useRef<SaveFolder | null>(null);
  const warnTimer = useRef<ReturnType<typeof setTimeout>>();
  const autoRanRef = useRef(false);
  const partJobRef = useRef<Promise<void> | null>(null); // the part being saved right now, if any
  // Timing, all measured on the worker clock
  const t = useRef({inflightSince: 0, gen: 0, failingSince: 0, resizedSince: 0, lostSince: 0, lastPart: 0, lastCheckpoint: 0, partBusy: false, checkpointBusy: false});

  useEffect(() => {
    setMounted(true);
    try {
      const on = localStorage.getItem(AUTO_KEY) !== '0';
      setAutoDrive(on);
      autoDriveRef.current = on;
    } catch {
      /* private mode: keep the default */
    }
  }, []);
  useEffect(() => {
    void loadFolder().then(async dir => {
      if (!dir) return;
      folderRef.current = dir;
      setFolder(dir);
      setFolderOk((await folderAccess(dir)) === 'granted');
    });
  }, []);
  /** Ask where to save on this computer; that folder stays the default until the box is unchecked. */
  const pickFolder = async () => {
    const dir = await chooseFolder();
    if (!dir) return;
    folderRef.current = dir;
    setFolder(dir);
    setFolderOk(true);
  };
  const changeLocal = async (on: boolean) => {
    if (on) return pickFolder();
    folderRef.current = null;
    setFolder(null);
    setFolderOk(false);
    await forgetFolder();
  };
  const allowFolder = async () => {
    const dir = folderRef.current;
    if (dir) setFolderOk((await folderAccess(dir, true)) === 'granted');
  };
  const changeAutoDrive = (on: boolean) => {
    setAutoDrive(on);
    autoDriveRef.current = on;
    try {
      localStorage.setItem(AUTO_KEY, on ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  const pipSupported = typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  // Unsaved captures from before (a crash, a closed tab)
  const refreshRecoverable = useCallback(async () => {
    try {
      const list = await captureDb.sessions();
      setRecoverable(list.filter(s => s.id !== sessionRef.current?.id && s.rows > 0));
    } catch {
      setRecoverable([]);
    }
  }, []);

  // ── Clean-up ──
  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach(tr => tr.stop());
    streamRef.current = null;
    trackRef.current = null;
    grabberRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);
  const closePip = useCallback(() => {
    const p = pipRef.current;
    pipRef.current = null;
    setPipOpen(false);
    try {
      p?.win.close();
    } catch {
      /* already closed */
    }
  }, []);
  const stopTicker = useCallback(() => {
    tickerRef.current?.end();
    tickerRef.current = null;
  }, []);

  const resetAll = useCallback(() => {
    stopTicker();
    closePip();
    stopStream();
    stripRef.current?.dispose();
    stripRef.current = null;
    sessionRef.current = null;
    prevRef.current = null;
    historyRef.current = [];
    oldViewRef.current = null;
    skipsRef.current = 0;
    setSkips(0);
    setDoneUrls(urls => (urls.forEach(u => URL.revokeObjectURL(u)), []));
    setBox(null);
    setHeight(0);
    setWarn('');
    setPartNote('');
    setError('');
    setDriveLink('');
    setProgress(0);
    setAutoStatus('');
    setLocalSaved('');
    setLocalFailed(false);
    setStopReason('');
    autoRanRef.current = false;
    t.current = {inflightSince: 0, gen: t.current.gen + 1, failingSince: 0, resizedSince: 0, lostSince: 0, lastPart: 0, lastCheckpoint: 0, partBusy: false, checkpointBusy: false};
    setPhase('intro');
    phaseRef.current = 'intro';
    void refreshRecoverable();
  }, [closePip, refreshRecoverable, stopStream, stopTicker]);

  useEffect(() => {
    if (isOpen) void refreshRecoverable();
    else resetAll();
  }, [isOpen, refreshRecoverable, resetAll]);
  useEffect(() => () => resetAll(), [resetAll]);

  const flashWarn = useCallback((text: string, hold = false) => {
    setWarn(text);
    if (pipRef.current) pipRef.current.warn.textContent = text;
    clearTimeout(warnTimer.current);
    if (text && !hold)
      warnTimer.current = setTimeout(() => {
        setWarn('');
        if (pipRef.current) pipRef.current.warn.textContent = '';
      }, 3000);
  }, []);

  const notePart = useCallback((text: string) => {
    setPartNote(text);
    if (pipRef.current) pipRef.current.part.textContent = text;
  }, []);

  // ── Live preview of the newest part of the strip ──
  const drawPreview = useCallback(() => {
    const strip = stripRef.current;
    const c = previewRef.current;
    if (!strip || !c) return;
    const scale = c.width / strip.width;
    const rows = Math.min(strip.total, Math.floor(c.height / scale));
    const ctx = c.getContext('2d')!;
    void strip.draw(ctx, strip.total - rows, rows, 0, scale).catch(() => undefined);
  }, []);

  const updateStatus = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    setHeight(strip.total);
    if (pipRef.current) {
      const pages = pagesFor(strip.total, strip.width, 'letter');
      const n = skipsRef.current;
      pipRef.current.status.textContent = `${strip.total.toLocaleString()} px · about ${pages} page${pages === 1 ? '' : 's'}${n ? ` · ${n} skip${n === 1 ? '' : 's'}` : ''}`;
    }
    drawPreview();
  }, [drawPreview]);

  // ── Saving as we go ──
  const persistSession = useCallback(() => {
    const s = sessionRef.current;
    if (s) void captureDb.saveSession(s).catch(() => undefined);
  }, []);

  const ensureFolder = useCallback(async () => {
    const s = sessionRef.current!;
    if (!s.folderId) {
      const f = await api.createFolder(s.name);
      s.folderId = f.id;
      s.folderLink = f.link;
      persistSession();
    }
    return s.folderId!;
  }, [persistSession]);

  /** Save the rows since the last part as "<name> – part N.pdf", while capturing carries on. */
  const savePart = useCallback(async () => {
    const strip = stripRef.current;
    const s = sessionRef.current;
    const timers = t.current;
    if (!strip || !s || timers.partBusy) return;
    timers.partBusy = true;
    const dir = folderRef.current;
    const n = Math.max(s.parts.length, s.localParts?.files.length || 0) + 1;
    notePart(`Saving part ${n}…`);
    try {
      const end = await strip.cleanCut(strip.total);
      if (end - s.savedThrough < 40) return;
      const pdf = await buildPdf(strip, sizeRef.current, s.savedThrough, end);
      const fileName = `${safeName(s.name)} – part ${n}.pdf`;
      const where: string[] = [];
      if (dir) {
        try {
          // Like Drive: Scroll captures/<capture>/<capture> – part N.pdf
          const root = await capturesRoot(dir);
          const sub = s.localParts ? await root.getDirectoryHandle(s.localParts.dir, {create: true}) : await captureFolder(root, safeName(s.name));
          const used = await writeFile(sub, fileName, pdf);
          s.localParts = {dir: sub.name, files: [...(s.localParts?.files || []), used]};
          where.push(`“${dir.name}”`);
        } catch {
          /* no permission for the folder right now */
        }
      }
      if (autoDriveRef.current) {
        try {
          const folderId = await ensureFolder();
          const meta = await uploadToDrive(new File([pdf], fileName, {type: 'application/pdf'}), {parentId: folderId});
          s.parts.push({n, id: meta.id, name: fileName});
          where.push('Drive');
        } catch {
          /* offline: the folder copy (if any) still counts */
        }
      }
      if (!where.length) throw new Error('not saved');
      s.savedThrough = end;
      persistSession();
      notePart(`Part ${n} saved to ${where.join(' and ')} at ${clock(Date.now())}`);
    } catch {
      notePart(`Couldn’t save part ${n}. Trying again in a minute; nothing is lost.`);
      timers.lastPart = Date.now() - PART_MS + PART_RETRY_MS;
    } finally {
      timers.partBusy = false;
    }
  }, [ensureFolder, notePart, persistSession]);

  /** Save the half-filled block in the browser, so a crash loses at most a few seconds. */
  const checkpoint = useCallback(async () => {
    const strip = stripRef.current;
    const s = sessionRef.current;
    if (!strip || !s || t.current.checkpointBusy) return;
    t.current.checkpointBusy = true;
    try {
      const snap = await strip.liveSnapshot();
      if (snap) await captureDb.saveLive(s.id, snap);
      s.rows = strip.total;
      await captureDb.saveSession(s);
    } catch {
      /* browser storage unavailable: the capture still works, just without crash recovery */
    } finally {
      t.current.checkpointBusy = false;
    }
  }, []);

  const background = useCallback(
    (now: number) => {
      const strip = stripRef.current;
      const s = sessionRef.current;
      if (!strip || !s) return;
      const timers = t.current;
      if (now - timers.lastCheckpoint >= CHECKPOINT_MS) {
        timers.lastCheckpoint = now;
        void checkpoint();
      }
      const waiting = strip.total - s.savedThrough;
      if ((autoDriveRef.current || folderRef.current) && !timers.partBusy && waiting > 400 && (now - timers.lastPart >= PART_MS || waiting >= PART_MAX_ROWS)) {
        timers.lastPart = now;
        partJobRef.current = savePart();
      }
    },
    [checkpoint, savePart],
  );

  // ── One frame: crop it out of the shared window ──
  const grabCropped = useCallback(async () => {
    let source: CanvasImageSource | null = null;
    let bitmap: ImageBitmap | null = null;
    let w = 0;
    let h = 0;
    try {
      if (grabberRef.current) {
        bitmap = await grabberRef.current.grabFrame();
        source = bitmap;
        w = bitmap.width;
        h = bitmap.height;
      }
    } catch {
      bitmap = null;
    }
    if (!source) {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return null;
      source = v;
      w = v.videoWidth;
      h = v.videoHeight;
    }
    try {
      const size = frameSizeRef.current;
      if (!cropRef.current) {
        // First frame: turn the box into this frame's pixels (sharp on high-DPI screens)
        const f = fracRef.current;
        const crop = {x: Math.round(f.x * w), y: Math.round(f.y * h), w: Math.round(f.w * w), h: Math.round(f.h * h)};
        crop.w = Math.min(crop.w, w - crop.x);
        crop.h = Math.min(crop.h, h - crop.y);
        cropRef.current = crop;
        frameSizeRef.current = {w, h};
        workRef.current = canvasOf(crop.w, crop.h);
      } else if (Math.abs(w - size.w) > 2 || Math.abs(h - size.h) > 2) return 'resized' as const;
      const crop = cropRef.current;
      const ctx = workRef.current!.getContext('2d', {willReadFrequently: true})!;
      ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      return ctx.getImageData(0, 0, crop.w, crop.h);
    } finally {
      bitmap?.close();
    }
  }, []);

  /** This view is now the newest part of the strip: match the next frame against it, and remember it for catching up. */
  const keep = useCallback((gray: Gray) => {
    prevRef.current = gray;
    sawBlankRef.current = false;
    const strip = stripRef.current;
    if (!strip) return;
    const hist = historyRef.current;
    const last = hist[hist.length - 1];
    const top = strip.total - (gray.h - edgesRef.current.cut);
    if (!last || top - last.top >= gray.h / 2) {
      hist.push({gray, top});
      if (hist.length > HISTORY) hist.shift();
    }
  }, []);

  /** Add rows [from, h - fixed bottom) of the view just grabbed, so the strip now ends where the window's edge begins. */
  const addView = useCallback((from: number) => {
    const strip = stripRef.current!;
    const crop = cropRef.current!;
    const e = edgesRef.current;
    const end = crop.h - e.bottom;
    if (end > from) strip.append(workRef.current!, from, end - from);
    e.cut = e.bottom;
  }, []);

  // ── Steps ──
  const finish = useCallback(
    (how: {early?: boolean; reason?: string} = {}) => {
      if (phaseRef.current !== 'capturing' && phaseRef.current !== 'paused') return;
      phaseRef.current = 'done';
      stopTicker();
      closePip();
      stopStream();
      setWarn('');
      setStopReason(how.reason || '');
      const s = sessionRef.current;
      if (s && how.early) s.name = `${s.name} (stopped early)`;
      setName(s?.name || stamp());
      setPhase('done');
    },
    [closePip, stopStream, stopTicker],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const failing = useCallback(
    (now: number, message: string) => {
      const timers = t.current;
      if (!timers.failingSince) timers.failingSince = now;
      const left = Math.ceil((FAIL_LIMIT_MS - (now - timers.failingSince)) / 1000);
      if (left <= 0) return finishRef.current({early: true, reason: 'The shared window stopped sending pictures.'});
      flashWarn(`${message} The capture stops and saves in ${left}s if it doesn’t come back.`, true);
    },
    [flashWarn],
  );

  const tick = useCallback(async () => {
    const now = Date.now();
    const timers = t.current;
    background(now);
    if (phaseRef.current !== 'capturing') return;

    // A frame that never comes back must not freeze the loop
    if (timers.inflightSince) {
      if (now - timers.inflightSince < GRAB_TIMEOUT_MS) return;
      timers.gen++;
      timers.inflightSince = 0;
      return failing(now, 'The shared window isn’t answering.');
    }
    if (trackRef.current?.muted) return failing(now, 'The shared window is minimized or hidden. Bring it back.');

    const gen = timers.gen;
    timers.inflightSince = now;
    let img: Awaited<ReturnType<typeof grabCropped>> = null;
    try {
      img = await grabCropped();
    } catch {
      img = null;
    }
    if (gen !== timers.gen) return; // given up on while waiting
    timers.inflightSince = 0;
    if (phaseRef.current !== 'capturing') return;

    const strip = stripRef.current;
    const prev = prevRef.current;
    if (!strip || !prev) return;
    if (!img) return failing(now, 'Can’t read the shared window.');
    if (timers.failingSince) {
      timers.failingSince = 0;
      flashWarn('Back. Carrying on.');
    }
    if (img === 'resized') {
      if (!timers.resizedSince) timers.resizedSince = now;
      const left = Math.ceil((RESIZE_GRACE_MS - (now - timers.resizedSince)) / 1000);
      if (left <= 0) return finishRef.current({early: true, reason: 'The shared window changed size.'});
      return flashWarn(`The window changed size. Put it back, or the capture stops and saves in ${left}s.`, true);
    }
    if (timers.resizedSince) {
      timers.resizedSince = 0;
      flashWarn('');
    }
    const crop = cropRef.current!;
    const gray = toGray(img.data, crop.w, crop.h, crop.w > 200 ? 24 : 0);
    const seen = matchNoiseRef.current;
    const noise = seen.length >= 5 ? [...seen].sort((a, b) => a - b)[Math.floor(seen.length / 2)] : undefined;
    // Match on the document only, leaving out the window's own edges once they're known
    const edges = edgesRef.current;
    const inside = (g: Gray) => innerView(g, edges.top, edges.bottom);
    const inner = inside(gray);
    const m = matchFrames(inside(prev), inner, noise);
    if (m.kind === 'down') {
      // Learn which edge rows stay put (median of the last few looks, so one odd frame can't change it)
      const e = edgesRef.current;
      if (m.delta >= 4) {
        const f = fixedEdges(prev, gray, m.delta);
        const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
        e.seen.push(f.bottom);
        e.seenTop.push(f.top);
        if (e.seen.length > 5) e.seen.shift();
        if (e.seenTop.length > 5) e.seenTop.shift();
        e.bottom = median(e.seen);
        e.top = median(e.seenTop);
      }
      // Window edge found under rows already kept (the first view went in whole): take those rows back out
      if (e.bottom > e.cut && strip.trimEnd(e.bottom - e.cut, sessionRef.current?.savedThrough || 0)) e.cut = e.bottom;
      addView(crop.h - e.cut - m.delta);
      seen.push(m.mad);
      if (seen.length > 20) seen.shift();
      keep(gray);
      if (timers.lostSince) flashWarn('Back on track.');
      timers.lostSince = 0;
      return updateStatus();
    }
    // Blank paper (the end of a page, the gap between pages): nothing to add or measure. Wait for the next lines.
    // Only the document counts here, not the window's own edges (a status bar would never look blank).
    if (!hasDetail(inner)) {
      sawBlankRef.current = true;
      return;
    }
    if (m.kind === 'blank') sawBlankRef.current = true; // the last kept view was blank paper itself
    if (m.kind !== 'lost' && m.kind !== 'blank' && !timers.lostSince) {
      if (m.kind === 'up') flashWarn('Scrolling up. Nothing new to add.');
      return;
    }
    if (m.kind === 'same') return; // nothing changed since the last try
    // A fast scroll from the blank end of one page to the blank top of the next: the last view ends in blank paper and
    // this one starts with it, so the rows in between were blank paper too
    if (m.kind === 'lost') {
      const p = inside(prev);
      if (p.h - 1 - lastDetailRow(p) >= p.h / 4 && firstDetailRow(inner) >= inner.h / 4) sawBlankRef.current = true;
    }

    // New lines after blank paper: only blank space went by, so carry straight on, nothing missed.
    // The blank top of this view is more of the same paper (some of it already kept), so start just above the new lines.
    // Earlier views aren't consulted here: every page has the same page bar and footer, which would look like old content.
    if (sawBlankRef.current) {
      addView(Math.max(edges.top, edges.top + firstDetailRow(inner) - 32));
      keep(gray);
      oldViewRef.current = null;
      timers.lostSince = 0;
      flashWarn('');
      return updateStatus();
    }

    // Lost the last view (a fast scroll, or a jump). Look for this view among earlier ones.
    const old = oldViewRef.current;
    if (old && matchFrames(inside(old), inner, noise, false).kind === 'same') return; // still parked higher up
    oldViewRef.current = null;
    const hist = historyRef.current;
    for (let i = hist.length - 1; i >= 0; i--) {
      const r = matchFrames(inside(hist[i].gray), inner, noise, i >= hist.length - 2);
      if (r.kind === 'lost' || r.kind === 'blank') continue;
      // Row y of this view is row y + delta of the earlier one (an upward move comes back as a negative distance)
      const endRow = strip.total - hist[i].top - (r.kind === 'same' ? 0 : r.delta); // where the strip ends, in this view
      if (endRow >= crop.h - edgesRef.current.bottom) {
        // Content we already have: you scrolled back up. Wait for new lines.
        timers.lostSince = 0;
        oldViewRef.current = gray;
        return flashWarn('Scrolled back up. Carry on down when ready.');
      }
      // Further down than the last view, but lined up with an earlier one: no gap
      addView(Math.max(0, endRow));
      keep(gray);
      timers.lostSince = 0;
      flashWarn('Back on track.');
      return updateStatus();
    }

    // Nothing lines up. Give it a moment, then carry on from here instead of stopping.
    if (!timers.lostSince) timers.lostSince = now;
    if (now - timers.lostSince < JUMP_MS) return flashWarn('Finding my place…', true);
    const mark = canvasOf(crop.w, 16);
    const mctx = mark.getContext('2d')!;
    mctx.fillStyle = '#fff';
    mctx.fillRect(0, 0, crop.w, 16);
    mctx.strokeStyle = '#a8a29e';
    mctx.setLineDash([8, 6]);
    mctx.beginPath();
    mctx.moveTo(0, 8.5);
    mctx.lineTo(crop.w, 8.5);
    mctx.stroke();
    const at = strip.total;
    strip.append(mark, 0, 16);
    addView(edgesRef.current.top);
    keep(gray);
    timers.lostSince = 0;
    skipsRef.current++;
    setSkips(skipsRef.current);
    flashWarn(`Scrolled too fast at ${at.toLocaleString()} px. Kept going; a few lines there may be missing (dashed line).`);
    updateStatus();
  }, [addView, background, failing, flashWarn, grabCropped, keep, updateStatus]);

  const chooseWindow = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        // `cursor: never` keeps the mouse pointer out of the stitched pages (Chromium)
        video: {frameRate: {ideal: 15, max: 30}, cursor: 'never', displaySurface: 'window'} as MediaTrackConstraints,
        audio: false,
        selfBrowserSurface: 'exclude',
      } as DisplayMediaStreamOptions);
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      const IC = (window as unknown as {ImageCapture?: new (tr: MediaStreamTrack) => ImageCaptureLike}).ImageCapture;
      grabberRef.current = IC ? new IC(track) : null;
      track.addEventListener('ended', () => {
        if (phaseRef.current === 'capturing' || phaseRef.current === 'paused') finishRef.current({reason: 'Screen sharing ended.'});
        else if (phaseRef.current === 'select') resetAll();
      });
      setBox(null);
      setPhase('select');
    } catch (e) {
      if ((e as DOMException)?.name !== 'NotAllowedError') setError('Could not start screen sharing in this browser.');
    }
  };

  const startCapture = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return setError('The shared window is not showing yet. Give it a second.');
    const b = box || {x: 0, y: 0, w: 1, h: 1};
    if (b.w * v.videoWidth < 60 || b.h * v.videoHeight < 80) return setError('Draw a bigger box around the part that scrolls.');
    setError('');
    // The floating window must open straight from the click
    const pip = await openPip(
      () => togglePauseRef.current(),
      () => finishRef.current(),
      () => {
        if (pipRef.current) {
          pipRef.current = null;
          setPipOpen(false);
          finishRef.current();
        }
      },
    );
    pipRef.current = pip;
    setPipOpen(!!pip);

    fracRef.current = b;
    cropRef.current = null;
    frameSizeRef.current = {w: 0, h: 0};
    const first = await grabCropped();
    const crop = cropRef.current as Box | null;
    if (!first || first === 'resized' || !crop) {
      closePip();
      return setError('Could not read the shared window. Try choosing it again.');
    }
    const strip = new Strip(crop.w);
    const session: SessionMeta = {id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: stamp(), startedAt: Date.now(), updatedAt: Date.now(), width: crop.w, rows: 0, parts: [], savedThrough: 0};
    sessionRef.current = session;
    // Every full block goes into the browser's storage as soon as it is compressed
    strip.onSealed = block => {
      if (block.blob) void captureDb.saveBlock(session.id, {start: block.start, rows: block.rows, blob: block.blob}).catch(() => undefined);
    };
    strip.append(workRef.current!, 0, crop.h);
    stripRef.current = strip;
    matchNoiseRef.current = [];
    historyRef.current = [];
    oldViewRef.current = null;
    edgesRef.current = {top: 0, bottom: 0, cut: 0, seen: [], seenTop: []};
    skipsRef.current = 0;
    setSkips(0);
    keep(toGray(first.data, crop.w, crop.h, crop.w > 200 ? 24 : 0));
    persistSession();
    const now = Date.now();
    t.current = {...t.current, inflightSince: 0, failingSince: 0, resizedSince: 0, lostSince: 0, lastPart: now, lastCheckpoint: now, partBusy: false, checkpointBusy: false};
    // The Drive folder is made now, so parts saved along the way land in it
    if (autoDriveRef.current) void ensureFolder().catch(() => undefined);
    setPhase('capturing');
    phaseRef.current = 'capturing';
    requestAnimationFrame(updateStatus);
    tickerRef.current = makeTicker(() => void tick());
    tickerRef.current.start(TICK_MS);
  };

  const togglePause = useCallback(() => {
    const next = phaseRef.current === 'capturing' ? 'paused' : 'capturing';
    phaseRef.current = next;
    setPhase(next);
    t.current.failingSince = 0;
    if (pipRef.current) pipRef.current.pause.textContent = next === 'paused' ? 'Resume' : 'Pause';
    if (next === 'capturing') flashWarn('');
  }, [flashWarn]);
  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;

  // Show the shared window once the preview is on screen
  useEffect(() => {
    const v = videoRef.current;
    const stream = streamRef.current;
    if (phase !== 'select' || !v || !stream || v.srcObject === stream) return;
    v.srcObject = stream;
    void v.play().catch(() => undefined);
  }, [phase]);

  // ── Drawing the box on the preview ──
  const pointIn = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return {x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))};
  };
  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = pointIn(e);
    setDrag(p);
    setBox({x: p.x, y: p.y, w: 0, h: 0});
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = pointIn(e);
    setBox({x: Math.min(p.x, drag.x), y: Math.min(p.y, drag.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y)});
  };
  const onUp = () => {
    setDrag(null);
    setBox(b => (b && (b.w < 0.02 || b.h < 0.02) ? null : b));
  };

  // ── When a capture ends: close the last block, then show it from the compressed blocks ──
  const [sealed, setSealed] = useState(false);
  useEffect(() => {
    if (phase !== 'done') return setSealed(false);
    const strip = stripRef.current;
    if (!strip) return;
    let gone = false;
    void (async () => {
      await strip.finish();
      if (gone) return;
      setDoneUrls(strip.blocks.filter(b => b.blob).map(b => URL.createObjectURL(b.blob!)));
      setHeight(strip.total);
      setSealed(true);
    })();
    return () => {
      gone = true;
    };
  }, [phase]);

  const fileName = (ext: string) => `${safeName(name) || stamp()}.${ext}`;
  const forget = () => {
    const s = sessionRef.current;
    if (s) void captureDb.remove(s.id).catch(() => undefined);
  };

  const downloadPdf = async () => {
    setBusy('pdf');
    setError('');
    try {
      const strip = stripRef.current!;
      saveBlob(await buildPdf(strip, size, 0, strip.total, setProgress), fileName('pdf'));
      forget();
    } catch {
      setError('Could not build the PDF.');
    } finally {
      setBusy('');
      setProgress(0);
    }
  };

  /** The whole capture as one PDF, into the capture's folder; then the part files go to the Drive trash. */
  const saveWhole = async (pdf: Blob) => {
    const s = sessionRef.current!;
    const wanted = safeName(name) || s.name;
    // A new name (typed in, or "stopped early") goes on the folder too
    if (s.folderId && wanted !== s.name) {
      await api.rename(s.folderId, wanted).catch(() => undefined);
      s.name = wanted;
    } else s.name = wanted;
    const folderId = await ensureFolder();
    setProgress(0);
    await uploadToDrive(new File([pdf], `${wanted}.pdf`, {type: 'application/pdf'}), {parentId: folderId}, setProgress);
    for (const p of s.parts) await api.trash(p.id);
    s.parts = [];
    setDriveLink(s.folderLink || `https://drive.google.com/drive/folders/${folderId}`);
    forget();
  };

  const saveToDrive = async () => {
    setBusy('drive');
    setError('');
    try {
      const strip = stripRef.current!;
      await saveWhole(await buildPdf(strip, size, 0, strip.total, setProgress));
      setAutoStatus('saved');
    } catch (e) {
      setError(e instanceof Error && e.message ? `Could not save to Google Drive: ${e.message}` : 'Could not save to Google Drive.');
    } finally {
      setBusy('');
      setProgress(0);
    }
  };

  /** The whole capture as one PDF into its folder on this computer (like Drive); then the part files are removed. */
  const saveLocal = async (pdf: Blob) => {
    const dir = folderRef.current!;
    const s = sessionRef.current!;
    const wanted = safeName(name) || s.name;
    const root = await capturesRoot(dir);
    const parts = s.localParts;
    const sub = await captureFolder(root, wanted, parts?.dir);
    const used = await writeFile(sub, `${wanted}.pdf`, pdf);
    if (parts) {
      const old = await root.getDirectoryHandle(parts.dir).catch(() => null);
      if (old) for (const p of parts.files) await removeFile(old, p);
      if (parts.dir !== sub.name) await removeIfEmpty(root, parts.dir);
    }
    s.localParts = undefined;
    setLocalSaved(`${root.name === dir.name ? '' : `${root.name} / `}${sub.name} / ${used}`);
    setLocalFailed(false);
    forget();
  };

  const saveToFolder = async () => {
    const dir = folderRef.current;
    if (!dir) return;
    setBusy('local');
    setError('');
    try {
      // Asked first, while this still counts as a click (building the PDF can take a while)
      if ((await folderAccess(dir, true)) !== 'granted') throw new Error('the browser wasn’t allowed to save there');
      setFolderOk(true);
      const strip = stripRef.current!;
      await saveLocal(await buildPdf(strip, size, 0, strip.total, setProgress));
    } catch (e) {
      setError(`Could not save to “${dir.name}”${e instanceof Error && e.message ? `: ${e.message}` : '.'}`);
    } finally {
      setBusy('');
      setProgress(0);
    }
  };

  // Runs once when a capture ends: into the folder on this computer and/or Drive. If neither works, it's downloaded.
  const autoSave = async () => {
    const strip = stripRef.current;
    if (!strip || !strip.total) return;
    setBusy(folderRef.current ? 'local' : 'drive');
    setAutoStatus('saving');
    // Let a part that is still uploading finish first (it never throws)
    await partJobRef.current;
    let pdf: Blob | null = null;
    try {
      pdf = await buildPdf(strip, sizeRef.current, 0, strip.total, setProgress);
      let kept = false;
      if (folderRef.current) {
        try {
          await saveLocal(pdf);
          kept = true;
        } catch {
          setLocalFailed(true); // most likely the browser needs an OK for the folder again: the button below asks
        }
      }
      if (autoDriveRef.current) {
        setBusy('drive');
        try {
          await saveWhole(pdf);
          kept = true;
          setAutoStatus('saved');
        } catch (e) {
          if (!kept) throw e;
          setAutoStatus('driveFailed');
        }
      } else if (kept) setAutoStatus('saved');
      else throw new Error('not saved');
    } catch {
      try {
        if (!pdf) throw new Error('no pdf');
        saveBlob(pdf, fileName('pdf'));
        forget();
        setAutoStatus('downloaded');
      } catch {
        setAutoStatus('failed'); // the capture stays in the browser; "Recover" brings it back
      }
    } finally {
      setBusy('');
      setProgress(0);
    }
  };
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  useEffect(() => {
    if (phase !== 'done' || !sealed || (!autoDrive && !folder) || autoRanRef.current) return;
    autoRanRef.current = true;
    void autoSaveRef.current();
  }, [autoDrive, folder, phase, sealed]);

  const downloadPng = async () => {
    const strip = stripRef.current!;
    setBusy('png');
    try {
      const c = canvasOf(strip.width, strip.total);
      await strip.draw(c.getContext('2d')!, 0, strip.total);
      const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/png'));
      if (blob) saveBlob(blob, fileName('png'));
    } finally {
      setBusy('');
    }
  };

  // ── Recover a capture that never got saved ──
  const recover = async (s: SessionMeta) => {
    setBusy('recover');
    setError('');
    try {
      const blocks = await captureDb.load(s.id);
      if (!blocks.length) throw new Error('empty');
      stripRef.current?.dispose();
      const strip = Strip.fromBlocks(s.width, blocks);
      stripRef.current = strip;
      sessionRef.current = {...s, rows: strip.total};
      autoRanRef.current = false;
      setRecoverable(list => list.filter(x => x.id !== s.id));
      setStopReason(`Recovered a capture from ${new Date(s.startedAt).toLocaleString()} that was never saved.`);
      setName(s.name);
      phaseRef.current = 'done';
      setPhase('done');
    } catch {
      setError('That capture couldn’t be read back.');
    } finally {
      setBusy('');
    }
  };
  const discard = async (s: SessionMeta) => {
    if (discarding !== s.id) return setDiscarding(s.id);
    setDiscarding('');
    await captureDb.remove(s.id).catch(() => undefined);
    setRecoverable(list => list.filter(x => x.id !== s.id));
  };

  // Leaving the page mid-capture (or mid-save) would interrupt it
  useEffect(() => {
    if (!(phase === 'capturing' || phase === 'paused' || busy)) return;
    const warnLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warnLeave);
    return () => window.removeEventListener('beforeunload', warnLeave);
  }, [busy, phase]);

  // Esc closes, but never in the middle of a capture
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phaseRef.current !== 'capturing' && phaseRef.current !== 'paused' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, isOpen, onClose]);

  if (!mounted || !isOpen) return null;

  const strip = stripRef.current;
  const pages = strip ? pagesFor(strip.total, strip.width, size) : 0;
  const steps = ['Choose window', 'Mark the area', 'Scroll', 'Save'];
  const stepIndex = phase === 'intro' ? 0 : phase === 'select' ? 1 : phase === 'done' ? 3 : 2;
  const live = phase === 'capturing' || phase === 'paused';

  const btn = 'flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
  const primary = `${btn} bg-[#405b43] text-white hover:bg-[#2e4731]`;
  const secondary = `${btn} border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`;

  return createPortal(
    <div aria-label="Scroll capture" aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center sm:p-4" role="dialog">
      <div className="absolute inset-0 bg-stone-950/30" onClick={() => !live && !busy && onClose()} />
      <div className="relative flex h-full w-full max-w-5xl flex-col overflow-hidden bg-[#fbfaf7] text-stone-800 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] sm:h-[min(820px,92vh)] sm:rounded-2xl sm:ring-1 sm:ring-black/[0.06]">
        {/* Header */}
        <header className="flex flex-shrink-0 items-center gap-4 border-b border-stone-200/80 px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-medium text-stone-900">Scroll capture</h2>
            <ol className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
              {steps.map((s, i) => (
                <li className={`flex items-center gap-2 ${i === stepIndex ? 'text-stone-900' : i < stepIndex ? 'text-[#55734c]' : 'text-stone-400'}`} key={s}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${i === stepIndex ? 'bg-[#405b43] text-white' : i < stepIndex ? 'bg-[#e0e7d9]' : 'bg-stone-100'}`}>
                    {i + 1}
                  </span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
          <button
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-40"
            disabled={live || !!busy}
            onClick={onClose}
            title={live ? 'Stop the capture first' : busy ? 'Saving…' : 'Close'}
            type="button">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* 1 · Choose a window */}
          {phase === 'intro' && (
            <div className="mx-auto flex max-w-xl flex-col gap-6 px-6 py-12">
              {recoverable.map(s => (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3" key={s.id}>
                  <History className="h-5 w-5 flex-shrink-0 text-amber-700" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium text-amber-900">Unsaved capture from {new Date(s.startedAt).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}</p>
                    <p className="text-[12px] tabular-nums text-amber-800">
                      {s.rows.toLocaleString()} px · about {pagesFor(s.rows, s.width, 'letter')} pages{s.parts.length ? ` · ${s.parts.length} part${s.parts.length === 1 ? '' : 's'} already in Drive` : ''}
                    </p>
                  </div>
                  <button className={primary} disabled={!!busy} onClick={() => void recover(s)} type="button">
                    {busy === 'recover' ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />} Recover
                  </button>
                  <button className={`${btn} ${discarding === s.id ? 'bg-red-600 text-white hover:bg-red-700' : 'text-amber-900 hover:bg-amber-100'}`} onClick={() => void discard(s)} type="button">
                    <Trash2 className="h-4 w-4" /> {discarding === s.id ? 'Discard for good?' : 'Discard'}
                  </button>
                </div>
              ))}
              <div>
                <h3 className="font-[Georgia,'Times_New_Roman',serif] text-[28px] leading-tight tracking-[-0.02em] text-stone-900">Turn a long scrolling window into one PDF</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-stone-500">
                  For chat threads, reports and apps that won&rsquo;t print properly. Nothing to install. Long captures are safe: a part is saved to Google Drive every 15 minutes while you keep scrolling, and if the page closes or crashes, you can recover it here.
                </p>
              </div>
              <ol className="space-y-3 text-[13.5px] text-stone-600">
                <li className="flex gap-3">
                  <MonitorUp className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Share the window that has the content.
                </li>
                <li className="flex gap-3">
                  <Crop className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Draw a box around just the part that scrolls, leaving out toolbars and headers.
                </li>
                <li className="flex gap-3">
                  <ArrowDownToLine className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Scroll down in that window at a steady pace. A small floating panel shows progress. If you scroll too fast it catches up by itself, and it never stops.
                </li>
                <li className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Stop, and it&rsquo;s saved to Drive as one PDF, in a folder of its own, with page breaks between lines.
                </li>
              </ol>
              {supported ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button className={primary} onClick={() => void chooseWindow()} type="button">
                    <MonitorUp className="h-4 w-4" /> Choose a window
                  </button>
                  {onOpenLibrary && (
                    <button className={secondary} onClick={onOpenLibrary} type="button">
                      <FolderOpen className="h-4 w-4" /> Saved captures
                    </button>
                  )}
                </div>
              ) : (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800">This browser can&rsquo;t share other windows. Use Chrome or Edge on a computer.</p>
              )}
              {!pipSupported && supported && (
                <p className="text-[12px] text-stone-500">Your browser can&rsquo;t float the controls over other apps. Keep this window visible beside the one you scroll.</p>
              )}
            </div>
          )}

          {/* 2 · Mark the area, 3 · Scroll */}
          {(phase === 'select' || live) && (
            <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="min-w-0">
                <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-xl bg-stone-900 ring-1 ring-black/10">
                  <video className="block max-h-[62vh] max-w-full" muted playsInline ref={videoRef} />
                  <div
                    className={`absolute inset-0 ${phase === 'select' ? 'cursor-crosshair' : 'pointer-events-none'}`}
                    onPointerDown={phase === 'select' ? onDown : undefined}
                    onPointerMove={phase === 'select' ? onMove : undefined}
                    onPointerUp={phase === 'select' ? onUp : undefined}>
                    {box && (
                      <div
                        className="absolute rounded-[2px] border-2 border-[#9fb592]"
                        style={{left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, boxShadow: '0 0 0 9999px rgba(12,10,9,0.55)'}}
                      />
                    )}
                  </div>
                </div>
                {phase === 'select' && <p className="mt-3 text-center text-[12px] text-stone-500">Drag on the preview to draw a box. Draw again to redo it.</p>}
              </div>

              <aside className="flex flex-col gap-4">
                {phase === 'select' ? (
                  <>
                    <div>
                      <h3 className="text-[14px] font-medium text-stone-900">Mark the scrolling area</h3>
                      <p className="mt-1 text-[13px] leading-relaxed text-stone-500">Keep the box inside the text. Fixed headers or footers in the box will repeat on every page.</p>
                    </div>
                    <button className={secondary} onClick={() => setBox({x: 0, y: 0, w: 1, h: 1})} type="button">
                      Use the whole window
                    </button>
                    <label className="flex cursor-pointer items-start gap-2 text-[13px] text-stone-700">
                      <input checked={autoDrive} className="mt-0.5 h-4 w-4 accent-[#405b43]" onChange={e => changeAutoDrive(e.target.checked)} type="checkbox" />
                      <span>
                        Save to Google Drive as I go
                        <span className="block text-[12px] text-stone-500">A part every 15 minutes, and the whole capture when it ends, even if it stops because of a problem. Folder: {DRIVE_FOLDER}</span>
                      </span>
                    </label>
                    {folderSupported() && (
                      <div className="flex flex-col gap-1.5">
                        <label className="flex cursor-pointer items-start gap-2 text-[13px] text-stone-700">
                          <input checked={!!folder} className="mt-0.5 h-4 w-4 accent-[#405b43]" onChange={e => void changeLocal(e.target.checked)} type="checkbox" />
                          <span>
                            Save to a folder on this computer
                            <span className="block text-[12px] text-stone-500">
                              {folder ? `Folder: ${folder.name}. Used for every capture until you uncheck this.` : 'You pick the folder once; it stays the default until you uncheck this.'}
                            </span>
                          </span>
                        </label>
                        {folder && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-[12px]">
                            <button className="text-[#405b43] hover:underline" onClick={() => void pickFolder()} type="button">
                              Change folder
                            </button>
                            {!folderOk && (
                              <button className="text-amber-700 hover:underline" onClick={() => void allowFolder()} type="button">
                                Allow saving to {folder.name}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <button className={primary} disabled={!box} onClick={() => void startCapture()} type="button">
                      <Play className="h-4 w-4" /> Start capturing
                    </button>
                    <button className="text-[12px] text-stone-500 hover:text-stone-800" onClick={resetAll} type="button">
                      Choose a different window
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${phase === 'capturing' ? 'bg-[#c2410c]' : 'bg-stone-300'}`} />
                      <h3 className="text-[14px] font-medium text-stone-900">{phase === 'capturing' ? 'Capturing' : 'Paused'}</h3>
                    </div>
                    <p className="text-[13px] leading-relaxed text-stone-500">
                      {pipOpen ? 'Switch to the other window and scroll down. The floating panel has the same controls.' : 'Switch to the other window and scroll down, then come back here to stop.'}
                    </p>
                    <dl className="grid grid-cols-2 gap-3 text-[12px]">
                      <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                        <dt className="text-stone-500">Captured</dt>
                        <dd className="mt-1 text-[18px] tabular-nums text-stone-900">{height.toLocaleString()} px</dd>
                      </div>
                      <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                        <dt className="text-stone-500">Letter pages</dt>
                        <dd className="mt-1 text-[18px] tabular-nums text-stone-900">{pages}</dd>
                      </div>
                    </dl>
                    {partNote && <p className="text-[12px] text-stone-600">{partNote}</p>}
                    {skips > 0 && (
                      <p className="text-[12px] text-stone-500">
                        Skipped ahead {skips} time{skips === 1 ? '' : 's'} after a fast scroll. Dashed lines in the PDF mark where.
                      </p>
                    )}
                    <p className="min-h-[18px] text-[12px] text-amber-700">{warn}</p>
                    <canvas className="h-48 w-full rounded-lg border border-stone-200 bg-white" height={384} ref={previewRef} width={480} />
                    <div className="flex gap-2">
                      <button className={`${secondary} flex-1`} onClick={togglePause} type="button">
                        {phase === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                        {phase === 'paused' ? 'Resume' : 'Pause'}
                      </button>
                      <button className={`${primary} flex-[1.4]`} onClick={() => finish()} type="button">
                        <Square className="h-3.5 w-3.5" /> Stop and save
                      </button>
                    </div>
                  </>
                )}
              </aside>
            </div>
          )}

          {/* 4 · Save */}
          {phase === 'done' && (
            <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="min-w-0 rounded-xl border border-stone-200 bg-white p-4">
                <div className="mx-auto max-w-[620px] overflow-hidden rounded-[4px] ring-1 ring-black/[0.06]">
                  {!sealed ? (
                    <p className="flex items-center justify-center gap-2 py-16 text-[13px] text-stone-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Finishing up…
                    </p>
                  ) : (
                    doneUrls.map(u => <img alt="" className="block h-auto w-full" key={u} loading="lazy" src={u} />)
                  )}
                </div>
              </div>
              <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
                <div>
                  <h3 className="text-[14px] font-medium text-stone-900">Save the capture</h3>
                  <p className="mt-1 text-[13px] tabular-nums text-stone-500">
                    {height.toLocaleString()} px tall · {pages} page{pages === 1 ? '' : 's'}
                  </p>
                </div>
                {stopReason && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    {stopReason} {stopReason.startsWith('Recovered') ? '' : 'Everything up to that point is kept.'}
                  </p>
                )}
                {autoStatus === 'saving' && (
                  <p className="flex items-center gap-2 text-[13px] text-stone-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> {busy === 'local' && folder ? `Saving to ${folder.name}…` : 'Saving to Google Drive…'} {progress > 0 ? `${Math.round(progress * 100)}%` : ''}
                  </p>
                )}
                {localSaved && folder && (
                  <p className="flex items-start gap-2 text-[13px] text-stone-600">
                    <HardDrive className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#405b43]" />
                    <span>
                      Saved on this computer: {folder.name} / {localSaved}
                    </span>
                  </p>
                )}
                {localFailed && folder && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    The browser needs your OK to save in {folder.name}. Click &ldquo;Save PDF to {folder.name}&rdquo; below.
                  </p>
                )}
                {autoStatus === 'driveFailed' && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    Couldn&rsquo;t reach Google Drive. The PDF is in your folder; try &ldquo;Save PDF to Google Drive&rdquo; again below.
                  </p>
                )}
                {autoStatus === 'downloaded' && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    Couldn&rsquo;t save it {autoDrive ? 'to Google Drive' : `to ${folder?.name || 'your folder'}`}, so the PDF was downloaded to this computer instead (your Downloads folder).
                  </p>
                )}
                {autoStatus === 'failed' && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] leading-relaxed text-red-700">
                    Couldn&rsquo;t save it automatically. It&rsquo;s still kept in this browser: use the buttons below, or reopen Scroll capture later to recover it.
                  </p>
                )}
                <label className="flex flex-col gap-1 text-[12px] text-stone-500">
                  Name
                  <input className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-[13px] text-stone-800 outline-none focus:border-[#7d9b70]" onChange={e => setName(e.target.value)} value={name} />
                </label>
                <label className="flex flex-col gap-1 text-[12px] text-stone-500">
                  Pages
                  <select className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-[13px] text-stone-800 outline-none focus:border-[#7d9b70]" onChange={e => setSize(e.target.value as PageSize)} value={size}>
                    {(Object.keys(PAGES) as PageSize[]).map(k => (
                      <option key={k} value={k}>
                        {PAGES[k].label}
                      </option>
                    ))}
                  </select>
                </label>
                <button className={primary} disabled={!!busy || !sealed} onClick={() => void downloadPdf()} type="button">
                  {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download PDF
                </button>
                {folder && (
                  <button className={secondary} disabled={!!busy || !sealed} onClick={() => void saveToFolder()} type="button">
                    {busy === 'local' ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />} Save PDF to {folder.name}
                  </button>
                )}
                <button className={secondary} disabled={!!busy || !sealed} onClick={() => void saveToDrive()} type="button">
                  {busy === 'drive' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />} Save PDF to Google Drive
                </button>
                {sealed && height <= 16000 && (
                  <button className={secondary} disabled={!!busy} onClick={() => void downloadPng()} type="button">
                    {busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download as one image
                  </button>
                )}
                {busy && progress > 0 && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-stone-200">
                    <div className="h-full rounded-full transition-[width] duration-200" style={{width: `${Math.round(progress * 100)}%`, background: GREEN}} />
                  </div>
                )}
                {driveLink && (
                  <a className="flex items-center gap-2 text-[13px] text-[#405b43] hover:underline" href={driveLink} rel="noopener noreferrer" target="_blank">
                    <ExternalLink className="h-4 w-4" /> Saved in Drive, in its own folder
                  </a>
                )}
                {onOpenLibrary && (
                  <button className="flex items-center gap-2 self-start text-[13px] text-stone-600 hover:text-stone-900" disabled={!!busy} onClick={onOpenLibrary} type="button">
                    <FolderOpen className="h-4 w-4" /> All saved captures
                  </button>
                )}
                <button className="flex items-center gap-2 self-start text-[12px] text-stone-500 hover:text-stone-800" disabled={!!busy} onClick={resetAll} type="button">
                  <RotateCcw className="h-3.5 w-3.5" /> New capture
                </button>
              </aside>
            </div>
          )}

          {error && <p className="mx-6 mb-6 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
