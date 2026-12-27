import {isTyping} from '@/lib/bookmarksClient';

import {api, notifyTasksChanged} from '../../Tasks/api';
import {uploadToDrive} from '../../Tasks/TaskAttachments';
import type {Attachment, Task} from '../../Tasks/types';
import type {Pasted} from '../shell/Window';
import {dayOf, type Storage} from './model';
import {wordsOf} from './useActions';

/** Files that are kept with the reminder itself can't be bigger */
export const MOST = 4 * 1024 * 1024;
const TOO_MUCH = 'That is more than fits with a reminder: 4 MB together. Choose Google Drive for the big ones.';

/** A file that was chosen in the form and isn't saved yet. */
export interface NewFile {
  file: File;
  id: string;
  where: Storage;
}
/** Where the chosen files went, by their id: the next try doesn't send them again */
export type Sent = Map<string, Attachment>;

/** Outlook's own files come without a type, and without one the server can't give them back. */
const typeOf = ({name, type}: File) => type.split(';')[0] || (/\.(msg|eml)$/i.test(name) ? 'application/vnd.ms-outlook' : 'application/octet-stream');
export const newFile = (file: File, where: Storage): NewFile => ({
  file: file.type === typeOf(file) ? file : new File([file], file.name, {type: typeOf(file)}),
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  where,
});

/** A picture straight from the clipboard has no name of its own. */
const named = (file: File) => {
  if (!/^image\.\w+$/.test(file.name)) return file;
  const at = new Date();
  return new File([file], `Pasted ${dayOf(at)} ${at.toTimeString().slice(0, 8).replace(/:/g, '.')}.${file.name.split('.').pop()}`, {type: file.type});
};
/** The files a paste brings. Copied cells bring a picture of themselves along: in a field it is their words that are meant. */
export const pastedFiles = ({clipboardData, target}: Pasted) => (isTyping(target) && clipboardData?.getData('text/plain').trim() ? [] : Array.from(clipboardData?.files || [], named));

async function toWeb(file: File): Promise<Attachment> {
  const res = await fetch(`/api/upload?filename=${encodeURIComponent(file.name)}`, {body: file, method: 'POST'});
  const answer = await res.json().catch(() => null);
  if (!res.ok || !answer?.url) throw new Error(answer?.error || 'The upload didn’t finish. Try again.');
  return {name: file.name, size: file.size, storageType: 'blob', type: file.type, webViewLink: answer.url};
}
/** Sends what goes to Google Drive or the web, one after the other. */
export async function upload(files: NewFile[], sent: Sent, onStep: (file: NewFile) => void) {
  for (const each of files) {
    if (each.where === 'local' || sent.has(each.id)) continue;
    onStep(each);
    try {
      sent.set(each.id, each.where === 'drive' ? {...(await uploadToDrive(each.file)), storageType: 'drive'} : await toWeb(each.file));
    } catch (cause) {
      throw new Error(`“${each.file.name}” wasn’t uploaded. ${wordsOf(cause)}`);
    }
  }
}

/** Its content lies in the reminder, and the server never sends that along with the list. */
export const isInside = (file: Attachment) => !file.webViewLink && !file.fileId;
const asText = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
async function withContent(id: string, file: Attachment): Promise<Attachment> {
  const res = await fetch(`/api/todos/${id}/attachments?attachmentId=${file._id}`);
  // Lost already: nothing to bring along
  if (res.status === 404) return file;
  if (!res.ok) throw new Error(`“${file.name}” couldn’t be read. Try again.`);
  return {...file, data: await asText(new Blob([await res.arrayBuffer()], {type: file.type}))};
}

async function send(method: 'POST' | 'PUT', path: string, fields: Record<string, unknown>, files: NewFile[]): Promise<Task> {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') form.append(key, typeof value === 'string' ? value : JSON.stringify(value));
  });
  files.forEach(({file}) => form.append('files', file, file.name));
  const res = await fetch(`/api/todos${path}`, {body: form, method});
  const answer = await res.json().catch(() => null);
  if (res.status === 413) throw new Error(TOO_MUCH);
  if (!res.ok || !answer?.success) throw new Error(answer?.error || `The server didn’t take it (error ${res.status}). Try again.`);
  return answer.data as Task;
}

/** Makes one. The files that go elsewhere have been uploaded by now. */
export async function create(fields: Record<string, unknown>, added: NewFile[], sent: Sent): Promise<Task> {
  const elsewhere = added.flatMap(file => sent.get(file.id) || []);
  const inside = added.filter(file => file.where === 'local');
  if (!inside.length) return api.create({...fields, ...(elsewhere.length ? {attachments: elsewhere} : {})});
  const of = (type: Storage) => elsewhere.filter(file => file.storageType === type);
  const made = await send('POST', '', {...fields, blobAttachments: of('blob'), driveAttachments: of('drive')}, inside);
  notifyTasksChanged();
  return made;
}

/**
 * Saves which files a reminder has. Writing the whole list of files would empty those that lie in the
 * reminder, so this takes the way that leaves them alone, or brings their content along.
 */
export async function saveFiles(task: Task, kept: Attachment[], added: NewFile[], sent: Sent) {
  const elsewhere = added.flatMap(file => sent.get(file.id) || []);
  const inside = added.filter(file => file.where === 'local');
  const removed = (task.attachments || []).filter(file => !kept.some(each => each === file || (!!each._id && each._id === file._id)));
  if (!inside.length && !kept.some(isInside)) return void (await api.update(task._id, {attachments: [...kept, ...elsewhere]}));
  // Taking a Drive file off this way would put it in the Drive trash as well
  if (!inside.length && elsewhere.every(file => file.fileId) && removed.every(file => file._id && !file.fileId)) {
    for (const file of removed) {
      await api.removeAttachment(task._id, file._id!).catch(cause => {
        // Gone already, from a try that didn't get to the end
        if (!/not found/i.test(String(cause))) throw cause;
      });
    }
    for (const {fileId, name, size, type, webViewLink} of elsewhere) await api.addAttachment(task._id, {fileId: fileId!, name, size, type, webViewLink});
    return;
  }
  const whole = await Promise.all(kept.map(file => (isInside(file) && file._id ? withContent(task._id, file) : file)));
  await send('PUT', `/${task._id}`, {existingAttachments: [...whole, ...elsewhere]}, inside);
  notifyTasksChanged();
}
