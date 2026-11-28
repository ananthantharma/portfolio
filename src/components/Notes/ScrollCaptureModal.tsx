/* eslint-disable react/jsx-sort-props, react-memo/require-memo, react-memo/require-usememo */
'use client';

// Scroll capture: share another window, mark the scrolling area, scroll it normally,
// and get one clean PDF. The frames are stitched by finding how far the content moved
// (src/lib/scrollStitch.ts). A small floating window (Document Picture-in-Picture) keeps
// the controls on screen while you scroll the other app.
import {ArrowDownToLine, CheckCircle2, CloudUpload, Crop, ExternalLink, FolderOpen, Loader2, MonitorUp, Pause, Play, RotateCcw, Square, X} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {uploadToDrive} from '@/lib/driveTransfer';
import {bestBreakRow, type Gray, matchFrames, toGray} from '@/lib/scrollStitch';

const GREEN = '#405b43';
const TICK_MS = 120;
const TILE_H = 4000;
const DRIVE_FOLDER = 'Scroll captures';
const AUTO_KEY = 'SCROLL_CAPTURE_AUTO_DRIVE';
/** Frames in a row that can't be read before the capture counts as broken (~2 s). */
const MAX_FAILED_FRAMES = 16;
/** How long the shared window may stay a different size before the capture stops (ms). */
const RESIZE_GRACE = 5000;

type Phase = 'intro' | 'select' | 'capturing' | 'paused' | 'done';
type PageSize = 'letter' | 'a4' | 'long';
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ── The stitched strip, kept as a stack of tiles (one canvas can't be taller than ~16k px) ──
class TiledStrip {
  tiles: {canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; used: number}[] = [];
  total = 0;
  constructor(public width: number) {}

  append(src: CanvasImageSource, srcY: number, rows: number) {
    let left = rows;
    let y = srcY;
    while (left > 0) {
      let tile = this.tiles[this.tiles.length - 1];
      if (!tile || tile.used >= TILE_H) {
        const canvas = document.createElement('canvas');
        canvas.width = this.width;
        canvas.height = TILE_H;
        tile = {canvas, ctx: canvas.getContext('2d', {willReadFrequently: true})!, used: 0};
        this.tiles.push(tile);
      }
      const n = Math.min(left, TILE_H - tile.used);
      tile.ctx.drawImage(src, 0, y, this.width, n, 0, tile.used, this.width, n);
      tile.used += n;
      this.total += n;
      y += n;
      left -= n;
    }
  }

  /** Copy strip rows [y, y + rows) onto ctx at dy. */
  draw(ctx: CanvasRenderingContext2D, y: number, rows: number, dy = 0, scale = 1) {
    let start = 0;
    for (const t of this.tiles) {
      const end = start + t.used;
      const a = Math.max(y, start);
      const b = Math.min(y + rows, end);
      if (b > a) ctx.drawImage(t.canvas, 0, a - start, this.width, b - a, 0, (dy + a - y) * scale, this.width * scale, (b - a) * scale);
      start = end;
      if (start >= y + rows) break;
    }
  }
}

// ── PDF building ──
const PAGES: Record<PageSize, {w: number; h: number; label: string}> = {
  letter: {w: 612, h: 792, label: 'Letter pages'},
  a4: {w: 595.28, h: 841.89, label: 'A4 pages'},
  long: {w: 612, h: 14400, label: 'One long page'},
};
const MARGIN = 24;

function pagePlan(strip: TiledStrip, size: PageSize) {
  const p = PAGES[size];
  const contentW = p.w - MARGIN * 2;
  const pxPerPt = strip.width / contentW;
  return {p, contentW, pxPerPt, target: Math.floor((p.h - MARGIN * 2) * pxPerPt)};
}

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.max(1, h);
  return c;
}

async function buildPdf(strip: TiledStrip, size: PageSize, onProgress: (f: number) => void): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const {p, contentW, pxPerPt, target} = pagePlan(strip, size);
  const ignoreRight = strip.width > 200 ? 24 : 0;
  let cursor = 0;
  while (cursor < strip.total) {
    let rows = Math.min(target, strip.total - cursor);
    // Not the last page: cut in the emptiest row near the bottom, so no line of text is split
    if (cursor + rows < strip.total) {
      const radius = Math.min(Math.floor(target * 0.15), 200);
      const block = canvasOf(strip.width, radius);
      const bctx = block.getContext('2d', {willReadFrequently: true})!;
      strip.draw(bctx, cursor + rows - radius, radius);
      const row = bestBreakRow(bctx.getImageData(0, 0, strip.width, radius).data, strip.width, radius, ignoreRight);
      rows = rows - radius + Math.max(1, row);
    }
    const page = canvasOf(strip.width, rows);
    const pctx = page.getContext('2d')!;
    pctx.fillStyle = '#fff';
    pctx.fillRect(0, 0, page.width, page.height);
    strip.draw(pctx, cursor, rows);
    // PNG keeps text sharp (JPEG blurs the edges of letters)
    const blob: Blob = await new Promise((res, rej) => page.toBlob(b => (b ? res(b) : rej(new Error('Could not render a page'))), 'image/png'));
    const img = await pdf.embedPng(await blob.arrayBuffer());
    const drawH = rows / pxPerPt;
    const pageH = size === 'long' ? drawH + MARGIN * 2 : p.h;
    const pg = pdf.addPage([p.w, pageH]);
    pg.drawImage(img, {x: MARGIN, y: pageH - MARGIN - drawH, width: contentW, height: drawH});
    cursor += rows;
    onProgress(cursor / strip.total);
    await new Promise(r => setTimeout(r, 0));
  }
  return pdf.save();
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

// A timer in a worker keeps ticking at full speed while this tab sits behind the app you're scrolling
function makeTicker(onTick: () => void) {
  const url = URL.createObjectURL(new Blob(['let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'], {type: 'text/javascript'}));
  const w = new Worker(url);
  w.onmessage = onTick;
  return {
    start: (ms: number) => w.postMessage(ms),
    stop: () => w.postMessage(0),
    end: () => (w.terminate(), URL.revokeObjectURL(url)),
  };
}

interface ImageCaptureLike {
  grabFrame(): Promise<ImageBitmap>;
}

// ── Floating controls (Document Picture-in-Picture) ──
interface Pip {
  win: Window;
  status: HTMLElement;
  warn: HTMLElement;
  pause: HTMLButtonElement;
}
async function openPip(onPause: () => void, onStop: () => void, onClosed: () => void): Promise<Pip | null> {
  const dpip = (window as unknown as {documentPictureInPicture?: {requestWindow(o: {width: number; height: number}): Promise<Window>}}).documentPictureInPicture;
  if (!dpip) return null;
  try {
    const win = await dpip.requestWindow({width: 300, height: 136});
    const d = win.document;
    d.title = 'Scroll capture';
    d.body.style.cssText = 'margin:0;font:13px/1.4 Inter,-apple-system,"Segoe UI",sans-serif;background:#fbfaf7;color:#292d29;';
    d.body.innerHTML = `
      <div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="width:8px;height:8px;border-radius:50%;background:#c2410c"></span>
          <strong id="s" style="font-weight:500;font-variant-numeric:tabular-nums">Capturing</strong>
        </div>
        <div id="w" style="min-height:18px;font-size:12px;color:#a16207"></div>
        <div style="display:flex;gap:8px">
          <button id="p" style="flex:1;height:32px;border:1px solid #dcdfd3;border-radius:8px;background:#fff;color:#292d29;font:inherit;cursor:pointer">Pause</button>
          <button id="x" style="flex:1.4;height:32px;border:0;border-radius:8px;background:${GREEN};color:#fff;font:inherit;font-weight:500;cursor:pointer">Stop and save</button>
        </div>
      </div>`;
    const pause = d.getElementById('p') as HTMLButtonElement;
    pause.onclick = onPause;
    (d.getElementById('x') as HTMLButtonElement).onclick = onStop;
    win.addEventListener('pagehide', onClosed);
    return {win, status: d.getElementById('s')!, warn: d.getElementById('w')!, pause};
  } catch {
    return null;
  }
}

export default function ScrollCaptureModal({isOpen, onClose, onOpenLibrary}: {isOpen: boolean; onClose: () => void; onOpenLibrary?: () => void}) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [error, setError] = useState('');
  const [warn, setWarn] = useState('');
  const [box, setBox] = useState<Box | null>(null); // fractions of the video frame
  const [drag, setDrag] = useState<{x: number; y: number} | null>(null);
  const [height, setHeight] = useState(0);
  const [pipOpen, setPipOpen] = useState(false);
  const [size, setSize] = useState<PageSize>('letter');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'' | 'pdf' | 'drive' | 'png'>('');
  const [progress, setProgress] = useState(0);
  const [driveLink, setDriveLink] = useState('');
  // Save to Drive by itself when a capture ends, normally or because something went wrong
  const [autoDrive, setAutoDrive] = useState(true);
  const [autoStatus, setAutoStatus] = useState<'' | 'saving' | 'saved' | 'downloaded' | 'failed'>('');
  const [stopReason, setStopReason] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const grabberRef = useRef<ImageCaptureLike | null>(null);
  const tickerRef = useRef<ReturnType<typeof makeTicker> | null>(null);
  const pipRef = useRef<Pip | null>(null);
  const stripRef = useRef<TiledStrip | null>(null);
  const prevRef = useRef<Gray | null>(null);
  const fracRef = useRef<Box>({x: 0, y: 0, w: 1, h: 1}); // the box, as fractions of the frame
  const cropRef = useRef<Box | null>(null); // the box in the frame's own pixels, set from the first frame
  const frameSizeRef = useRef({w: 0, h: 0});
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const busyTickRef = useRef(false);
  const phaseRef = useRef<Phase>('intro');
  const warnTimer = useRef<ReturnType<typeof setTimeout>>();
  const failedFramesRef = useRef(0);
  const resizedSinceRef = useRef(0);
  const autoRanRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    try {
      setAutoDrive(localStorage.getItem(AUTO_KEY) !== '0');
    } catch {
      /* private mode: keep the default */
    }
  }, []);
  const changeAutoDrive = (on: boolean) => {
    setAutoDrive(on);
    try {
      localStorage.setItem(AUTO_KEY, on ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  const pipSupported = typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  // ── Clean-up ──
  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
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
    stripRef.current = null;
    prevRef.current = null;
    setBox(null);
    setHeight(0);
    setWarn('');
    setError('');
    setDriveLink('');
    setProgress(0);
    setAutoStatus('');
    setStopReason('');
    autoRanRef.current = false;
    failedFramesRef.current = 0;
    resizedSinceRef.current = 0;
    setPhase('intro');
  }, [closePip, stopStream, stopTicker]);

  useEffect(() => {
    if (!isOpen) resetAll();
  }, [isOpen, resetAll]);
  useEffect(() => () => resetAll(), [resetAll]);

  const flashWarn = useCallback((text: string) => {
    setWarn(text);
    if (pipRef.current) pipRef.current.warn.textContent = text;
    clearTimeout(warnTimer.current);
    if (text)
      warnTimer.current = setTimeout(() => {
        setWarn('');
        if (pipRef.current) pipRef.current.warn.textContent = '';
      }, 2500);
  }, []);

  // ── Live preview of the newest part of the strip ──
  const drawPreview = useCallback(() => {
    const strip = stripRef.current;
    const c = previewRef.current;
    if (!strip || !c) return;
    const scale = c.width / strip.width;
    const rows = Math.min(strip.total, Math.floor(c.height / scale));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    strip.draw(ctx, strip.total - rows, rows, 0, scale);
  }, []);

  const updateStatus = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    setHeight(strip.total);
    if (pipRef.current) {
      const pages = Math.max(1, Math.ceil(strip.total / pagePlan(strip, 'letter').target));
      pipRef.current.status.textContent = `${strip.total.toLocaleString()} px · about ${pages} page${pages === 1 ? '' : 's'}`;
    }
    drawPreview();
  }, [drawPreview]);

  // ── One frame: crop, compare with the last kept frame, keep only the new rows ──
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

  const tick = useCallback(async () => {
    if (busyTickRef.current || phaseRef.current !== 'capturing') return;
    busyTickRef.current = true;
    try {
      let img: Awaited<ReturnType<typeof grabCropped>> = null;
      try {
        img = await grabCropped();
      } catch {
        img = null;
      }
      const strip = stripRef.current;
      const prev = prevRef.current;
      if (!strip || !prev) return;
      if (!img) {
        // The shared window can't be read any more: stop and keep what we have
        if (++failedFramesRef.current >= MAX_FAILED_FRAMES) finishRef.current({early: true, reason: 'The shared window stopped sending pictures.'});
        return;
      }
      failedFramesRef.current = 0;
      if (img === 'resized') {
        const now = Date.now();
        if (!resizedSinceRef.current) resizedSinceRef.current = now;
        if (now - resizedSinceRef.current > RESIZE_GRACE) return finishRef.current({early: true, reason: 'The shared window changed size.'});
        return flashWarn('The window changed size. Put it back within a few seconds, or the capture stops and saves.');
      }
      resizedSinceRef.current = 0;
      const crop = cropRef.current!;
      const gray = toGray(img.data, crop.w, crop.h, crop.w > 200 ? 24 : 0);
      const m = matchFrames(prev, gray);
      if (m.kind === 'down') {
        strip.append(workRef.current!, crop.h - m.delta, m.delta);
        prevRef.current = gray;
        updateStatus();
      } else if (m.kind === 'lost') flashWarn('Lost my place. Scroll back up a little, then go slower.');
      else if (m.kind === 'up') flashWarn('Scrolling up. Nothing new to add.');
      // 'same' and 'blank': wait; the last kept frame stays the reference
    } finally {
      busyTickRef.current = false;
    }
  }, [flashWarn, grabCropped, updateStatus]);

  // ── Steps ──
  const finish = useCallback(
    (how: {early?: boolean; reason?: string} = {}) => {
      if (phaseRef.current !== 'capturing' && phaseRef.current !== 'paused') return;
      phaseRef.current = 'done';
      stopTicker();
      closePip();
      stopStream();
      setStopReason(how.reason || '');
      // A fresh name per capture, so captures never share a file name in Drive
      setName(`${stamp()}${how.early ? ' (stopped early)' : ''}`);
      setPhase('done');
    },
    [closePip, stopStream, stopTicker],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;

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
      const IC = (window as unknown as {ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike}).ImageCapture;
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
    const strip = new TiledStrip(crop.w);
    strip.append(workRef.current!, 0, crop.h);
    stripRef.current = strip;
    prevRef.current = toGray(first.data, crop.w, crop.h, crop.w > 200 ? 24 : 0);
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

  // ── Show the finished strip ──
  useEffect(() => {
    if (phase !== 'done' || !doneRef.current || !stripRef.current) return;
    const host = doneRef.current;
    host.innerHTML = '';
    for (const t of stripRef.current.tiles) {
      const c = canvasOf(t.canvas.width, t.used);
      c.getContext('2d')!.drawImage(t.canvas, 0, 0);
      c.style.cssText = 'display:block;width:100%;height:auto';
      host.appendChild(c);
    }
  }, [phase]);

  // Each save gets a folder of its own inside "Scroll captures", named like the file (date and time until renamed)
  const uploadCapture = async (pdf: Blob) => {
    const base = fileName('pdf').replace(/\.pdf$/, '');
    const res = await fetch('/api/scroll-captures', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: 'create', name: base})});
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.folder?.id) throw new Error(data.error || 'Could not make the capture folder');
    await uploadToDrive(new File([pdf], `${base}.pdf`, {type: 'application/pdf'}), {parentId: data.folder.id}, setProgress);
    return (data.folder.webViewLink as string) || `https://drive.google.com/drive/folders/${data.folder.id}`;
  };
  const fileName = (ext: string) => `${(name.trim() || stamp()).replace(/[\\/:*?"<>|]+/g, '-')}.${ext}`;
  const makePdf = async () => {
    const strip = stripRef.current!;
    const bytes = await buildPdf(strip, size, setProgress);
    return new Blob([bytes], {type: 'application/pdf'});
  };
  const downloadPdf = async () => {
    setBusy('pdf');
    setError('');
    try {
      saveBlob(await makePdf(), fileName('pdf'));
    } catch {
      setError('Could not build the PDF.');
    } finally {
      setBusy('');
      setProgress(0);
    }
  };
  const saveToDrive = async () => {
    setBusy('drive');
    setError('');
    try {
      const pdf = await makePdf();
      setProgress(0);
      setDriveLink(await uploadCapture(pdf));
      setAutoStatus('saved');
    } catch (e) {
      setError(e instanceof Error && e.message ? `Could not save to Google Drive: ${e.message}` : 'Could not save to Google Drive.');
    } finally {
      setBusy('');
      setProgress(0);
    }
  };
  // Runs once when a capture ends: Drive first; if Drive can't be reached, the file lands on this computer instead
  const autoSave = async () => {
    const strip = stripRef.current;
    if (!strip || !strip.total) return;
    setBusy('drive');
    setAutoStatus('saving');
    let pdf: Blob | null = null;
    try {
      pdf = await makePdf();
      setProgress(0);
      setDriveLink(await uploadCapture(pdf));
      setAutoStatus('saved');
    } catch {
      try {
        if (pdf) saveBlob(pdf, fileName('pdf'));
        else {
          const c = canvasOf(strip.width, Math.min(strip.total, 16000));
          strip.draw(c.getContext('2d')!, 0, c.height);
          const png: Blob | null = await new Promise(r => c.toBlob(r, 'image/png'));
          if (!png) throw new Error('no image');
          saveBlob(png, fileName('png'));
        }
        setAutoStatus('downloaded');
      } catch {
        setAutoStatus('failed');
      }
    } finally {
      setBusy('');
      setProgress(0);
    }
  };
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  useEffect(() => {
    if (phase !== 'done' || !autoDrive || autoRanRef.current) return;
    autoRanRef.current = true;
    void autoSaveRef.current();
  }, [autoDrive, phase]);

  // Leaving the page mid-capture (or mid-save) would lose the capture
  useEffect(() => {
    if (!(phase === 'capturing' || phase === 'paused' || busy)) return;
    const warnLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warnLeave);
    return () => window.removeEventListener('beforeunload', warnLeave);
  }, [busy, phase]);

  const downloadPng = async () => {
    const strip = stripRef.current!;
    setBusy('png');
    try {
      const c = canvasOf(strip.width, strip.total);
      strip.draw(c.getContext('2d')!, 0, strip.total);
      const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/png'));
      if (blob) saveBlob(blob, fileName('png'));
    } finally {
      setBusy('');
    }
  };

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
  const pages = strip ? Math.max(1, Math.ceil(strip.total / pagePlan(strip, size).target)) : 0;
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
              <div>
                <h3 className="font-[Georgia,'Times_New_Roman',serif] text-[28px] leading-tight tracking-[-0.02em] text-stone-900">Turn a long scrolling window into one PDF</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-stone-500">
                  For chat threads, reports and apps that won&rsquo;t print properly. Nothing to install. When a capture ends, or stops because of a problem, the PDF is saved to your Google Drive in &ldquo;{DRIVE_FOLDER}&rdquo;, each capture in a folder of its own.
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
                  <ArrowDownToLine className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Scroll down in that window at a steady pace. A small floating panel shows progress.
                </li>
                <li className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" /> Stop, and save it as a PDF with page breaks between lines.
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
            <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_260px]">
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
                        Save to Google Drive when it ends
                        <span className="block text-[12px] text-stone-500">Also if the capture stops because of a problem. Folder: {DRIVE_FOLDER}</span>
                      </span>
                    </label>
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
                <div className="mx-auto max-w-[620px] overflow-hidden rounded-[4px] ring-1 ring-black/[0.06]" ref={doneRef} />
              </div>
              <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
                <div>
                  <h3 className="text-[14px] font-medium text-stone-900">Save the capture</h3>
                  <p className="mt-1 text-[13px] tabular-nums text-stone-500">
                    {(strip?.total || 0).toLocaleString()} px tall · {pages} page{pages === 1 ? '' : 's'}
                  </p>
                </div>
                {stopReason && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    {stopReason} The capture stopped and everything up to that point is kept.
                  </p>
                )}
                {autoStatus === 'saving' && (
                  <p className="flex items-center gap-2 text-[13px] text-stone-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving to Google Drive…
                  </p>
                )}
                {autoStatus === 'downloaded' && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-800">
                    Couldn&rsquo;t reach Google Drive, so the file was downloaded to this computer instead. Try &ldquo;Save PDF to Google Drive&rdquo; again below.
                  </p>
                )}
                {autoStatus === 'failed' && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] leading-relaxed text-red-700">Couldn&rsquo;t save the capture automatically. Use the buttons below.</p>
                )}
                <label className="flex flex-col gap-1 text-[12px] text-stone-500">
                  File name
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
                <button className={primary} disabled={!!busy || !strip} onClick={() => void downloadPdf()} type="button">
                  {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />} Download PDF
                </button>
                <button className={secondary} disabled={!!busy || !strip} onClick={() => void saveToDrive()} type="button">
                  {busy === 'drive' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />} Save PDF to Google Drive
                </button>
                {strip && strip.total <= 16000 && (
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
                <button className="flex items-center gap-2 self-start text-[12px] text-stone-500 hover:text-stone-800" onClick={resetAll} type="button">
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
