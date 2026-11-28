// Pure pixel logic for the scroll capture tool: finding how far the content scrolled
// between two frames, and where a page can be cut without slicing through text.
// No DOM here, so it can be tested on its own.

export interface Gray {
  data: Uint8Array;
  w: number;
  h: number;
}

export type MatchKind = 'same' | 'down' | 'up' | 'lost' | 'blank';
export interface Match {
  kind: MatchKind;
  /** Rows of new content revealed at the bottom (only for 'down'). */
  delta: number;
  mad: number;
}

/** Above this mean difference (0–255) two bands are not the same content. */
const MAX_MAD = 10;
/** A band needs at least this much contrast (std dev of luma) to be worth matching. */
const MIN_TEXTURE = 6;
const GOOD_TEXTURE = 18;
/** Bands that differ more than this are no contender for a match (lets the search skip them early). */
const CONTENDER = 24;

/** RGBA pixels to luma, dropping `ignoreRight` columns (a scrollbar moves against the content). */
export function toGray(rgba: Uint8ClampedArray, width: number, height: number, ignoreRight = 0): Gray {
  const w = Math.max(8, width - Math.max(0, ignoreRight));
  const data = new Uint8Array(w * height);
  for (let y = 0; y < height; y++) {
    let s = y * width * 4;
    const d = y * w;
    for (let x = 0; x < w; x++, s += 4) data[d + x] = (rgba[s] * 77 + rgba[s + 1] * 150 + rgba[s + 2] * 29) >> 8;
  }
  return {data, w, h: height};
}

/** Mean absolute difference between `rows` rows of `a` at `ay` and of `b` at `by`, sampled every `step` px.
 *  Gives up (Infinity) as soon as it can no longer beat `limit`. */
export function bandMad(a: Gray, ay: number, b: Gray, by: number, rows: number, step: number, limit = Infinity): number {
  const w = a.w;
  const samples = Math.ceil(rows / step) * Math.ceil(w / step);
  const cap = limit * samples;
  let sum = 0;
  for (let r = 0; r < rows; r += step) {
    const pa = (ay + r) * w;
    const pb = (by + r) * w;
    for (let x = 0; x < w; x += step) {
      const d = a.data[pa + x] - b.data[pb + x];
      sum += d < 0 ? -d : d;
    }
    if (sum > cap) return Infinity;
  }
  return sum / samples;
}

/** How much detail a band has (std dev of luma). Blank paper ≈ 0, a line of text ≫ 10. */
export function bandTexture(g: Gray, y: number, rows: number, step = 2): number {
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let r = 0; r < rows; r += step) {
    const p = (y + r) * g.w;
    for (let x = 0; x < g.w; x += step) {
      const v = g.data[p + x];
      sum += v;
      sq += v * v;
      n++;
    }
  }
  const mean = sum / n;
  return Math.sqrt(Math.max(0, sq / n - mean * mean));
}

/** A row this close (mean difference) is the same line. Loose enough for text redrawn a little differently. */
const ROW_OK = 8;

/** Rows of a frame with real detail (text, rules, pictures), every other row. Blank rows match anything, so they prove nothing. */
function detailRows(g: Gray): number[] {
  const out: number[] = [];
  for (let y = 0; y < g.h; y += 2) if (bandTexture(g, y, 1, 4) >= MIN_TEXTURE) out.push(y);
  return out;
}

/** Does this view show anything at all (a few rows of text or lines), or only blank paper? */
export function hasDetail(g: Gray, need = 3): boolean {
  let found = 0;
  for (let y = 0; y < g.h; y += 3) if (bandTexture(g, y, 1, 4) >= MIN_TEXTURE && ++found >= need) return true;
  return false;
}

/** Rows at the top and bottom of the view that stay put while the content scrolls by `delta` rows: a window edge,
 *  a status bar, a toolbar or a fixed header inside the box. They belong to the window, not the document, so they
 *  must never be added to the capture. */
export function fixedEdges(prev: Gray, curr: Gray, delta: number): {top: number; bottom: number} {
  const h = prev.h;
  const max = Math.min(Math.floor(h * 0.25), 200);
  // A row is fixed if it's the same in place, and the content that scrolled past it looks different. Blank rows say
  // nothing either way, so they're passed over. The scan stops at the first row that changed: the document itself.
  const scan = (row: (k: number) => number, moved: (y: number) => number) => {
    let fixed = 0;
    for (let k = 0; k < max; k++) {
      const y = row(k);
      if (bandMad(prev, y, curr, y, 1, 2) > 2) break;
      const m = moved(y);
      if (m < 0) break;
      if (m > 4) fixed = k + 1;
    }
    return fixed;
  };
  return {
    // Scrolling down: what prev had at row y is at row y - delta in curr
    bottom: scan(k => h - 1 - k, y => (y - delta >= 0 ? bandMad(prev, y, curr, y - delta, 1, 2) : -1)),
    // ...and what curr shows at row y came from row y + delta of prev
    top: scan(k => k, y => (y + delta < h ? bandMad(prev, y + delta, curr, y, 1, 2) : -1)),
  };
}

/** The first row with anything on it (-1 for blank paper). */
export function firstDetailRow(g: Gray): number {
  for (let y = 0; y < g.h; y++) if (bandTexture(g, y, 1, 2) >= MIN_TEXTURE / 2) return y;
  return -1;
}

/** The last row with anything on it (-1 for blank paper). */
export function lastDetailRow(g: Gray): number {
  for (let y = g.h - 1; y >= 0; y--) if (bandTexture(g, y, 1, 2) >= MIN_TEXTURE / 2) return y;
  return -1;
}

/** The view without `top` rows above and `bottom` rows below (no copy). */
export function innerView(g: Gray, top: number, bottom: number): Gray {
  if (!top && !bottom) return g;
  return {w: g.w, h: g.h - top - bottom, data: g.data.subarray(top * g.w, (g.h - bottom) * g.w)};
}
/** Share of rows allowed to disagree: a header that stays put, a row lit up under the pointer, a caret, an animation. */
const MAX_BAD = 0.35;

/** The sturdier search for a downward scroll, for when the quick one finds nothing. At every possible scroll distance
 *  it compares all the detailed rows the two frames would share, and lets some of them disagree.
 *  Returns the distance (0 or 1 = nothing moved), or -1 when no distance fits, or more than one does. */
export function matchOverlap(prev: Gray, curr: Gray): {delta: number; mad: number} {
  const h = prev.h;
  const none = {delta: -1, mad: Infinity};
  if (curr.h !== h || curr.w !== prev.w) return none;
  const rowsP = detailRows(prev);
  const fits: {d: number; score: number; mad: number}[] = [];
  let first = 0;
  for (let d = 0; d < h - 8; d++) {
    while (first < rowsP.length && rowsP[first] < d) first++;
    const n = rowsP.length - first;
    if (n < 4) break; // too little left in common to be sure of anything
    const differs = (i: number) => bandMad(prev, rowsP[i], curr, rowsP[i] - d, 1, 4) > ROW_OK;
    // A quick look at 16 rows spread over the overlap rules out almost every wrong distance
    let probeBad = 0;
    for (let j = 0; j < 16; j++) if (differs(first + Math.floor((j * n) / 16))) probeBad++;
    if (probeBad > 8) continue;
    const allowed = Math.floor(n * MAX_BAD);
    let bad = 0;
    let sum = 0;
    for (let i = first; i < rowsP.length && bad <= allowed; i++) {
      const m = bandMad(prev, rowsP[i], curr, rowsP[i] - d, 1, 4);
      if (m > ROW_OK) bad++;
      else sum += m;
    }
    if (bad > allowed) continue;
    const mad = sum / (n - bad);
    fits.push({d, score: (bad / n) * 10 + mad, mad});
  }
  if (!fits.length) return none;
  const best = fits.reduce((a, b) => (b.score < a.score ? b : a));
  // Two different distances that both fit: repeating content, and a guess could skip or repeat lines
  if (fits.some(f => Math.abs(f.d - best.d) > 3 && f.score < best.score + 1)) return none;
  return {delta: best.d, mad: best.mad};
}

/** Where did the content of `prev` go in `curr`? Both frames must be the same size.
 *  `noise`: the usual difference of a true match for this window (about 0 for a normal, lossless screen capture).
 *  When known, a match must come close to it, so a look-alike row elsewhere can never pass for the real one.
 *  `thorough`: when the quick search finds nothing, try the slower, sturdier one before giving up. */
export function matchFrames(prev: Gray, curr: Gray, noise?: number, thorough = true): Match {
  const h = prev.h;
  if (curr.h !== h || curr.w !== prev.w) return {kind: 'lost', delta: 0, mad: Infinity};

  // Nothing moved (or only a caret blinked)
  const whole = bandMad(prev, 0, curr, 0, h, 4);
  if (whole < 0.8) return {kind: 'same', delta: 0, mad: whole};

  const band = Math.max(12, Math.min(64, Math.round(h * 0.12)));
  const margin = Math.min(16, Math.floor(h * 0.04));

  // Find the band of prev with real detail nearest to `from`, walking towards `to`. A blank band would match anywhere.
  const pickTemplate = (from: number, to: number) => {
    let t = -1;
    let texture = 0;
    const dir = to >= from ? 4 : -4;
    for (let y = from; dir > 0 ? y <= to : y >= to; y += dir) {
      const tx = bandTexture(prev, y, band);
      if (tx > texture) {
        texture = tx;
        t = y;
      }
      if (texture >= GOOD_TEXTURE) break;
    }
    return {t, texture};
  };

  // Best position of prev's band at `t` inside curr, over the rows `ys` (coarse pass, then refined).
  // The best spot must also clearly beat every other spot: lists and chats repeat rows that differ only
  // by a number or a name, and guessing between near-equal spots would silently skip or repeat content.
  const locate = (t: number, ys: Iterable<number>, limit: number) => {
    const scores: [number, number][] = [];
    let bestY = -1;
    let best = Infinity;
    for (const y of ys) {
      const m = bandMad(prev, t, curr, y, band, 3, CONTENDER);
      scores.push([y, m]);
      if (m < best) {
        best = m;
        bestY = y;
      }
    }
    const cap = noise === undefined ? limit : Math.min(limit, Math.max(0.3, noise * 4 + 0.3));
    if (bestY < 0 || best > cap) return {y: -1, mad: best};
    let runnerUp = Infinity;
    for (const [y, m] of scores) if (Math.abs(y - bestY) > 3 && m < runnerUp) runnerUp = m;
    // Ambiguous: don’t guess. An exact match only needs any visible gap to the next best spot.
    if (best < 0.15 ? runnerUp < 0.25 : runnerUp < best * 2.5 + 0.75) return {y: -1, mad: best};
    const coarse = bestY;
    best = Infinity;
    for (let y = Math.max(0, coarse - 3); y <= Math.min(h - band, coarse + 3); y++) {
      const m = bandMad(prev, t, curr, y, band, 1, best);
      if (m < best) {
        best = m;
        bestY = y;
      }
    }
    return best <= limit ? {y: bestY, mad: best} : {y: -1, mad: best};
  };

  // The rows that both frames share must agree too (close to exactly, like the match itself)
  const overlapAgrees = (shift: number, mad: number) => {
    const overlap = h - Math.abs(shift);
    if (overlap < 8) return true;
    const v = shift >= 0 ? bandMad(prev, shift, curr, 0, overlap, 3) : bandMad(prev, 0, curr, -shift, overlap, 3);
    return v <= Math.min(MAX_MAD, Math.max(2, mad * 3 + 1));
  };

  const rows = function* (from: number, to: number) {
    for (let y = from; from >= to ? y >= to : y <= to; y += from >= to ? -1 : 1) yield y;
  };

  // Scrolling down (the usual case): a band of prev, as low as possible, shows up higher in curr.
  // The whole frame is searched: at the end of a page the last lines sit near the top with blank paper below.
  // (A band with only a line or two of small print is too faint here; the sturdier search below handles it.)
  const low = pickTemplate(h - margin - band, 0);
  let downMad = Infinity;
  let still = false; // the band didn't move; but it may be part of the window (a status bar), not the document
  if (low.t >= 0 && low.texture >= MIN_TEXTURE) {
    // Screen captures are lossless, so a real match is close to exact
    const limit = Math.min(MAX_MAD, Math.max(1.5, low.texture * 0.15));
    const down = locate(low.t, rows(low.t, 0), limit);
    downMad = down.mad;
    if (down.y >= 0) {
      const delta = low.t - down.y;
      if (delta < 2) still = true;
      else if (overlapAgrees(delta, down.mad)) return {kind: 'down', delta, mad: down.mad};
    }
  }

  // Scrolling back up: a band near the top of prev shows up lower in curr. Nothing new to keep.
  const high = pickTemplate(margin, Math.floor(h * 0.6));
  if (high.t >= 0 && high.texture >= MIN_TEXTURE) {
    const up = locate(high.t, rows(high.t + 1, h - band), Math.min(MAX_MAD, Math.max(1.5, high.texture * 0.15)));
    if (up.y >= 0 && overlapAgrees(high.t - up.y, up.mad)) return {kind: 'up', delta: high.t - up.y, mad: up.mad};
  }
  if (thorough) {
    const o = matchOverlap(prev, curr);
    if (o.delta >= 0) return o.delta < 2 ? {kind: 'same', delta: 0, mad: o.mad} : {kind: 'down', delta: o.delta, mad: o.mad};
  }
  if (still) return {kind: 'same', delta: 0, mad: downMad};
  if (!hasDetail(prev)) return {kind: 'blank', delta: 0, mad: Infinity}; // prev is blank paper: nothing to measure by
  return {kind: 'lost', delta: 0, mad: downMad};
}

/** Which row of an RGBA block is the best place to cut a page: the emptiest row, as close to the bottom as possible.
 *  Returns a row index within the block. */
export function bestBreakRow(rgba: Uint8ClampedArray, width: number, rows: number, ignoreRight = 0): number {
  const w = Math.max(8, width - ignoreRight);
  let bestRow = rows - 1;
  let bestScore = Infinity;
  for (let r = rows - 1; r >= 0; r--) {
    const base = r * width * 4;
    let sum = 0;
    let sq = 0;
    let n = 0;
    for (let x = 0; x < w; x += 2) {
      const i = base + x * 4;
      const v = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
      sum += v;
      sq += v * v;
      n++;
    }
    const mean = sum / n;
    const score = sq / n - mean * mean;
    // Strictly lower only, so ties keep the lower (later) row and pages stay as full as possible
    if (score < bestScore - 0.5) {
      bestScore = score;
      bestRow = r;
      if (score < 0.5) break;
    }
  }
  return bestRow;
}
