'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one menu at a time */
import {Archive, ArchiveRestore, CalendarDays, Check, ChevronRight, CircleDashed, Flag, FolderKanban, Layers, Trash2, UserRound, X} from 'lucide-react';
import React, {useState} from 'react';

import {askFirst, notify} from '../Notes/shell/feedback';
import {Anchor, IconType, Popover} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import {api} from './api';
import {FileUnder} from './FileUnder';
import {saveTaskChanges} from './taskActions';
import {assignable, initialsOf, useStaffList, useTaskCategories, useTaskGroups, useVendorOptions} from './TaskExtras';
import styles from './TaskQuickMenu.module.css';
import {bucketOf, colorOf, colorPatch, Status, statusOf, Task, TASK_BUCKETS, TASK_COLOR_KEYS, TASK_COLORS, vendorIdOf, vendorOf} from './types';

type Part = 'category' | 'priority' | 'status' | 'due' | 'assign' | 'group';

const PRIORITIES: {color: string; key: Task['priority']; label: string}[] = [
  {color: '#cf3a2c', key: 'High', label: 'High'},
  {color: '#c27c0e', key: 'Medium', label: 'Medium'},
  {color: '#3f78c8', key: 'Low', label: 'Low'},
  {color: '#c3ccc5', key: 'None', label: 'No priority'},
];
const STATUSES: {key: Status; label: string}[] = [
  {key: 'todo', label: 'To do'},
  {key: 'in-progress', label: 'In progress'},
  {key: 'done', label: 'Done'},
];

/** Due date N days from today at 5pm (the same default quick add uses). */
function dueIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(17, 0, 0, 0);
  return d.toISOString();
}
const toNextMonday = () => (8 - new Date().getDay()) % 7 || 7;
const DUES: {days: () => number; label: string; notice: string}[] = [
  {days: () => 0, label: 'Today', notice: 'Due today'},
  {days: () => 1, label: 'Tomorrow', notice: 'Due tomorrow'},
  {days: toNextMonday, label: 'Next Monday', notice: 'Due next Monday'},
  {days: () => 7, label: 'In a week', notice: 'Due in a week'},
];

interface Props {
  anchor: Anchor;
  /** What can only be done where the menu was opened */
  extra?: {Icon: IconType; label: string; onSelect: () => void};
  onClose: () => void;
  onNotice?: (text: string) => void;
  task: Task;
}

/**
 * Everything you'd change about a task without opening it: colour, status, priority, due date, what it
 * belongs to, who it's assigned to, archive and delete. Hangs from the "…" button or the pointer.
 */
export default function TaskQuickMenu({anchor, extra, onClose, onNotice = notify, task}: Props) {
  const allStaff = useStaffList();
  const links = useVendorOptions();
  const groups = useTaskGroups();
  useTaskCategories();
  const staff = allStaff && assignable(allStaff);
  const [part, setPart] = useState<Part | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (action: () => Promise<unknown>, notice: string) => {
    setIsSaving(true);
    setError(null);
    try {
      await action();
      onNotice(notice);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Not saved. Try again.');
      setIsSaving(false);
    }
  };
  const update = (patch: Record<string, unknown>, notice: string) => void apply(() => api.change(task, patch), notice);
  const remove = async () => {
    onClose();
    if (!(await askFirst({body: 'This can’t be undone.', confirmLabel: 'Delete', danger: true, title: `Delete “${task.title}”?`}))) return;
    await api.remove(task._id).then(
      () => onNotice('Task deleted'),
      () => notify('The task wasn’t deleted. Try again.', {tone: 'error'}),
    );
  };

  const category = bucketOf(task);
  const status = statusOf(task);
  const color = colorOf(task);
  const assigned = task.assignedTo?.name || '';
  const linkId = vendorIdOf(task);
  const place = linkId ? links?.find(l => l._id === linkId)?.name || vendorOf(task)?.name || 'Linked' : groups?.find(g => g._id === task.taskGroupId)?.name || 'None';

  const item = (key: Part, Icon: typeof Flag, label: string, value: React.ReactNode, options: React.ReactNode) => (
    <>
      <button aria-expanded={part === key} className={styles.item} onClick={() => setPart(part === key ? null : key)} type="button">
        <Icon />
        <span>{label}</span>
        <small>{value}</small>
        <ChevronRight className={styles.chevron} />
      </button>
      {part === key && (
        <div className={styles.options} data-part={key}>
          {options}
        </div>
      )}
    </>
  );
  const option = (key: string, isOn: boolean, label: React.ReactNode, onPick: () => void) => (
    <button aria-pressed={isOn} className={styles.option} key={key} onClick={isOn ? onClose : onPick} type="button">
      {label}
      {isOn && <Check />}
    </button>
  );
  const dot = (background: string, label: string) => (
    <>
      <i style={{background}} />
      <span>{label}</span>
    </>
  );

  return (
    <Popover anchor={anchor} label={`Change ${task.title}`} onClose={onClose} role="menu" width={252}>
      <div className={styles.menu} data-saving={isSaving} onClick={e => e.stopPropagation()}>
        <p className={styles.name} title={task.title}>
          {task.title}
        </p>
        <div aria-label="Colour" className={styles.colors} role="group">
          <button aria-label="No colour" aria-pressed={!color} className={styles.none} onClick={() => update(colorPatch(null), 'Colour removed')} title="No colour" type="button">
            <X />
          </button>
          {TASK_COLOR_KEYS.map(key => (
            <button
              aria-label={TASK_COLORS[key].label}
              aria-pressed={color === key}
              key={key}
              onClick={() => update(colorPatch(key), `Coloured ${TASK_COLORS[key].label.toLowerCase()}`)}
              style={{background: TASK_COLORS[key].dot, ['--ring' as string]: TASK_COLORS[key].dot}}
              title={TASK_COLORS[key].label}
              type="button"
            />
          ))}
        </div>

        {item(
          'status',
          CircleDashed,
          'Status',
          STATUSES.find(s => s.key === status)?.label,
          STATUSES.map(s =>
            option(s.key, s.key === status, s.label, () => {
              void apply(
                async () => {
                  const result = await saveTaskChanges(task, {isCompleted: s.key === 'done', status: s.key});
                  if (result.warning) throw new Error(result.warning);
                },
                s.key === 'done' ? 'Task completed' : `Marked ${s.label.toLowerCase()}`,
              );
            }),
          ),
        )}
        {item(
          'priority',
          Flag,
          'Priority',
          task.priority || 'None',
          PRIORITIES.map(p => option(p.key, p.key === (task.priority || 'None'), dot(p.color, p.label), () => update({priority: p.key}, p.key === 'None' ? 'Priority removed' : `${p.label} priority`))),
        )}
        {item(
          'due',
          CalendarDays,
          'Due',
          task.dueDate ? new Date(task.dueDate).toLocaleDateString(undefined, {day: 'numeric', month: 'short'}) : 'None',
          <>
            {DUES.map(due => option(due.label, false, due.label, () => update({dueDate: dueIn(due.days())}, due.notice)))}
            <label className={styles.pick}>
              Date
              <input
                className={ui.field}
                onChange={e => {
                  if (!e.target.value) return;
                  const d = new Date(`${e.target.value}T17:00:00`);
                  update({dueDate: d.toISOString()}, `Due ${d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'})}`);
                }}
                type="date"
              />
            </label>
            {task.dueDate && option('none', false, 'No due date', () => update({dueDate: null}, 'Due date cleared'))}
          </>,
        )}
        {item(
          'group',
          FolderKanban,
          'Belongs to',
          place,
          <FileUnder
            onDone={notice => {
              if (notice) onNotice(notice);
              onClose();
            }}
            task={task}
          />,
        )}
        {item(
          'category',
          Layers,
          'Category',
          TASK_BUCKETS.find(b => b.key === category)?.short,
          TASK_BUCKETS.map(b => option(b.key, b.key === category, dot(b.color, b.label), () => update({bucket: b.key}, `Moved to ${b.label}`))),
        )}
        {item(
          'assign',
          UserRound,
          'Assigned to',
          assigned || 'No one',
          <>
            {staff === null && <p className={styles.hint}>Loading…</p>}
            {staff !== null && !staff.length && <p className={styles.hint}>Add people under “Assigned to” in a task’s details.</p>}
            {assigned && option('none', false, 'Not assigned', () => update({assignedTo: null}, 'Unassigned'))}
            {(staff || []).map(p =>
              option(
                p._id,
                task.assignedTo?.staffId ? task.assignedTo.staffId === p._id : assigned.toLowerCase() === p.name.toLowerCase(),
                <>
                  <b>{initialsOf(p.name)}</b>
                  <span>{p.name}</span>
                </>,
                () => update({assignedTo: {email: p.email || '', name: p.name, staffId: p._id}}, `Assigned to ${p.name}`),
              ),
            )}
          </>,
        )}
        <hr />
        {extra && (
          <button
            className={styles.item}
            onClick={() => {
              onClose();
              extra.onSelect();
            }}
            type="button">
            <extra.Icon />
            <span>{extra.label}</span>
          </button>
        )}
        <button className={styles.item} onClick={() => update({isArchived: !task.isArchived}, task.isArchived ? 'Back in your list' : 'Archived')} type="button">
          {task.isArchived ? <ArchiveRestore /> : <Archive />}
          <span>{task.isArchived ? 'Unarchive' : 'Archive'}</span>
        </button>
        <button className={styles.item} data-danger onClick={() => void remove()} type="button">
          <Trash2 />
          <span>Delete</span>
        </button>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Popover>
  );
}
