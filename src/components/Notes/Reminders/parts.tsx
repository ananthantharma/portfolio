'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small pieces; the lines and cards they are in are memoized */
import {CalendarPlus, FileText, Flag, Paperclip, Tag} from 'lucide-react';
import React from 'react';

import {AttachmentChip} from '../../Tasks/TaskAttachments';
import {completedTime, type Task, TASK_COLORS} from '../../Tasks/types';
import type {On} from './menus';
import {categoryLabel, dueDay, dueText, isDone, noteOf, priorityOf, shortDay, tabOf} from './model';
import styles from './parts.module.css';

interface Piece {
  /** On a line in columns: an empty place offers to fill it */
  hasPlace?: boolean;
  /** For a finger they are only there to read: everything is in the menu */
  isPlain: boolean;
  on: On;
  task: Task;
}

export function Due({hasPlace, isPlain, on, task}: Piece) {
  if (isDone(task)) return <span className={styles.fact}>{shortDay(completedTime(task))}</span>;
  const day = dueDay(task.dueDate);
  const {long, text, tone} = dueText(day);
  if (!day && !hasPlace) return null;
  if (isPlain) return day ? <span className={styles.fact} data-tone={tone}>{text}</span> : null;
  return (
    <button aria-label={`Due date of ${task.title}: ${text}`} className={styles.fact} data-at="due" data-empty={!day} data-tip={long} data-tip-keys="D" data-tone={tone} onClick={e => on.due(e, task)} type="button">
      {day ? text : <CalendarPlus />}
    </button>
  );
}

export function PriorityFact({hasPlace, isPlain, on, task}: Piece) {
  const priority = priorityOf(task.priority);
  const has = priority !== 'None';
  if (!has && !hasPlace) return null;
  const shown = has ? (
    <>
      <i className={styles.dot} data-priority={priority} /> {priority}
    </>
  ) : (
    <Flag />
  );
  if (isPlain) return has ? <span className={styles.fact}>{shown}</span> : null;
  return (
    <button aria-label={`Priority of ${task.title}: ${priority}`} className={styles.fact} data-at="priority" data-empty={!has} data-tip={has ? `${priority} priority` : 'Priority'} data-tip-keys="P" onClick={e => on.priority(e, task)} type="button">
      {shown}
    </button>
  );
}

export function Category({hasPlace, isPlain, on, task}: Piece) {
  const text = categoryLabel(task.category);
  if (!text && !hasPlace) return null;
  if (isPlain) return text ? <span className={styles.fact}>{text}</span> : null;
  return (
    <button aria-label={`Category of ${task.title}: ${text || 'None'}`} className={styles.fact} data-at="category" data-empty={!text} data-tip="Category" onClick={e => on.category(e, task)} type="button">
      {text ? <span>{text}</span> : <Tag />}
    </button>
  );
}

/** The note it came from. Under a heading with that note's name, the tab says more. */
export function NoteLink({isPlain, isUnderNote, on, task}: Piece & {isUnderNote?: boolean}) {
  const note = noteOf(task);
  if (!note) return null;
  const tab = tabOf(task) && task.tabName ? task.tabName : '';
  const text = isUnderNote ? tab : note.title;
  if (!text) return null;
  if (isPlain)
    return (
      <span className={styles.fact} data-kind="note">
        <FileText /> <span>{text}</span>
      </span>
    );
  return (
    <button aria-label={`Open the note ${note.title}${tab ? `, ${tab}` : ''}`} className={styles.fact} data-kind="note" data-tip={`Open ${note.title}${tab ? ` › ${tab}` : ''}`} onClick={() => on.openNote(task)} type="button">
      <FileText /> <span>{text}</span>
    </button>
  );
}

export function Files({isPlain, task}: Pick<Piece, 'isPlain' | 'task'>) {
  const n = task.attachments?.length || 0;
  if (!n) return null;
  if (!isPlain) return <AttachmentChip className={`${styles.fact} ${styles.files}`} size={13} task={task} />;
  return (
    <span className={styles.fact}>
      <Paperclip /> {n}
    </span>
  );
}

/** What sets it apart from an ordinary one. */
export function Marks({lane, task}: {lane?: string; task: Task}) {
  return (
    <>
      {lane && <span className={styles.mark} data-mark>{lane}</span>}
      {task.isArchived && <span className={styles.mark} data-mark>Archived</span>}
      {task.isTemplate && <span className={styles.mark} data-mark>Template</span>}
      {task.aiGenerated && (
        <span className={styles.mark} data-mark data-tip="Written by AI">
          AI
        </span>
      )}
    </>
  );
}

/** The colours a coloured one gives its line or card, as variables for the styles. */
export const toneOf = (task: Task) =>
  task.neonColor && TASK_COLORS[task.neonColor] ? ({['--row-bg' as string]: TASK_COLORS[task.neonColor].bg, ['--row-ink' as string]: TASK_COLORS[task.neonColor].ink} as React.CSSProperties) : undefined;
