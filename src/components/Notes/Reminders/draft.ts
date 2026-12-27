import {oneLine} from '../../Tasks/AutoGrowText';
import type {Subtask, Task} from '../../Tasks/types';
import {CATEGORIES, dueDay, dueOf, type Priority, priorityOf, today} from './model';
import type {Patch} from './useActions';

/** What the form changes. */
export interface Draft {
  category: string;
  day: string;
  notes: string;
  priority: Priority;
  steps: Subtask[];
  title: string;
}
/** A new one is due today, until something else is chosen. */
export const newDraft = (with_: Partial<Draft> = {}): Draft => ({category: '', day: today(), notes: '', priority: 'None', steps: [], title: '', ...with_});
export const draftOf = (task: Task): Draft => ({
  category: task.category || '',
  day: dueDay(task.dueDate),
  notes: task.notes || '',
  priority: priorityOf(task.priority),
  steps: task.subtasks || [],
  title: task.title,
});

/** Ready to save: without empty steps and the spaces around the title. */
export const tidy = (draft: Draft): Draft => ({...draft, steps: draft.steps.filter(step => step.title.trim()).map(step => ({...step, title: step.title.trim()})), title: oneLine(draft.title).trim()});
/** Only what was changed here: the rest may have been changed somewhere else since. */
export function patchOf(draft: Draft, start: Draft): Patch {
  const patch: Patch = {};
  if (draft.title !== start.title) patch.title = draft.title;
  if (draft.priority !== start.priority) patch.priority = draft.priority;
  if (draft.day !== start.day) patch.dueDate = dueOf(draft.day);
  if (draft.category !== start.category) patch.category = draft.category;
  if (draft.notes !== start.notes) patch.notes = draft.notes;
  if (JSON.stringify(draft.steps) !== JSON.stringify(start.steps)) patch.subtasks = draft.steps;
  return patch;
}
export const fieldsOf = ({category, day, notes, priority, steps, title}: Draft) => ({category, dueDate: dueOf(day), notes, priority, subtasks: steps, title});

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** What was found in an email. Anything the form doesn't know is left out. */
export const draftFrom = (found: Record<string, unknown>) =>
  newDraft({
    category: CATEGORIES.includes(text(found.category)) ? text(found.category) : '',
    day: dueDay(text(found.dueDate)) || today(),
    notes: text(found.notes),
    priority: priorityOf(found.priority),
    title: text(found.title),
  });
