'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the row is memoized; it is drawn again only when its task or a flag changes */
import {ChevronRight, FileText, FolderKanban, ListChecks, MoreHorizontal, Repeat} from 'lucide-react';
import React from 'react';

import type {Anchor} from '../../Notes/shell/Menu';
import {dayText} from '../../Notes/shell/time';
import {FileUnderButton} from '../FileUnder';
import {AttachmentChip} from '../TaskAttachments';
import TaskChecklist from '../TaskChecklist';
import {CopySubjectButton, initialsOf} from '../TaskExtras';
import {ColorButton, DueText, rowKeys, Tick, toneOf} from '../TaskRow';
import {bucketOf, categoryOf, completedTime, extraLinksOf, RECURRENCE_META, statusOf, subtaskProgress, Task, vendorOf} from '../types';
import {dragTask} from './drag';
import LaneIcon from './LaneIcon';
import {Group, groupKeyOf, groupOf, Names} from './model';
import styles from './view.module.css';

export interface TaskProps {
  hasDraft: boolean;
  isBusy: boolean;
  isMenuOpen: boolean;
  /** Fingers scroll the list; they don't drag rows */
  isTouch: boolean;
  names: Names;
  onMenu: (task: Task, at: Anchor) => void;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  /** Said by the heading already, or worth a word here */
  showsCategory: boolean;
  /** Not on the page of the person it was given to */
  showsPerson?: boolean;
  showsPlace: boolean;
  showsStatus: boolean;
  task: Task;
}

/** Where a task belongs, if anywhere. */
const placeOf = (task: Task, names: Names): Group | null => {
  const key = groupKeyOf(task, names);
  return key === 'none' ? null : groupOf(key, names, vendorOf(task)?.name);
};
const completedOn = (task: Task) => dayText(new Date(completedTime(task)));

/** The small facts about a task: shared by the rows and the cards. */
function Facts({names, showsCategory, showsPerson = true, showsPlace, showsStatus, task}: Pick<TaskProps, 'names' | 'showsCategory' | 'showsPerson' | 'showsPlace' | 'showsStatus' | 'task'>) {
  const place = placeOf(task, names);
  const others = extraLinksOf(task).map(link => names.links.get(link._id)?.name || link.name || 'Linked');
  const category = categoryOf(bucketOf(task));
  const freq = task.recurrence?.freq;
  return (
    <>
      {showsStatus && statusOf(task) === 'in-progress' && <span className={styles.doing}>In progress</span>}
      {showsCategory && category && (
        <span className={styles.fact} data-fact="category" title={`Category: ${category.label}`}>
          <i className={styles.dot} style={{background: category.color}} />
          <span>{category.short}</span>
        </span>
      )}
      {showsPlace && place && (
        <FileUnderButton className={`${styles.fact} ${styles.place}`} task={task}>
          <LaneIcon kind={place.kind} laneKey={place.key} />
          <span>{place.label}</span>
        </FileUnderButton>
      )}
      {others.length > 0 && (
        <span className={styles.fact} data-fact="others" title={`Also linked to ${others.join(', ')}`}>
          <span>+ {others.length === 1 ? others[0] : `${others.length} more`}</span>
        </span>
      )}
      {showsPerson && task.assignedTo?.name && (
        <span className={styles.person} title={`Assigned to ${task.assignedTo.name}`}>
          <b aria-hidden>{initialsOf(task.assignedTo.name)}</b>
          <span>{task.assignedTo.name.trim().split(/\s+/)[0]}</span>
        </span>
      )}
      {!!freq && freq !== 'none' && (
        <span className={styles.fact} data-fact="repeat" title={RECURRENCE_META[freq]}>
          <Repeat aria-label={RECURRENCE_META[freq]} role="img" />
        </span>
      )}
    </>
  );
}

interface LineProps extends TaskProps {
  /** To come to it from somewhere else */
  id?: string;
  isChecklistOpen: boolean;
  onChecklist: (id: string) => void;
}

/**
 * One task on one line. Less room, fewer facts: the row's styles drop the least important ones first.
 * The "…" button and a right-click open everything else; dragging the row files it somewhere else.
 */
const TaskLine = React.memo(function TaskLine({hasDraft, id, isBusy, isChecklistOpen, isMenuOpen, isTouch, names, onChecklist, onMenu, onOpen, onToggle, task, ...shows}: LineProps) {
  const isDone = statusOf(task) === 'done';
  const steps = subtaskProgress(task);
  const checklistLabel = `${isChecklistOpen ? 'Hide' : steps.total ? 'Show' : 'Add'} the checklist for ${task.title}`;
  return (
    <div className={styles.item} id={id}>
      <div
        className={styles.row}
        data-done={isDone}
        data-menu={isMenuOpen}
        data-task-row
        onContextMenu={e => {
          e.preventDefault();
          onMenu(task, {x: e.clientX, y: e.clientY});
        }}
        onKeyDown={e => rowKeys(e, task, onOpen)}
        style={toneOf(task)}
        tabIndex={0}
        {...(isTouch ? {} : dragTask(task._id))}>
        <button aria-expanded={isChecklistOpen} aria-label={checklistLabel} className={styles.fold} data-empty={!steps.total && !isChecklistOpen} onClick={() => onChecklist(task._id)} title={steps.total ? undefined : 'Add a checklist'} type="button">
          <ChevronRight />
        </button>
        <Tick isBusy={isBusy} onToggle={onToggle} task={task} />
        <span className={styles.name}>
          <button className={styles.title} data-task-title onClick={() => onOpen(task)} title={task.title} type="button">
            {task.title}
          </button>
          {task.hasPage && <FileText aria-label="Has a page" className={styles.paper} role="img" />}
          {hasDraft && <em className={styles.draft} title="Changes not saved yet" />}
          <span className={styles.tools}>
            <CopySubjectButton className={styles.tool} size={14} subject={task.emailSubject} />
            {!isDone && (
              <FileUnderButton className={styles.tool} task={task}>
                <FolderKanban aria-label={`Put ${task.title} under a project or group`} role="img" />
              </FileUnderButton>
            )}
            <ColorButton task={task} />
          </span>
        </span>
        <span className={styles.facts}>
          <Facts names={names} task={task} {...shows} />
          {steps.total > 0 && (
            <button aria-expanded={isChecklistOpen} aria-label={checklistLabel} className={styles.fact} data-full={steps.done === steps.total} onClick={() => onChecklist(task._id)} title={`${steps.done} of ${steps.total} done`} type="button">
              <ListChecks />
              {steps.done}/{steps.total}
            </button>
          )}
          <AttachmentChip className={styles.files} size={13} task={task} />
        </span>
        <span className={styles.due}>{isDone ? <span title="Completed">{completedOn(task)}</span> : <DueText task={task} />}</span>
        <button aria-expanded={isMenuOpen} aria-label={`More for ${task.title}`} className={`${styles.tool} ${styles.more}`} onClick={e => onMenu(task, e.currentTarget)} title="More" type="button">
          <MoreHorizontal />
        </button>
      </div>
      {isChecklistOpen && <TaskChecklist task={task} />}
    </div>
  );
});
export default TaskLine;

/** One task on a board: its title on as many lines as it needs, the facts under it. */
export const TaskCard = React.memo(function TaskCard({hasDraft, isBusy, isMenuOpen, isTouch, names, onMenu, onOpen, onToggle, task, ...shows}: TaskProps) {
  const isDone = statusOf(task) === 'done';
  const steps = subtaskProgress(task);
  return (
    <div
      className={styles.card}
      data-done={isDone}
      data-menu={isMenuOpen}
      data-task-row
      onClick={() => onOpen(task)}
      onContextMenu={e => {
        e.preventDefault();
        onMenu(task, {x: e.clientX, y: e.clientY});
      }}
      onKeyDown={e => rowKeys(e, task, onOpen)}
      style={toneOf(task)}
      tabIndex={0}
      {...(isTouch ? {} : dragTask(task._id))}>
      <Tick isBusy={isBusy} onToggle={onToggle} task={task} />
      <button
        className={styles.cardTitle}
        data-task-title
        onClick={e => {
          e.stopPropagation();
          onOpen(task);
        }}
        type="button">
        {task.title}
      </button>
      <button
        aria-expanded={isMenuOpen}
        aria-label={`More for ${task.title}`}
        className={`${styles.tool} ${styles.more}`}
        onClick={e => {
          e.stopPropagation();
          onMenu(task, e.currentTarget);
        }}
        title="More"
        type="button">
        <MoreHorizontal />
      </button>
      <span className={styles.cardFacts} onClick={e => e.stopPropagation()}>
        <span className={styles.due}>{isDone ? <span title="Completed">{completedOn(task)}</span> : <DueText task={task} />}</span>
        <Facts names={names} task={task} {...shows} />
        {steps.total > 0 && (
          <span className={styles.fact} data-full={steps.done === steps.total} title={`${steps.done} of ${steps.total} done`}>
            <ListChecks />
            {steps.done}/{steps.total}
          </span>
        )}
        <AttachmentChip className={styles.files} size={13} task={task} />
        {task.hasPage && <FileText aria-label="Has a page" className={styles.paper} role="img" />}
        {hasDraft && <em className={styles.draft} title="Changes not saved yet" />}
      </span>
    </div>
  );
});
