// A finished capture: saved by itself, saved again or downloaded on request, and renamed where it was saved.
import {saveBlob, uploadToDrive} from '@/lib/driveTransfer';
import {captureFolder, capturesRoot, folderAccess, removeFile, removeIfEmpty, renameLocal, writeFile} from '@/lib/localSaveFolder';
import {buildPdf, canvasOf, captureDb} from '@/lib/scrollCaptureStore';

import {captureApi, driveFolder, words} from './captures';
import {type Busy, type Live, safeName, type Saved, type Stage, stamp} from './live';
import type {Parts} from './parts';

export function makeSaving(live: Live, {change, choices, show}: Pick<Stage, 'change' | 'choices' | 'show'>, parts: Parts) {
  const wanted = () => safeName(live.name) || live.session?.name || stamp();
  const progress = (fraction: number) => show({progress: fraction});
  const buildAll = () => buildPdf(live.strip!, choices().size, 0, live.strip!.total, progress);

  // One after the other: a new name waits for the upload it belongs to, and the other way round
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>) => {
    const job = last.then(work);
    last = job.catch(() => undefined);
    return job;
  };
  const during = (busy: Busy, work: () => Promise<void>, failed: (cause: unknown) => string) => {
    show({busy, error: '', progress: 0});
    return inTurn(work)
      .catch(cause => show({error: failed(cause)}))
      .finally(() => show({busy: '', progress: 0}));
  };

  const nowSaved = (where: Saved) => {
    live.saved = {...live.saved, ...where};
    show({saved: live.saved});
    // It is safe somewhere else now: the copy in this browser can go
    if (live.session) void captureDb.remove(live.session.id).catch(() => undefined);
  };

  /** The whole capture as one PDF, into the capture's folder; then the part files go to the Drive trash. */
  const saveWhole = async (pdf: Blob) => {
    const s = live.session!;
    const name = wanted();
    const {size} = choices();
    await live.folderJob?.catch(() => undefined); // asked for when the capture began
    // A new name (typed in, or "stopped early") goes on the folder too
    if (s.folderId && name !== s.name) await captureApi.rename(s.folderId, name).catch(() => undefined);
    s.name = name;
    const folderId = await parts.ensureFolder();
    show({progress: 0});
    const file = await uploadToDrive(new File([pdf], `${name}.pdf`, {type: 'application/pdf'}), {parentId: folderId}, progress);
    // It takes the place of the parts, and of the same capture saved with other pages
    const before = live.saved.drive?.fileId;
    for (const id of [...s.parts.map(p => p.id), ...(before ? [before] : [])]) await captureApi.trash(id).catch(() => undefined);
    s.parts = [];
    nowSaved({drive: {fileId: file.id, link: s.folderLink || driveFolder(folderId), name, size}});
  };

  /** The whole capture as one PDF into its folder on this computer (like Drive); then the part files are removed. */
  const saveLocal = async (pdf: Blob) => {
    const {folder, size} = choices();
    const dir = folder!;
    const s = live.session!;
    const name = wanted();
    const root = await capturesRoot(dir);
    const was = live.saved.local;
    const before = was?.folder === dir ? was : undefined;
    const isSame = before?.name === name;
    const {localParts} = s;
    const sub = isSame ? await root.getDirectoryHandle(before!.dir, {create: true}) : await captureFolder(root, name, before?.dir || localParts?.dir);
    const file = await writeFile(sub, isSame ? before!.file : `${name}.pdf`, pdf, isSame);
    // It takes the place of the parts, and of the same capture saved under a name that couldn't be changed
    const old = [...(localParts ? [localParts] : []), ...(before && !isSame ? [{dir: before.dir, files: [before.file]}] : [])];
    for (const {dir: name_, files} of old) {
      const from = await root.getDirectoryHandle(name_).catch(() => null);
      if (from) for (const each of files) await removeFile(from, each);
      if (name_ !== sub.name) await removeIfEmpty(root, name_);
    }
    s.localParts = undefined;
    show({localFailed: false});
    nowSaved({local: {dir: sub.name, file, folder: dir, name, path: pathOf(dir.name, root.name, sub.name, file), size}});
  };

  const download = (blob: Blob, ext: string) => saveBlob(blob, `${wanted()}.${ext}`);

  const downloadPdf = () =>
    during(
      'pdf',
      async () => {
        download(await buildAll(), 'pdf');
        nowSaved({isDownloaded: true});
      },
      () => 'Could not build the PDF.',
    );

  const downloadPng = () =>
    during(
      'png',
      async () => {
        const strip = live.strip!;
        const c = canvasOf(strip.width, strip.total);
        await strip.draw(c.getContext('2d')!, 0, strip.total);
        const blob: Blob | null = await new Promise(done => c.toBlob(done, 'image/png'));
        c.width = c.height = 0;
        if (!blob) throw new Error('too big');
        download(blob, 'png');
        nowSaved({isDownloaded: true});
      },
      () => 'Could not make the image: it may be too big for one picture. The PDF still works.',
    );

  const saveToDrive = () =>
    during(
      'drive',
      async () => {
        await saveWhole(await buildAll());
        show({autoStatus: 'saved'});
      },
      cause => `Could not save to Google Drive. ${words(cause, '')}`.trim(),
    );

  const saveToFolder = () => {
    const dir = choices().folder;
    if (!dir) return Promise.resolve();
    // Asked first, while this still counts as a click (building the PDF can take a while)
    const access = folderAccess(dir, true);
    return during(
      'local',
      async () => {
        const isFolderOk = (await access) === 'granted';
        change({isFolderOk});
        if (!isFolderOk) throw new Error('The browser wasn’t allowed to save there.');
        await saveLocal(await buildAll());
      },
      cause => `Could not save to “${dir.name}”. ${words(cause, '')}`.trim(),
    );
  };

  /** Runs once when a capture ends: into the folder on this computer and/or Drive. If neither works, it's downloaded. */
  const autoSave = () => {
    const {autoDrive, folder} = choices();
    if (!live.strip?.total || (!autoDrive && !folder)) return Promise.resolve();
    show({autoStatus: 'saving'});
    return during(
      folder ? 'local' : 'drive',
      async () => {
        // Let a part that is still uploading finish first (it never throws)
        await live.partJob;
        let pdf: Blob | null = null;
        let kept = false;
        try {
          pdf = await buildAll();
          if (folder) {
            try {
              await saveLocal(pdf);
              kept = true;
            } catch {
              show({localFailed: true}); // most likely the browser needs an OK for the folder again: the button asks
            }
          }
          if (autoDrive) {
            show({busy: 'drive'});
            try {
              await saveWhole(pdf);
            } catch (cause) {
              if (!kept) throw cause;
              return show({autoStatus: 'driveFailed'});
            }
          } else if (!kept) throw new Error('not saved');
          show({autoStatus: 'saved'});
        } catch {
          // The capture stays in the browser when even this fails; "Recover" brings it back
          if (!pdf) return show({autoStatus: 'failed'});
          download(pdf, 'pdf');
          nowSaved({isDownloaded: true});
          show({autoStatus: 'downloaded'});
        }
      },
      () => 'Could not save the capture.',
    );
  };

  /** The name in the field goes on what was already saved, instead of saving it a second time. */
  const rename = (text: string) => {
    live.name = text.trim() || live.name; // emptied: it keeps the one it had
    show({name: live.name, nameError: ''});
    return inTurn(async () => {
      const name = wanted();
      const {drive, local} = live.saved;
      const s = live.session;
      if (drive && drive.name !== name && s?.folderId) {
        await captureApi.rename(s.folderId, name);
        s.name = name;
        live.saved = {...live.saved, drive: {...drive, name}};
      }
      if (local && local.name !== name) {
        const root = await capturesRoot(local.folder);
        const dir = await renameLocal(root, local.dir, name);
        // The file moves along when it's called like the folder; "name (2)" holds one that isn't
        const file = local.file === `${local.dir}.pdf` ? `${dir}.pdf` : (await renameLocal(root, `${dir}/${local.file}`, name)).slice(dir.length + 1);
        live.saved = {...live.saved, local: {...local, dir, file, name, path: pathOf(local.folder.name, root.name, dir, file)}};
      }
      show({saved: live.saved});
    }).catch(cause => show({nameError: `The saved file keeps its old name. ${words(cause, '')}`.trim(), saved: live.saved}));
  };

  return {autoSave, downloadPdf, downloadPng, rename, saveToDrive, saveToFolder, settled: () => last};
}

const pathOf = (chosen: string, root: string, dir: string, file: string) => [chosen, ...(root === chosen ? [] : [root]), dir, file].join(' / ');
