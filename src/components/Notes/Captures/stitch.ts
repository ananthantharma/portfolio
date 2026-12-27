// The heart of Scroll capture: looks at the shared window many times a second, finds how far its content moved since
// the last look (src/lib/scrollStitch.ts) and adds the new rows to the strip.
import {canvasOf} from '@/lib/scrollCaptureStore';
import {firstDetailRow, fixedEdges, type Gray, hasDetail, innerView, lastDetailRow, matchFrames, toGray} from '@/lib/scrollStitch';

import {FAIL_LIMIT_MS, GRAB_TIMEOUT_MS, HISTORY, JUMP_MS, type Live, RESIZE_GRACE_MS} from './live';

interface Hooks {
  /** Everything that happens by the clock beside the capturing */
  background: (now: number) => void;
  finish: (how: {early: boolean; reason: string}) => void;
  /** Rows were added, or a place was marked where some may be missing */
  grown: () => void;
  video: () => HTMLVideoElement | null;
  /** Shown for a moment, or until the next one with `isHeld` */
  warn: (text: string, isHeld?: boolean) => void;
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
/** A line down the right side is left out of the matching: a scrollbar moves against the content. */
const grayOf = (img: ImageData, w: number, h: number) => toGray(img.data, w, h, w > 200 ? 24 : 0);

export function makeStitcher(live: Live, on: Hooks) {
  /** One frame: cropped out of the shared window. */
  const grab = async () => {
    let source: CanvasImageSource | null = null;
    let bitmap: ImageBitmap | null = null;
    let w = 0;
    let h = 0;
    try {
      if (live.grabber) {
        bitmap = await live.grabber.grabFrame();
        source = bitmap;
        w = bitmap.width;
        h = bitmap.height;
      }
    } catch {
      bitmap = null;
    }
    if (!source) {
      const v = on.video();
      if (!v || !v.videoWidth) return null;
      source = v;
      w = v.videoWidth;
      h = v.videoHeight;
    }
    try {
      const size = live.frameSize;
      if (!live.crop) {
        // First frame: turn the box into this frame's pixels (sharp on high-DPI screens)
        const f = live.frac;
        const crop = {h: Math.round(f.h * h), w: Math.round(f.w * w), x: Math.round(f.x * w), y: Math.round(f.y * h)};
        crop.w = Math.min(crop.w, w - crop.x);
        crop.h = Math.min(crop.h, h - crop.y);
        live.crop = crop;
        live.frameSize = {h, w};
        live.work = canvasOf(crop.w, crop.h);
      } else if (Math.abs(w - size.w) > 2 || Math.abs(h - size.h) > 2) return 'resized' as const;
      const {crop} = live;
      const ctx = live.work!.getContext('2d', {willReadFrequently: true})!;
      ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      return ctx.getImageData(0, 0, crop.w, crop.h);
    } finally {
      bitmap?.close();
    }
  };

  /** This view is now the newest part of the strip: match the next frame against it, and remember it for catching up. */
  const keep = (gray: Gray) => {
    live.prev = gray;
    live.sawBlank = false;
    const {history, strip} = live;
    if (!strip) return;
    const last = history[history.length - 1];
    const top = strip.total - (gray.h - live.edges.cut);
    if (!last || top - last.top >= gray.h / 2) {
      history.push({gray, top});
      if (history.length > HISTORY) history.shift();
    }
  };

  /** Add rows [from, h - fixed bottom) of the view just grabbed, so the strip now ends where the window's edge begins. */
  const addView = (from: number) => {
    const {edges} = live;
    const end = live.crop!.h - edges.bottom;
    if (end > from) live.strip!.append(live.work!, from, end - from);
    edges.cut = edges.bottom;
  };

  const failing = (now: number, message: string) => {
    const {timers} = live;
    if (!timers.failingSince) timers.failingSince = now;
    const left = Math.ceil((FAIL_LIMIT_MS - (now - timers.failingSince)) / 1000);
    if (left <= 0) return on.finish({early: true, reason: 'The shared window stopped sending pictures.'});
    on.warn(`${message} The capture stops and saves in ${left}s if it doesn’t come back.`, true);
  };

  /** The first view goes in whole. */
  const begin = (first: ImageData) => {
    const crop = live.crop!;
    live.strip!.append(live.work!, 0, crop.h);
    keep(grayOf(first, crop.w, crop.h));
  };

  const tick = async () => {
    const now = Date.now();
    const {timers} = live;
    on.background(now);
    if (live.phase !== 'capturing') return;

    // A frame that never comes back must not freeze the loop
    if (timers.inflightSince) {
      if (now - timers.inflightSince < GRAB_TIMEOUT_MS) return;
      timers.gen++;
      timers.inflightSince = 0;
      return failing(now, 'The shared window isn’t answering.');
    }
    if (live.track?.muted) return failing(now, 'The shared window is minimized or hidden. Bring it back.');

    const {gen} = timers;
    timers.inflightSince = now;
    let img: Awaited<ReturnType<typeof grab>> = null;
    try {
      img = await grab();
    } catch {
      img = null;
    }
    if (gen !== timers.gen) return; // given up on while waiting
    timers.inflightSince = 0;
    if (live.phase !== 'capturing') return;

    const {prev, strip} = live;
    if (!strip || !prev) return;
    if (!img) return failing(now, 'Can’t read the shared window.');
    if (timers.failingSince) {
      timers.failingSince = 0;
      on.warn('Back. Carrying on.');
    }
    if (img === 'resized') {
      if (!timers.resizedSince) timers.resizedSince = now;
      const left = Math.ceil((RESIZE_GRACE_MS - (now - timers.resizedSince)) / 1000);
      if (left <= 0) return on.finish({early: true, reason: 'The shared window changed size.'});
      return on.warn(`The window changed size. Put it back, or the capture stops and saves in ${left}s.`, true);
    }
    if (timers.resizedSince) {
      timers.resizedSince = 0;
      on.warn('');
    }
    const crop = live.crop!;
    const gray = grayOf(img, crop.w, crop.h);
    const seen = live.noise;
    const noise = seen.length >= 5 ? median(seen) : undefined;
    // Match on the document only, leaving out the window's own edges once they're known
    const {edges} = live;
    const inside = (g: Gray) => innerView(g, edges.top, edges.bottom);
    const inner = inside(gray);
    const m = matchFrames(inside(prev), inner, noise);
    if (m.kind === 'down') {
      // Learn which edge rows stay put (median of the last few looks, so one odd frame can't change it)
      if (m.delta >= 4) {
        const f = fixedEdges(prev, gray, m.delta);
        edges.seen.push(f.bottom);
        edges.seenTop.push(f.top);
        if (edges.seen.length > 5) edges.seen.shift();
        if (edges.seenTop.length > 5) edges.seenTop.shift();
        edges.bottom = median(edges.seen);
        edges.top = median(edges.seenTop);
      }
      // Window edge found under rows already kept (the first view went in whole): take those rows back out
      if (edges.bottom > edges.cut && strip.trimEnd(edges.bottom - edges.cut, live.session?.savedThrough || 0)) edges.cut = edges.bottom;
      addView(crop.h - edges.cut - m.delta);
      seen.push(m.mad);
      if (seen.length > 20) seen.shift();
      keep(gray);
      if (timers.lostSince) on.warn('Back on track.');
      timers.lostSince = 0;
      return on.grown();
    }
    // Blank paper (the end of a page, the gap between pages): nothing to add or measure. Wait for the next lines.
    // Only the document counts here, not the window's own edges (a status bar would never look blank).
    if (!hasDetail(inner)) {
      live.sawBlank = true;
      return;
    }
    if (m.kind === 'blank') live.sawBlank = true; // the last kept view was blank paper itself
    if (m.kind !== 'lost' && m.kind !== 'blank' && !timers.lostSince) {
      if (m.kind === 'up') on.warn('Scrolling up. Nothing new to add.');
      return;
    }
    if (m.kind === 'same') return; // nothing changed since the last try
    // A fast scroll from the blank end of one page to the blank top of the next: the last view ends in blank paper and
    // this one starts with it, so the rows in between were blank paper too
    if (m.kind === 'lost') {
      const p = inside(prev);
      if (p.h - 1 - lastDetailRow(p) >= p.h / 4 && firstDetailRow(inner) >= inner.h / 4) live.sawBlank = true;
    }

    // New lines after blank paper: only blank space went by, so carry straight on, nothing missed.
    // The blank top of this view is more of the same paper (some of it already kept), so start just above the new lines.
    // Earlier views aren't consulted here: every page has the same page bar and footer, which would look like old content.
    if (live.sawBlank) {
      addView(Math.max(edges.top, edges.top + firstDetailRow(inner) - 32));
      keep(gray);
      live.oldView = null;
      timers.lostSince = 0;
      on.warn('');
      return on.grown();
    }

    // Lost the last view (a fast scroll, or a jump). Look for this view among earlier ones.
    const old = live.oldView;
    if (old && matchFrames(inside(old), inner, noise, false).kind === 'same') return; // still parked higher up
    live.oldView = null;
    const {history} = live;
    for (let i = history.length - 1; i >= 0; i--) {
      const r = matchFrames(inside(history[i].gray), inner, noise, i >= history.length - 2);
      if (r.kind === 'lost' || r.kind === 'blank') continue;
      // Row y of this view is row y + delta of the earlier one (an upward move comes back as a negative distance)
      const endRow = strip.total - history[i].top - (r.kind === 'same' ? 0 : r.delta); // where the strip ends, in this view
      if (endRow >= crop.h - edges.bottom) {
        // Content we already have: you scrolled back up. Wait for new lines.
        timers.lostSince = 0;
        live.oldView = gray;
        return on.warn('Scrolled back up. Carry on down when ready.');
      }
      // Further down than the last view, but lined up with an earlier one: no gap
      addView(Math.max(0, endRow));
      keep(gray);
      timers.lostSince = 0;
      on.warn('Back on track.');
      return on.grown();
    }

    // Nothing lines up. Give it a moment, then carry on from here instead of stopping.
    if (!timers.lostSince) timers.lostSince = now;
    if (now - timers.lostSince < JUMP_MS) return on.warn('Finding my place…', true);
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
    addView(edges.top);
    keep(gray);
    timers.lostSince = 0;
    live.skips++;
    on.warn(`Scrolled too fast at ${at.toLocaleString()} px. Kept going; a few lines there may be missing (dashed line).`);
    on.grown();
  };

  return {begin, grab, tick};
}
