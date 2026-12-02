'use client';

import {DRIVE_CHUNK, driveFilePath} from './driveFiles';

export type DriveFileMeta = {id: string; name: string; mimeType?: string; webViewLink?: string};

/**
 * Upload a file to a folder in the signed-in user's Google Drive.
 * Goes through /api/drive/files in 2 MB pieces so each request stays under the hosting body limit.
 */
export async function uploadToDrive(file: File, folder: string | {parentId: string}, onProgress?: (fraction: number) => void): Promise<DriveFileMeta> {
  // A folder name (made at the top of Drive if missing), or the id of an existing folder
  const target = typeof folder === 'string' ? {folderName: folder} : {parentId: folder.parentId};
  const initRes = await fetch('/api/drive/files', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'initiate', name: file.name, type: file.type, ...target, size: file.size}),
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok) throw new Error(initData.error || 'Could not start the upload to Google Drive');
  const uploadUrl: string | undefined = initData.uploadUrl;
  if (!uploadUrl) throw new Error('Google Drive did not accept the upload');

  const CHUNK = 2 * 1024 * 1024;
  let offset = 0;
  onProgress?.(0);
  // An empty file still needs one (empty) piece to finish the upload
  do {
    const chunk = file.slice(offset, offset + CHUNK);
    const form = new FormData();
    form.append('action', 'upload_chunk');
    form.append('chunk', chunk, 'chunk');
    form.append('uploadUrl', uploadUrl);
    form.append('contentRange', file.size ? `bytes ${offset}-${offset + chunk.size - 1}/${file.size}` : 'bytes */0');
    const res = await fetch('/api/drive/files', {method: 'POST', body: form});
    if (!res.ok) throw new Error(`Upload failed (${res.status}). Try again.`);
    const data = await res.json();
    if (data.status === 308) {
      offset += chunk.size;
      onProgress?.(Math.min(0.99, offset / file.size));
      continue;
    }
    if (data.success && (data.status === 200 || data.status === 201) && data.file) {
      onProgress?.(1);
      return data.file as DriveFileMeta;
    }
    throw new Error('Google Drive returned an unexpected answer');
  } while (offset < file.size);
  throw new Error('Upload finished without a file from Google Drive');
}

export type DriveServedFile = {
  id: string;
  name: string;
  mimeType: string;
  /** null for Google Docs/Sheets/Slides, which are converted on the way */
  size: number | null;
  exported: boolean;
  formats: {mime: string; ext: string}[];
  driveLink: string;
};

async function errorOf(res: Response, fallback: string) {
  const data = await res.json().catch(() => null);
  return new Error(data?.error || `${fallback} (${res.status}).`);
}

/** Name, type and size of a Drive file, as this site serves it. */
export async function driveFileInfo(id: string, format?: string): Promise<DriveServedFile> {
  const res = await fetch(`${driveFilePath(id)}?meta=1${format ? `&format=${encodeURIComponent(format)}` : ''}`);
  if (!res.ok) throw await errorOf(res, 'Could not open the file');
  return res.json();
}

/**
 * Fetch a Drive file through this site (never from Google directly, so it works where Google Drive is blocked).
 * Big files come in 4 MB pieces, the same way uploads go up.
 */
export async function fetchDriveFile(
  id: string,
  opts: {format?: string; onProgress?: (fraction: number) => void; info?: DriveServedFile} = {},
): Promise<{blob: Blob; info: DriveServedFile}> {
  const info = opts.info || (await driveFileInfo(id, opts.format));
  const base = `${driveFilePath(id)}${opts.format ? `?format=${encodeURIComponent(opts.format)}` : ''}`;
  const parts: Blob[] = [];
  let offset = 0;
  let total = info.size ?? -1;
  opts.onProgress?.(0);
  for (;;) {
    const res = await fetch(base, {headers: {Range: `bytes=${offset}-${offset + DRIVE_CHUNK - 1}`}});
    if (!res.ok) throw await errorOf(res, 'Could not download');
    const part = await res.blob();
    parts.push(part);
    if (res.status !== 206) break; // the whole file came at once
    const range = res.headers.get('content-range')?.match(/\/(\d+)$/);
    if (range) total = Number(range[1]);
    offset += part.size;
    if (total > 0) opts.onProgress?.(Math.min(0.99, offset / total));
    if (!part.size || (total >= 0 && offset >= total)) break;
  }
  opts.onProgress?.(1);
  return {blob: new Blob(parts, {type: info.mimeType}), info};
}

/** Hand a file to the browser to save. */
export function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/**
 * Download a Drive file to the computer, through this site (works where Google Drive is blocked).
 * Google Docs/Sheets/Slides come down as PDF unless another format is asked for.
 */
export async function downloadFromDrive(file: {id: string; name?: string; mimeType?: string}, opts: {format?: string; onProgress?: (fraction: number) => void} = {}) {
  const {blob, info} = await fetchDriveFile(file.id, opts);
  saveBlob(blob, info.name || file.name || 'download');
}
