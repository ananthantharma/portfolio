// One capture from choosing the window to the saved file. Every new capture gets one of these of its own.
import {captureDb, type SessionMeta, Strip} from '@/lib/scrollCaptureStore';

import {captureApi, words} from './captures';
import {makeTicker, openFloating} from './floating';
import {type Box, type FrameGrabber, newLive, pagesFor, type Stage, stamp, TICK_MS} from './live';
import {makeParts} from './parts';
import {makeSaving} from './saving';
import {makeStitcher} from './stitch';

export function makeCapture(stage: Stage) {
  const live = newLive();
  const show: Stage['show'] = part => {
    if (!live.isOver) stage.show(part);
  };
  const parts = makeParts(live, {choices: stage.choices, show});
  const saving = makeSaving(live, {change: stage.change, choices: stage.choices, show}, parts);
  let warnTimer: ReturnType<typeof setTimeout> | undefined;
  let shares = 0;
  let pictures: {rows: number; url: string}[] = [];
  let sealing = Promise.resolve();

  const warn = (text: string, isHeld = false) => {
    show({warn: text});
    if (live.floating) live.floating.warn.textContent = text;
    clearTimeout(warnTimer);
    if (text && !isHeld) warnTimer = setTimeout(() => warn(''), 3000);
  };

  /** The newest part of the strip, small. */
  const drawPreview = () => {
    const c = stage.preview();
    const {strip} = live;
    if (!strip || !c) return;
    const scale = c.width / strip.width;
    const rows = Math.min(strip.total, Math.floor(c.height / scale));
    void strip.draw(c.getContext('2d')!, strip.total - rows, rows, 0, scale).catch(() => undefined);
  };
  const grown = () => {
    const {floating, skips, strip} = live;
    if (!strip) return;
    show({rows: strip.total, skips, width: strip.width});
    if (floating) {
      const pages = pagesFor(strip.total, strip.width, 'letter');
      floating.status.textContent = `${strip.total.toLocaleString()} px, about ${pages} page${pages === 1 ? '' : 's'}${skips ? `, ${skips} skip${skips === 1 ? '' : 's'}` : ''}`;
    }
    drawPreview();
  };

  // ── Letting go ──
  const stopStream = () => {
    live.stream?.getTracks().forEach(track => track.stop());
    live.stream = null;
    live.track = null;
    live.grabber = null;
    const v = stage.video();
    if (v) v.srcObject = null;
  };
  const closeFloating = () => {
    const {floating} = live;
    live.floating = null;
    show({isFloating: false});
    try {
      floating?.win.close();
    } catch {
      /* already closed */
    }
  };
  const stopTicker = () => {
    live.ticker?.end();
    live.ticker = null;
  };

  /** Closes the last block and notes how much there is, so that it can be recovered until it is saved somewhere. */
  const keepInBrowser = async (strip: Strip, session: SessionMeta) => {
    await strip.finish();
    await live.checkpointJob; // one that is still running would write after this
    await live.stored;
    session.rows = strip.total;
    await captureDb.saveSession(session).catch(() => show({canRecover: false}));
  };

  const finish = (how: {early?: boolean; reason?: string} = {}) => {
    const {session, strip} = live;
    if ((live.phase !== 'capturing' && live.phase !== 'paused') || !session || !strip) return;
    live.phase = 'done';
    stopTicker();
    closeFloating();
    stopStream();
    warn('');
    // The folder in Drive still has the first name: saving gives it this one
    live.name = how.early ? `${session.name} (stopped early)` : session.name;
    show({busy: 'seal', name: live.name, partNote: '', phase: 'done', stopReason: how.reason || ''});
    sealing = keepInBrowser(strip, session);
    void sealing.then(showWhole);
  };
  /** From the compressed blocks, so a long one stays light. */
  const showWhole = () => {
    const {strip} = live;
    if (!strip || live.isOver) return;
    pictures = strip.blocks.filter(b => b.blob).map(b => ({rows: b.rows, url: URL.createObjectURL(b.blob!)}));
    show({busy: '', pictures, rows: strip.total, width: strip.width});
    void saving.autoSave();
  };

  const stitch = makeStitcher(live, {background: parts.background, finish, grown, video: stage.video, warn});

  // ── Steps ──
  const choose = async () => {
    if (live.isAsking) return;
    live.isAsking = true;
    show({error: ''});
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        audio: false,
        selfBrowserSurface: 'exclude',
        // `cursor: never` keeps the mouse pointer out of the stitched pages (Chromium)
        video: {cursor: 'never', displaySurface: 'window', frameRate: {ideal: 15, max: 30}} as MediaTrackConstraints,
      } as DisplayMediaStreamOptions);
      // The window was closed while the browser was asking
      if (live.isOver) return stream.getTracks().forEach(track => track.stop());
      stopStream();
      const track = stream.getVideoTracks()[0];
      live.stream = stream;
      live.track = track;
      const Grabber = (window as unknown as {ImageCapture?: new (of: MediaStreamTrack) => FrameGrabber}).ImageCapture;
      live.grabber = Grabber ? new Grabber(track) : null;
      track.addEventListener('ended', () => {
        if (live.track !== track) return;
        if (live.phase === 'capturing' || live.phase === 'paused') return finish({reason: 'Screen sharing ended.'});
        stopStream();
        live.phase = 'intro';
        show({error: 'Screen sharing ended. Choose a window to start again.', phase: 'intro'});
      });
      live.phase = 'select';
      shares += 1;
      show({phase: 'select', share: shares});
    } catch (cause) {
      const {message, name} = cause as DOMException;
      // Said no in the browser's own question: that needs no answer. The computer itself saying no does.
      if (name !== 'NotAllowedError') show({error: 'Could not start screen sharing in this browser.'});
      else if (/system/i.test(message || '')) show({error: 'This computer doesn’t let the browser record the screen. Allow it in the privacy settings of the computer, then try again.'});
    } finally {
      live.isAsking = false;
    }
  };

  const start = async (box: Box) => {
    const v = stage.video();
    if (live.isStarting || live.phase !== 'select') return;
    if (!v?.videoWidth) return show({error: 'The shared window is not showing yet. Give it a second.'});
    if (box.w * v.videoWidth < 60 || box.h * v.videoHeight < 80) return show({error: 'Draw a bigger box around the part that scrolls.'});
    live.isStarting = true;
    show({error: ''});
    try {
      // The floating window must open straight from the click
      const floating = await openFloating({
        closed: () => {
          if (live.floating !== floating) return;
          live.floating = null;
          show({isFloating: false});
          finish();
        },
        pause: togglePause,
        stop: () => finish(),
      });
      live.floating = floating;
      live.frac = box;
      live.crop = null;
      const first = live.isOver ? null : await stitch.grab().catch(() => null);
      const crop = live.crop as Box | null;
      if (live.isOver || !first || first === 'resized' || !crop || !live.stream) {
        closeFloating();
        return show({error: live.stream ? 'Could not read the shared window. Try choosing it again.' : 'Screen sharing ended. Choose a window to start again.'});
      }
      const strip = new Strip(crop.w);
      const now = Date.now();
      const session: SessionMeta = {id: `${now}-${Math.random().toString(36).slice(2, 8)}`, name: stamp(), parts: [], rows: 0, savedThrough: 0, startedAt: now, updatedAt: now, width: crop.w};
      live.strip = strip;
      live.session = session;
      // Every full block goes into the browser's storage as soon as it is compressed
      strip.onSealed = ({blob, rows, start: from}) => {
        if (!blob) return;
        const job = captureDb.saveBlock(session.id, {blob, rows, start: from}).catch(() => show({canRecover: false}));
        live.stored = Promise.all([live.stored, job]);
      };
      stitch.begin(first);
      parts.persist();
      live.timers.lastPart = now;
      live.timers.lastCheckpoint = now;
      // The Drive folder is made now, so parts saved along the way land in it
      if (stage.choices().autoDrive) void parts.ensureFolder().catch(() => undefined);
      live.phase = 'capturing';
      show({isFloating: !!floating, phase: 'capturing'});
      grown();
      live.ticker = makeTicker(() => void stitch.tick());
      live.ticker.start(TICK_MS);
    } catch (cause) {
      closeFloating();
      show({error: words(cause, 'Could not start the capture.')});
    } finally {
      live.isStarting = false;
    }
  };

  const togglePause = () => {
    if (live.phase !== 'capturing' && live.phase !== 'paused') return;
    const phase = live.phase === 'capturing' ? 'paused' : 'capturing';
    live.phase = phase;
    show({phase});
    live.timers.failingSince = 0;
    if (live.floating) {
      live.floating.pause.textContent = phase === 'paused' ? 'Resume' : 'Pause';
      live.floating.dot.dataset.paused = String(phase === 'paused');
    }
    if (phase === 'capturing') warn('');
  };

  /** Brings back a capture that never got saved. */
  const recover = async (from: SessionMeta) => {
    show({busy: 'recover', error: ''});
    try {
      const blocks = await captureDb.load(from.id);
      if (!blocks.length) throw new Error('empty');
      const strip = Strip.fromBlocks(from.width, blocks);
      const session = {...from, rows: strip.total};
      // Its folder in Drive may have been thrown away since: what is saved there now would be in the trash too
      const there = from.folderId ? await captureApi.list().catch(() => null) : null;
      if (there && !there.some(c => c.id === from.folderId)) Object.assign(session, {folderId: undefined, folderLink: undefined, parts: []});
      if (live.isOver) return;
      live.strip = strip;
      live.session = session;
      live.name = from.name;
      live.phase = 'done';
      const when = new Date(from.startedAt).toLocaleString('en-US', {day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short'});
      show({name: from.name, phase: 'done', stopReason: `Recovered from ${when}. It was never saved.`});
      showWhole();
    } catch {
      show({busy: '', error: 'That capture couldn’t be read back.'});
    }
  };

  /** Lets go of everything. A capture that is still running stays in the browser, to recover later. */
  const leave = () => {
    const {phase, session, strip} = live;
    if ((phase === 'capturing' || phase === 'paused') && strip && session) sealing = keepInBrowser(strip, session);
    live.isOver = true;
    live.phase = 'done';
    clearTimeout(warnTimer);
    stopTicker();
    closeFloating();
    stopStream();
    pictures.forEach(({url}) => URL.revokeObjectURL(url));
    pictures = [];
    // Not before what is still being compressed or saved has all of it
    void sealing.then(saving.settled).finally(() => strip?.dispose());
  };

  return {...saving, choose, drawPreview, finish, leave, live, recover, start, togglePause};
}
export type Capture = ReturnType<typeof makeCapture>;
