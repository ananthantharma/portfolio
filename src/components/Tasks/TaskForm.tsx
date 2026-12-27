'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form at a time, never in a list */
import {Archive, Check, Copy, FileText, Pencil, Plus, Trash2, X} from 'lucide-react';
import React, {useContext, useId, useState} from 'react';

import {askFirst, notify} from '../Notes/shell/feedback';
import ui from '../Notes/shell/ui.module.css';
import {api} from './api';
import AutoGrowText, {oneLine} from './AutoGrowText';
import {CategoryListWindow, GroupListWindow} from './ListEditors';
import NoteLinkModal from './NoteLinkModal';
import {LinkPicker, PersonPicker} from './Pickers';
import {StaffListWindow} from './StaffListEditor';
import {saveTaskChanges} from './taskActions';
import TaskAttachments, {attachPendingFiles} from './TaskAttachments';
import {CopySubjectButton, useTaskCategories, useTaskGroups} from './TaskExtras';
import styles from './TaskForm.module.css';
import {useTaskCollection} from './TaskProvider';
import {bucketOf, extraLinksOf, Subtask, Task, TaskBucket, vendorIdOf, vendorOf} from './types';
import {OpenWorkspaceNoteContext} from './WorkspaceNavigation';

/** The note that's open beside the tasks. */
export type NoteContext = {id: string; title: string} | null;

const PRIORITY_DOT: Record<Task['priority'], string> = {High: '#cf3a2c', Low: '#3f78c8', Medium: '#c27c0e', None: ''};
const STATUS_OPTIONS = [
  {key: 'todo', label: 'To do'},
  {key: 'in-progress', label: 'In progress'},
  {key: 'done', label: 'Done'},
] as const;
/** 5pm on a day counted from today, as the tasks store due dates. */
const dueIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(17, 0, 0, 0);
  return d.toISOString();
};
const DUE_PICKS: {label: string; days: number}[] = [
  {label: 'Today', days: 0},
  {label: 'Tomorrow', days: 1},
  {label: 'In a week', days: 7},
];
const toDay = (date?: string) => {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Checklist steps from what was typed or pasted: one per line, without its bullet or number. */
const stepsFrom = (text: string): Subtask[] =>
  text
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ x]?\])\s*/i, '').trim())
    .filter(Boolean)
    .map(name => ({isCompleted: false, title: name.slice(0, 200)}));

/** `variant: 'panel'`: the column beside a task's page (the page's header edits the title). */
export function TaskEditor({
  defaults,
  draftKey,
  hasHeading = true,
  note,
  onClose,
  onCreated,
  task,
  variant,
}: {
  defaults?: Partial<Task>;
  draftKey?: string;
  /** Off where the window around the form has a heading of its own */
  hasHeading?: boolean;
  note?: NoteContext;
  onClose: () => void;
  onCreated?: (task: Task) => void;
  task?: Task;
  variant?: 'panel';
}) {
  const {busy, drafts, run, setDraft} = useTaskCollection();
  // New tasks started from a vendor page keep their own draft so they don't mix with the sidebar's
  const key = task?._id || draftKey || 'new';
  const {nextStep: step = '', ...draft} = drafts[key] || {};
  const value = {...(task ? {} : defaults), ...task, ...draft};
  const [error, setError] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  // The Assigned to, Category or My group list, open for editing
  const [listEditor, setListEditor] = useState<'staff' | 'category' | 'group' | null>(null);
  const categories = useTaskCategories();
  // "Uploading 1 of 3…" while a new task's files go to Google Drive
  const [progress, setProgress] = useState<string | null>(null);
  const openNote = useContext(OpenWorkspaceNoteContext);
  const taskGroups = useTaskGroups();
  const prefix = useId();
  const isPending = busy.includes(key);
  const isDirty = Object.keys(draft).length > 0 || !!step.trim();
  const change = (patch: Partial<Task>, nextStep = step) => {
    const now = {...draft, ...patch, ...(nextStep ? {nextStep} : {})};
    setDraft(key, Object.keys(now).length ? now : null);
    setIsSaved(false);
  };
  const linkedId = typeof value.sourcePageId === 'string' ? value.sourcePageId : value.sourcePageId?._id;
  const linkedTitle = typeof value.sourcePageId === 'object' ? value.sourcePageId?.title : 'Linked note';
  const status = value.isCompleted ? 'done' : value.status || 'todo';
  const priority = value.priority || 'None';
  const steps = value.subtasks || [];
  const stepsDone = steps.filter(item => item.isCompleted).length;
  const dueDay = toDay(value.dueDate);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending) return;
    const title = value.title?.trim();
    if (!title) return setError('Give this task a title first.');
    if (value.recurrence?.freq && value.recurrence.freq !== 'none' && !value.dueDate) return setError('Choose a due date for a repeating task.');
    if (steps.some(item => !item.title.trim())) return setError('Give every checklist item a name or remove empty items.');
    setError(null);
    try {
      await run(key, async () => {
        const payload = {
          ...(task ? {} : defaults),
          ...draft,
          // With the step that was typed but not added yet
          ...(step.trim() ? {subtasks: [...steps, ...stepsFrom(step)]} : {}),
          ...(draft.tags ? {tags: draft.tags.map(tag => tag.trim()).filter(Boolean)} : {}),
          title,
          ...(draft.sourcePageId !== undefined ? {sourcePageId: linkedId || null} : {}),
          ...(draft.vendorSectionId !== undefined || (!task && defaults?.vendorSectionId) ? {vendorSectionId: vendorIdOf(value)} : {}),
          ...(draft.alsoLinkedTo !== undefined || (!task && defaults?.alsoLinkedTo) ? {alsoLinkedTo: extraLinksOf(value).map(v => v._id)} : {}),
        };
        if (task) {
          const result = await saveTaskChanges(task, payload);
          if (result.warning) setError(result.warning);
        }
        const created = task ? null : await api.create({priority: 'None', status: 'todo', isCompleted: false, ...payload});
        if (created) {
          // Files chosen before the task existed go to Google Drive now
          const failed = await attachPendingFiles(key, created._id, (done, total) => setProgress(`Uploading file ${done + 1} of ${total}…`));
          setProgress(null);
          if (failed.length) notify(`The task was created, but ${failed.map(name => `“${name}”`).join(', ')} couldn’t be uploaded to Google Drive. Open the task to add ${failed.length === 1 ? 'it' : 'them'} again.`, {tone: 'error'});
        }
        setDraft(key, null);
        setIsSaved(true);
        // A caller that saves more with the task (its page) closes the form itself
        if (created && onCreated) onCreated(created);
        else if (!task) onClose();
      });
    } catch (cause) {
      setProgress(null);
      setError(cause instanceof Error ? cause.message : 'Could not save. Your changes are still here.');
    }
  };
  const act = async (operation: () => Promise<unknown>, thenClose = false) => {
    setError(null);
    try {
      await run(key, operation);
      if (thenClose) onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the task.');
    }
  };
  const duplicate = (from: Task) =>
    api.create({
      alsoLinkedTo: extraLinksOf(from).map(v => v._id),
      assignedTo: from.assignedTo || null,
      bucket: bucketOf(from),
      category: from.category,
      dueDate: from.dueDate || null,
      emailSubject: from.emailSubject || '',
      notes: from.notes,
      priority: from.priority,
      sourcePageId: typeof from.sourcePageId === 'object' ? from.sourcePageId?._id : from.sourcePageId,
      subtasks: from.subtasks?.map(item => ({isCompleted: false, title: item.title})),
      tags: from.tags,
      taskGroupId: from.taskGroupId || null,
      title: `${from.title} (copy)`,
      vendorSectionId: vendorIdOf(from),
    });
  const remove = async (gone: Task) => {
    if (!(await askFirst({body: 'This can’t be undone. You can archive it instead.', confirmLabel: 'Delete', danger: true, title: `Delete “${gone.title}”?`}))) return;
    await act(async () => {
      await api.remove(gone._id);
      setDraft(key, null);
    }, true);
  };

  const setSteps = (next: Subtask[]) => change({subtasks: next});
  const addSteps = (text: string) => {
    const more = stepsFrom(text);
    if (more.length) change({subtasks: [...steps, ...more]}, '');
  };
  const statusText = progress || (isPending ? 'Saving…' : isDirty ? 'Unsaved changes' : isSaved ? 'All changes saved' : task ? 'Up to date' : 'Not created yet');
  const editButton = (label: string, list: 'staff' | 'category' | 'group') => (
    <button aria-label={label} className={styles.edit} data-tip={label} onClick={() => setListEditor(list)} type="button">
      <Pencil size={13} />
    </button>
  );

  return (
    <div className={styles.form} data-task-editor data-variant={variant}>
      {hasHeading && (
        <div className={styles.heading}>
          <span>{task ? 'Task details' : 'New task'}</span>
          <button aria-label="Close task details" className={ui.iconBtn} data-tip="Close" onClick={onClose} type="button">
            <X />
          </button>
        </div>
      )}
      <form
        onKeyDown={e => {
          // Ctrl/⌘+Enter saves from anywhere in the form
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
        onSubmit={save}>
        <fieldset disabled={isPending}>
          {!(variant === 'panel' && task) && (
            <>
              <label className={styles.srOnly} htmlFor={`${prefix}-title`}>
                Task name
              </label>
              <AutoGrowText autoFocus={!task} className={styles.title} data-title id={`${prefix}-title`} onChange={e => change({title: oneLine(e.target.value)})} placeholder="What needs to happen?" required value={value.title || ''} />
            </>
          )}

          <div className={styles.props}>
            <div className={styles.prop} data-prop="status">
              <span id={`${prefix}-status`}>Status</span>
              <div aria-labelledby={`${prefix}-status`} className={styles.seg} role="radiogroup">
                {STATUS_OPTIONS.map(option => (
                  <button aria-checked={status === option.key} data-status={option.key} key={option.key} onClick={() => change({isCompleted: option.key === 'done', status: option.key})} role="radio" type="button">
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.prop} data-prop="priority">
              <span id={`${prefix}-priority`}>Priority</span>
              <div aria-labelledby={`${prefix}-priority`} className={styles.pills} role="radiogroup">
                {(['None', 'Low', 'Medium', 'High'] as const).map(level => (
                  <button aria-checked={priority === level} data-level={level} key={level} onClick={() => change({priority: level})} role="radio" type="button">
                    {level !== 'None' && <i style={{background: PRIORITY_DOT[level]}} />}
                    {level}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.prop} data-prop="due">
              <label htmlFor={`${prefix}-due`}>Due</label>
              <div className={styles.due}>
                <input id={`${prefix}-due`} onChange={e => change({dueDate: e.target.value ? new Date(`${e.target.value}T17:00:00`).toISOString() : ''})} type="date" value={dueDay} />
                <div className={styles.pills}>
                  {DUE_PICKS.map(pick => (
                    <button aria-pressed={dueDay === toDay(dueIn(pick.days))} key={pick.label} onClick={() => change({dueDate: dueIn(pick.days)})} type="button">
                      {pick.label}
                    </button>
                  ))}
                  {dueDay && (
                    <button onClick={() => change({dueDate: ''})} title="No due date" type="button">
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className={styles.prop} data-prop="category">
              <label htmlFor={`${prefix}-bucket`}>Category</label>
              <div className={styles.inline}>
                <select id={`${prefix}-bucket`} onChange={e => (e.target.value === '__edit' ? setListEditor('category') : change({bucket: e.target.value as TaskBucket}))} value={bucketOf(value)}>
                  {categories.map(b => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                  <option disabled>──────────</option>
                  <option value="__edit">Add or edit categories…</option>
                </select>
                {editButton('Edit the categories', 'category')}
              </div>
            </div>
            <div className={styles.prop} data-prop="links">
              <label htmlFor={`${prefix}-links`}>Linked to</label>
              <LinkPicker
                extras={extraLinksOf(value)}
                id={`${prefix}-links`}
                main={vendorOf(value) || (vendorIdOf(value) ? {_id: vendorIdOf(value)!, name: ''} : null)}
                onChange={(main, extras) => change({alsoLinkedTo: extras, vendorSectionId: main, ...(main ? {taskGroupId: null} : {})})}
              />
            </div>
            {!vendorIdOf(value) && (
              <div className={styles.prop} data-prop="group">
                <label htmlFor={`${prefix}-group`}>My group</label>
                <div className={styles.inline}>
                  <select id={`${prefix}-group`} onChange={e => (e.target.value === '__edit' ? setListEditor('group') : change({taskGroupId: e.target.value || null}))} value={value.taskGroupId || ''}>
                    <option value="">{taskGroups === null ? 'Loading…' : 'No group'}</option>
                    {(taskGroups || []).map(g => (
                      <option key={g._id} value={g._id}>
                        {g.name}
                      </option>
                    ))}
                    <option disabled>──────────</option>
                    <option value="__edit">Add or edit groups…</option>
                  </select>
                  {editButton('Edit your groups', 'group')}
                </div>
              </div>
            )}
            <div className={styles.prop} data-prop="assignee">
              <label htmlFor={`${prefix}-assignee`}>Assigned to</label>
              <div className={styles.inline}>
                <PersonPicker id={`${prefix}-assignee`} onChange={person => change({assignedTo: person})} onEditList={() => setListEditor('staff')} value={value.assignedTo} />
                {editButton('Edit the Assigned to list', 'staff')}
              </div>
            </div>
            <div className={styles.prop}>
              <span>Note</span>
              <div className={styles.links}>
                {linkedId ? (
                  <>
                    <button onClick={() => (openNote ? openNote(linkedId) : window.location.assign(`/notes?pageId=${encodeURIComponent(linkedId)}`))} type="button">
                      <FileText size={14} />
                      <span>{linkedTitle || 'Open note'}</span>
                    </button>
                    <button aria-label="Unlink note" className={styles.edit} data-tip="Unlink note" onClick={() => change({sourcePageId: null})} type="button">
                      <X size={14} />
                    </button>
                  </>
                ) : (
                  <>
                    {note && (
                      <button onClick={() => change({sourcePageId: {_id: note.id, title: note.title}})} type="button">
                        Link current note
                      </button>
                    )}
                    <button onClick={() => setIsLinking(true)} type="button">
                      Choose a note
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className={styles.section}>
            <label className={styles.label} htmlFor={`${prefix}-notes`}>
              Description
            </label>
            <textarea id={`${prefix}-notes`} onChange={e => change({notes: e.target.value})} placeholder="Add context, a plan, or a useful detail" rows={variant === 'panel' ? 4 : 3} value={value.notes || ''} />
            <label className={styles.subLabel} htmlFor={`${prefix}-subject`}>
              Email subject
            </label>
            <div className={styles.inline}>
              <input id={`${prefix}-subject`} onChange={e => change({emailSubject: e.target.value})} placeholder="Paste it here to find the emails in Outlook" value={value.emailSubject || ''} />
              <CopySubjectButton subject={value.emailSubject} />
            </div>
          </div>

          <div className={styles.section} data-prop="steps">
            <div className={styles.steps}>
              <span>Checklist</span>
              {steps.length > 0 && (
                <>
                  <i>
                    <b style={{['--done' as string]: stepsDone / steps.length}} />
                  </i>
                  <small>
                    {stepsDone}/{steps.length}
                  </small>
                </>
              )}
            </div>
            {steps.map((item, index) => (
              <div className={styles.step} key={item._id || index}>
                <input aria-label={`Complete ${item.title}`} checked={item.isCompleted} onChange={e => setSteps(steps.map((entry, i) => (i === index ? {...entry, isCompleted: e.target.checked} : entry)))} type="checkbox" />
                <AutoGrowText aria-label={`Checklist item ${index + 1}`} data-done={item.isCompleted} onChange={e => setSteps(steps.map((entry, i) => (i === index ? {...entry, title: oneLine(e.target.value)} : entry)))} value={item.title} />
                <button aria-label={`Remove ${item.title}`} onClick={() => setSteps(steps.filter((_, i) => i !== index))} title="Remove" type="button">
                  <X size={14} />
                </button>
              </div>
            ))}
            <div className={styles.addStep}>
              <Plus size={15} />
              <input
                aria-label="New checklist item"
                onChange={e => change({}, e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    addSteps(step);
                  }
                }}
                onPaste={e => {
                  const text = e.clipboardData.getData('text');
                  if (!/\n/.test(text.trim())) return;
                  e.preventDefault();
                  e.stopPropagation();
                  addSteps(text);
                }}
                placeholder="Add a step, or paste a list"
                value={step}
              />
              {step.trim() && (
                <button aria-label="Add checklist item" onClick={() => addSteps(step)} type="button">
                  Add
                </button>
              )}
            </div>
          </div>

          <div className={styles.section}>
            <TaskAttachments pendingKey={task ? undefined : key} task={task} />
          </div>

          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}
        </fieldset>
        <div className={styles.save}>
          <span role="status">{statusText}</span>
          <button className={`${ui.btn} ${ui.primary}`} disabled={isPending || (!!task && !isDirty)} title="Ctrl+Enter" type="submit">
            <Check />
            {task ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
      {task && (
        <div className={styles.actions}>
          <button disabled={isPending} onClick={() => void act(() => api.update(task._id, {isArchived: !task.isArchived}), true)} type="button">
            <Archive size={14} />
            {task.isArchived ? 'Restore' : 'Archive'}
          </button>
          <button disabled={isPending} onClick={() => void act(() => duplicate(task))} type="button">
            <Copy size={14} />
            Duplicate
          </button>
          <button data-danger disabled={isPending} onClick={() => void remove(task)} type="button">
            <Trash2 size={14} />
            Delete
          </button>
        </div>
      )}
      {listEditor === 'staff' && <StaffListWindow onClose={() => setListEditor(null)} />}
      {listEditor === 'category' && <CategoryListWindow onClose={() => setListEditor(null)} />}
      {listEditor === 'group' && <GroupListWindow onClose={() => setListEditor(null)} />}
      {isLinking && (
        <NoteLinkModal
          onClose={() => setIsLinking(false)}
          onLinked={page => {
            change({sourcePageId: page});
            setIsLinking(false);
          }}
          taskTitle={value.title || 'New note'}
        />
      )}
    </div>
  );
}
export default TaskEditor;
