// What a running capture saves by itself: a copy in this browser every few seconds (for a crash), and a part to
// Google Drive or the folder on this computer every 15 minutes.
import {uploadToDrive} from '@/lib/driveTransfer';
import {captureFolder, capturesRoot, writeFile} from '@/lib/localSaveFolder';
import {buildPdf, captureDb} from '@/lib/scrollCaptureStore';

import {captureApi} from './captures';
import {CHECKPOINT_MS, clock, isSafe, type Live, PART_MAX_ROWS, PART_MS, PART_RETRY_MS, safeName, type Stage} from './live';

export function makeParts(live: Live, {choices, show}: Pick<Stage, 'choices' | 'show'>) {
  const notePart = (text: string) => {
    show({partNote: text});
    if (live.floating) live.floating.part.textContent = text;
  };

  const persist = () => {
    // Once it is saved somewhere else, the browser's copy is gone and stays gone
    if (live.session && !isSafe(live.saved)) void captureDb.saveSession(live.session).catch(() => undefined);
  };

  /** The capture's folder in Drive. Asked for twice while the first one is on its way, it is still made once. */
  const ensureFolder = () => {
    const s = live.session!;
    if (s.folderId) return Promise.resolve(s.folderId);
    live.folderJob ||= captureApi
      .create(s.name)
      .then(folder => {
        s.folderId = folder.id;
        s.folderLink = folder.link;
        persist();
        return folder.id;
      })
      .finally(() => (live.folderJob = null));
    return live.folderJob;
  };

  /** Save the rows since the last part as "<name> – part N.pdf", while capturing carries on. */
  const savePart = async () => {
    const {session: s, strip, timers} = live;
    if (!strip || !s || timers.partBusy) return;
    timers.partBusy = true;
    const {autoDrive, folder: dir, size} = choices();
    const n = Math.max(s.parts.length, s.localParts?.files.length || 0) + 1;
    notePart(`Saving part ${n}…`);
    try {
      const end = await strip.cleanCut(strip.total);
      if (end - s.savedThrough < 40) return notePart('');
      const pdf = await buildPdf(strip, size, s.savedThrough, end);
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
      if (autoDrive) {
        try {
          const meta = await uploadToDrive(new File([pdf], fileName, {type: 'application/pdf'}), {parentId: await ensureFolder()});
          s.parts.push({id: meta.id, n, name: fileName});
          where.push('Drive');
        } catch {
          /* offline: the folder copy (if any) still counts */
        }
      }
      if (!where.length) throw new Error('not saved');
      s.savedThrough = end;
      persist();
      notePart(`Part ${n} saved to ${where.join(' and ')} at ${clock(Date.now())}`);
    } catch {
      notePart(`Couldn’t save part ${n}. Trying again in a minute; nothing is lost.`);
      timers.lastPart = Date.now() - PART_MS + PART_RETRY_MS;
    } finally {
      timers.partBusy = false;
    }
  };

  /** Save the half-filled block in the browser, so a crash loses at most a few seconds. */
  const checkpoint = async () => {
    const {session: s, strip, timers} = live;
    if (!strip || !s || timers.checkpointBusy) return;
    timers.checkpointBusy = true;
    try {
      const snap = await strip.liveSnapshot();
      if (snap) await captureDb.saveLive(s.id, snap);
      s.rows = strip.total;
      await captureDb.saveSession(s);
    } catch {
      /* browser storage unavailable: the capture still works, just without crash recovery */
    } finally {
      timers.checkpointBusy = false;
    }
  };

  const background = (now: number) => {
    const {session: s, strip, timers} = live;
    if (!strip || !s) return;
    if (now - timers.lastCheckpoint >= CHECKPOINT_MS) {
      timers.lastCheckpoint = now;
      live.checkpointJob = checkpoint();
    }
    const waiting = strip.total - s.savedThrough;
    const {autoDrive, folder} = choices();
    if ((autoDrive || folder) && !timers.partBusy && waiting > 400 && (now - timers.lastPart >= PART_MS || waiting >= PART_MAX_ROWS)) {
      timers.lastPart = now;
      live.partJob = savePart();
    }
  };

  return {background, ensureFolder, persist};
}
export type Parts = ReturnType<typeof makeParts>;
