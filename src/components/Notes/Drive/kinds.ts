import {ClipboardList, File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, Link2, Presentation} from 'lucide-react';

import {driveExports, driveViewPath} from '@/lib/driveFiles';

import {shortDate} from '../shell/time';

export interface DriveFile {
  id: string;
  mimeType: string;
  modifiedTime?: string;
  name: string;
  size?: string;
  webViewLink?: string;
}

const FOLDER = 'application/vnd.google-apps.folder';
export const isFolder = (file: Pick<DriveFile, 'mimeType'>) => file.mimeType === FOLDER;

/** An icon, a colour and a name for each kind of file. */
export function kindOf(mime: string): {Icon: typeof File; label: string; tone: string} {
  const isGoogle = mime.includes('google-apps');
  if (mime === FOLDER) return {Icon: Folder, label: 'Folder', tone: 'folder'};
  if (mime === 'application/vnd.google-apps.document' || mime.includes('wordprocessingml') || mime === 'application/msword') return {Icon: FileText, label: isGoogle ? 'Google document' : 'Word document', tone: 'doc'};
  if (mime === 'application/vnd.google-apps.spreadsheet' || mime.includes('spreadsheetml') || mime.includes('ms-excel') || mime === 'text/csv')
    return {Icon: FileSpreadsheet, label: isGoogle ? 'Google sheet' : mime === 'text/csv' ? 'CSV' : 'Excel sheet', tone: 'sheet'};
  if (mime === 'application/vnd.google-apps.presentation' || mime.includes('presentationml') || mime.includes('ms-powerpoint')) return {Icon: Presentation, label: isGoogle ? 'Google slides' : 'PowerPoint', tone: 'slides'};
  if (mime === 'application/pdf') return {Icon: FileText, label: 'PDF', tone: 'pdf'};
  if (mime === 'application/vnd.google-apps.form') return {Icon: ClipboardList, label: 'Google form', tone: 'image'};
  if (mime === 'application/vnd.google-apps.shortcut') return {Icon: Link2, label: 'Shortcut', tone: 'other'};
  if (mime.startsWith('image/') || mime === 'application/vnd.google-apps.drawing') return {Icon: FileImage, label: 'Picture', tone: 'image'};
  if (mime.startsWith('video/')) return {Icon: FileVideo, label: 'Video', tone: 'media'};
  if (mime.startsWith('audio/')) return {Icon: FileAudio, label: 'Sound', tone: 'media'};
  if (/zip|compressed|x-tar|x-7z|x-rar|gzip/.test(mime)) return {Icon: FileArchive, label: 'Archive', tone: 'zip'};
  if (/json|javascript|typescript|xml|html|x-python|x-sh|css/.test(mime)) return {Icon: FileCode, label: 'Code', tone: 'doc'};
  if (mime.startsWith('text/')) return {Icon: FileText, label: 'Text', tone: 'other'};
  return {Icon: File, label: 'File', tone: 'other'};
}

const FORMATS: Record<string, string> = {docx: 'Word', pdf: 'PDF', png: 'a picture', pptx: 'PowerPoint', xlsx: 'Excel'};
/** How a file can be downloaded: Google's own kinds as an Office file or a PDF; folders and forms not at all. */
export function downloadsOf(file: DriveFile): {format?: string; label: string}[] {
  const made = driveExports(file.mimeType);
  if (made) return [...made].reverse().map(({ext, mime}) => ({format: mime, label: `Download as ${FORMATS[ext] || ext}`}));
  return file.mimeType.startsWith('application/vnd.google-apps') ? [] : [{label: 'Download'}];
}
/** Files open in this site's own viewer, which also works where Google Drive is blocked. */
export const linkOf = (file: DriveFile) => (downloadsOf(file).length ? driveViewPath(file.id) : file.webViewLink);

export function sizeOf(size?: string) {
  const bytes = Number(size);
  if (!size || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

/** "10:42" today, "Yesterday", then the date. */
export function changedOn(iso?: string) {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return `Today, ${date.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'})}`;
  if (date.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()) return 'Yesterday';
  return shortDate(date);
}
