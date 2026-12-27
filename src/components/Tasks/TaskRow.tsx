'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small pieces; the row itself is memoized */
import {Check, MoreHorizontal, Palette, X} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {notify} from '../Notes/shell/feedback';
import {Anchor, Popover} from '../Notes/shell/Menu';
import {api} from './api';
import {AttachmentChip} from './TaskAttachments';
import styles from './TaskRow.module.css';
import {colorOf, colorPatch, daysUntil, formatDue, statusOf, Task, TASK_COLOR_KEYS, TASK_COLORS, TaskColor} from './types';

/** Saves a task's colour; the list updates as soon as the server answers. */
export async function setTaskColor(task: Task, color: TaskColor | null) {
  if (colorOf(task) === color) return;
  await api
    .update(task._id, colorPatch(color))
    .catch(() => notify('The colour wasn’t saved. Try again.', {tone: 'error'}));
}

/** "Complete Order chairs, high priority": what the round button on a task does. */
export const tickLabel = (task: Task) =>
  `${statusOf(task) === 'done' ? 'Reopen' : 'Complete'} ${task.title}${task.priority && task.priority !== 'None' ? `, ${task.priority.toLowerCase()} priority` : ''}`;

/** The round button that completes a task. Its ring shows the priority. */
export function Tick({isBusy, onToggle, task}: {isBusy?: boolean; onToggle: (task: Task) => void; task: Task}) {
  const isDone = statusOf(task) === 'done';
  const priority = task.priority && task.priority !== 'None' ? task.priority : undefined;
  return (
    <button
      aria-label={tickLabel(task)}
      aria-pressed={isDone}
      className={styles.tick}
      data-priority={isDone ? undefined : priority}
      disabled={isBusy}
      onClick={e => {
        e.stopPropagation();
        onToggle(task);
      }}
      onPointerDown={e => e.stopPropagation()}
      title={priority && !isDone ? `${priority} priority` : undefined}
      type="button">
      <Check strokeWidth={3.5} />
    </button>
  );
}

/** The eight colours (and "none") in a small floating panel. */
export function ColorMenu({anchor, onClose, task}: {anchor: Anchor; onClose: () => void; task: Task}) {
  const current = colorOf(task);
  const pick = (color: TaskColor | null) => {
    onClose();
    void setTaskColor(task, color);
  };
  return (
    <Popover align="end" anchor={anchor} label={`Colour for ${task.title}`} onClose={onClose} role="menu" sheet={false}>
      <div className={styles.colors}>
        <button aria-checked={!current} aria-label="No colour" className={styles.none} onClick={() => pick(null)} role="menuitemradio" title="No colour (0)" type="button">
          <X />
        </button>
        {TASK_COLOR_KEYS.map((key, i) => (
          <button
            aria-checked={current === key}
            aria-label={TASK_COLORS[key].label}
            key={key}
            onClick={() => pick(key)}
            role="menuitemradio"
            style={{background: TASK_COLORS[key].dot, ['--ring' as string]: TASK_COLORS[key].dot}}
            title={`${TASK_COLORS[key].label} (${i + 1})`}
            type="button"
          />
        ))}
      </div>
    </Popover>
  );
}

/** A small palette button that opens the colours. */
export function ColorButton({className = '', task}: {className?: string; task: Task}) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const color = colorOf(task);
  return (
    <>
      <button
        aria-expanded={isOpen}
        aria-label={`Colour for ${task.title}`}
        className={`${styles.tool} ${className}`}
        onClick={e => {
          e.stopPropagation();
          setIsOpen(open => !open);
        }}
        onPointerDown={e => e.stopPropagation()}
        ref={button}
        title="Colour"
        type="button">
        {color ? <span className={styles.dot} style={{background: TASK_COLORS[color].dot}} /> : <Palette />}
      </button>
      {isOpen && button.current && <ColorMenu anchor={button.current} onClose={() => setIsOpen(false)} task={task} />}
    </>
  );
}

/** The colours a coloured task gives its row, as variables for the styles. */
export function toneOf(task: Task) {
  const color = colorOf(task);
  if (!color) return undefined;
  return {['--row-bg' as string]: TASK_COLORS[color].bg, ['--row-ink' as string]: TASK_COLORS[color].ink} as React.CSSProperties;
}

/** Background tint for a coloured task in the larger lists and boards. */
export function tintStyle(task: Task): React.CSSProperties | undefined {
  const color = colorOf(task);
  return color ? {background: TASK_COLORS[color].bg, borderColor: `${TASK_COLORS[color].dot}66`} : undefined;
}

/** Keys on a focused row: Enter opens it, 1-8 colour it, 0 clears the colour. */
export function rowKeys(e: React.KeyboardEvent, task: Task, onOpen: (task: Task) => void) {
  if (e.target !== e.currentTarget) return;
  if (e.key === 'Enter') onOpen(task);
  else if (/^[0-8]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    const n = Number(e.key);
    void setTaskColor(task, n ? TASK_COLOR_KEYS[n - 1] : null);
  }
}

/** When a task is due, in a word; late ones show their date in red rather than a long "41d overdue". */
export function DueText({task}: {task: Task}) {
  if (!task.dueDate) return null;
  const days = daysUntil(task.dueDate);
  const isLate = days !== null && days < 0;
  const date = new Date(task.dueDate);
  return (
    <span
      data-late={isLate}
      data-today={days === 0}
      title={`${isLate ? `${-days} day${days === -1 ? '' : 's'} overdue · ` : ''}Due ${date.toLocaleDateString(undefined, {day: 'numeric', month: 'long', weekday: 'long'})}`}>
      {isLate ? date.toLocaleDateString('en-US', {day: 'numeric', month: 'short'}) : formatDue(task.dueDate)}
    </span>
  );
}

export type MenuPoint = {x: number; y: number};

/**
 * One task on a single line: tick, title, due date and files. The row takes the task's colour.
 * Everything else about it is in the "…" menu, which a right-click opens too.
 */
const TaskRow = React.memo(function TaskRow({
  completedLabel,
  hasDraft,
  isBusy,
  isMenuOpen,
  isSelected,
  onMenu,
  onOpen,
  onToggle,
  task,
}: {
  completedLabel?: string;
  hasDraft?: boolean;
  isBusy?: boolean;
  isMenuOpen?: boolean;
  isSelected?: boolean;
  onMenu: (task: Task, at: Anchor) => void;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  task: Task;
}) {
  const isDone = statusOf(task) === 'done';
  return (
    <div
      className={styles.row}
      data-done={isDone}
      data-menu={isMenuOpen}
      data-selected={isSelected}
      data-task-row
      onContextMenu={e => {
        e.preventDefault();
        onMenu(task, {x: e.clientX, y: e.clientY});
      }}
      onKeyDown={e => rowKeys(e, task, onOpen)}
      style={toneOf(task)}
      tabIndex={0}>
      <Tick isBusy={isBusy} onToggle={onToggle} task={task} />
      <button className={styles.title} data-task-title onClick={() => onOpen(task)} title={task.title} type="button">
        {task.title}
        {hasDraft && <em className={styles.draft} title="Changes not saved yet" />}
      </button>
      <span className={styles.meta}>
        {isDone && completedLabel ? <span>{completedLabel}</span> : !isDone && <DueText task={task} />}
        <AttachmentChip size={12} task={task} />
      </span>
      <span className={styles.tools}>
        <ColorButton task={task} />
        <button aria-expanded={isMenuOpen} aria-label={`More for ${task.title}`} className={styles.tool} onClick={e => onMenu(task, e.currentTarget)} title="More" type="button">
          <MoreHorizontal />
        </button>
      </span>
    </div>
  );
});
export default TaskRow;
