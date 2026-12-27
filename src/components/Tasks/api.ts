// Thin fetch wrapper over the existing /api/todos routes (JSON mode).

import {isShort, patience} from '../Notes/shell/unsaved';
import type {PageAnswer} from './pageSaver';
import {Task, TaskList, withDay} from './types';

export type TaskChange = {type: 'upsert'; task: Task} | {type: 'remove'; id: string} | {type: 'reload'} | {type: 'order'; updates: {id: string; order: number}[]};

/** Apply new positions to a task list (the server already saved them). */
export function withOrder(tasks: Task[], updates: {id: string; order: number}[]): Task[] {
  const rank = new Map(updates.map(u => [u.id, u.order]));
  return tasks.map(t => (rank.has(t._id) ? {...t, order: rank.get(t._id)!} : t));
}
const listeners = new Set<(change: TaskChange) => void>();
const queues = new Map<string, Promise<unknown>>();
export function subscribeTasks(listener: (change: TaskChange) => void) {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
function publish(change: TaskChange) { listeners.forEach(listener => listener(change)); }
export function notifyTasksChanged() {publish({type: 'reload'});}

// Serialize writes to the same task so a slow response cannot overwrite a newer edit.
function enqueue<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const result = (queues.get(id) || Promise.resolve()).catch(() => undefined).then(operation);
  queues.set(id, result);
  void result.finally(() => {if (queues.get(id) === result) queues.delete(id);}).catch(() => undefined);
  return result;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {'Content-Type': 'application/json', ...(init?.headers || {})},
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new Error(body?.error ? String(body.error) : `Request failed (${res.status})`);
  }
  return body.data as T;
}

const requestTask = (url: string, init: RequestInit) => request<Task>(url, init).then(withDay);

/** The text on a task's page. `base`: the copy it was written on; if that isn't the newest one, nothing is stored and the newest comes back (409). `leaving`: also while the page closes, if it is short enough. */
export const pageApi = {
  load: (id: string) => request<{content: string; updatedAt: string | null}>(`/api/todos/${id}/page`),
  save: async (id: string, content: string, base?: string | null, leaving = false): Promise<PageAnswer> => {
    const body = JSON.stringify({baseUpdatedAt: base, content});
    const keepalive = leaving && isShort(body);
    const res = await fetch(`/api/todos/${id}/page`, {body, headers: {'Content-Type': 'application/json'}, keepalive, method: 'PUT', signal: keepalive ? undefined : patience(body)});
    const answer = await res.json().catch(() => null);
    return {...answer?.data, status: res.status};
  },
};

export const api = {
  list: () => request<Task[]>('/api/todos').then(tasks => tasks.map(withDay)),
  /** The task list plus how many completed tasks older than the window were left out. */
  listWithMeta: async (includeOlderDone = false): Promise<TaskList> => {
    const res = await fetch(`/api/todos${includeOlderDone ? '?olderDone=1' : ''}`, {headers: {'Content-Type': 'application/json'}});
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.success) throw new Error(body?.error ? String(body.error) : `Request failed (${res.status})`);
    return {tasks: (body.data as Task[]).map(withDay), olderDoneCount: Number(body.olderDoneCount) || 0, doneWindowDays: Number(body.doneWindowDays) || 30};
  },
  create: async (payload: Record<string, unknown>) => {
    const task = await requestTask('/api/todos', {method: 'POST', body: JSON.stringify({dueDate: null, ...payload})});
    publish({type: 'upsert', task});
    return task;
  },
  update: (id: string, patch: Record<string, unknown>) => enqueue(id, async () => {
    const task = await requestTask(`/api/todos/${id}`, {method: 'PUT', body: JSON.stringify(patch)});
    publish({type: 'upsert', task});
    return task;
  }),
  /** Saves a change and shows it at once, before the server answers; if saving fails, the task goes back. */
  change: async (task: Task, patch: Record<string, unknown>) => {
    const now = new Date().toISOString();
    const isDone = patch.status ? patch.status === 'done' : null;
    publish({type: 'upsert', task: {...task, updatedAt: now, ...(isDone === null ? {} : {completedAt: isDone ? now : null}), ...patch} as Task});
    try {
      return await api.update(task._id, patch);
    } catch (error) {
      publish({type: 'upsert', task});
      throw error;
    }
  },
  remove: (id: string) => enqueue(id, async () => {
    const result = await request<unknown>(`/api/todos/${id}`, {method: 'DELETE'});
    publish({type: 'remove', id});
    return result;
  }),
  /** Record a file (already uploaded to Google Drive) on a task. */
  addAttachment: (id: string, file: {fileId: string; name: string; type: string; size: number; webViewLink?: string}) => enqueue(id, async () => {
    const task = await requestTask(`/api/todos/${id}/attachments`, {method: 'POST', body: JSON.stringify(file)});
    publish({type: 'upsert', task});
    return task;
  }),
  /** Take a file off a task (a Drive file also goes to the Drive trash). */
  removeAttachment: (id: string, attachmentId: string) => enqueue(id, async () => {
    const task = await requestTask(`/api/todos/${id}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, {method: 'DELETE'});
    publish({type: 'upsert', task});
    return task;
  }),
  reorder: async (updates: {id: string; order: number}[]) => {
    await request<unknown>('/api/todos/reorder', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({updates}),
    });
    // The new positions are known: move the tasks in place instead of downloading the whole list again
    publish({type: 'order', updates});
  },
};
