import {api} from './api';
import {extraLinksOf, formatDue, nextOccurrence, parseQuickLine, statusOf, Task, vendorIdOf} from './types';

/** Complete consistently from the list or the editor; recurrence runs only after a successful save. */
export async function saveTaskChanges(task: Task, patch: Record<string, unknown>) {
  const saved = await api.change(task, patch);
  let warning: string | null = null;
  // The next occurrence of a repeating task, so undoing the completion can take it back out
  let created: Task | null = null;
  if (statusOf(task) !== 'done' && statusOf(saved) === 'done') {
    const next = nextOccurrence(saved);
    if (next) {
      try {
        created = await api.create({
          title: saved.title, priority: saved.priority, dueDate: next, category: saved.category,
          notes: saved.notes, tags: saved.tags, recurrence: saved.recurrence, estimatedTime: saved.estimatedTime,
          sourcePageId: typeof saved.sourcePageId === 'object' ? saved.sourcePageId?._id : saved.sourcePageId,
          vendorSectionId: vendorIdOf(saved),
          alsoLinkedTo: extraLinksOf(saved).map(v => v._id),
          bucket: saved.bucket || null,
          taskGroupId: saved.taskGroupId || null,
          emailSubject: saved.emailSubject || '',
          assignedTo: saved.assignedTo || null,
          subtasks: saved.subtasks?.map(item => ({title: item.title, isCompleted: false})),
          status: 'todo', isCompleted: false,
        });
      } catch {
        warning = 'Task saved, but the next occurrence could not be created. Use Duplicate to create the next task.';
      }
    }
  }
  return {task: saved, warning, created};
}

/** Takes a completion back: the task is as it was, and the repeat it created goes. */
export async function undoCompletion(task: Task, nextId?: string | null) {
  await api.change(task, {isCompleted: false, status: statusOf(task)});
  if (nextId) await api.remove(nextId).catch(() => undefined);
}

/**
 * Makes a task from one typed line ("Call Sam friday !high #print"). `fields`: what the place it was
 * typed in gives it. Returns what was understood, so a date or priority in the line is never a surprise.
 */
export async function addFromLine(line: string, fields: Partial<Task>, where: string, hasExtras = false) {
  const {category, dueDate, estimatedTime, priority, tags, title} = parseQuickLine(line, hasExtras);
  await api.create({
    ...fields,
    dueDate: dueDate || fields.dueDate || null,
    priority: priority === 'None' ? fields.priority || 'None' : priority,
    status: fields.status || 'todo',
    title: title || line,
    ...(tags.length ? {tags} : {}),
    ...(category ? {category} : {}),
    ...(estimatedTime ? {estimatedTime} : {}),
  });
  return [`Added to ${where}`, dueDate ? `due ${formatDue(dueDate)}` : '', priority === 'None' ? '' : `${priority} priority`, ...tags.map(tag => `#${tag}`)].filter(Boolean).join(' · ');
}
