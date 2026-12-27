'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the line is memoized; it is drawn again only when its reminder or a flag changes */
import {ChevronRight, MoreHorizontal, Star, Trash2} from 'lucide-react';
import React from 'react';

import {Tick} from '../../Tasks/TaskRow';
import type {Task} from '../../Tasks/types';
import {itemKeys} from './keys';
import styles from './List.module.css';
import type {On} from './menus';
import {gistOf, hasMore, isDone, stepsText} from './model';
import More from './More';
import {Category, Due, Files, Marks, NoteLink, PriorityFact, toneOf} from './parts';

export interface ItemProps {
  /** It is the one in the form beside the list */
  isCurrent?: boolean;
  /** Its steps, notes and files are shown */
  isOpen: boolean;
  isStarred: boolean;
  /** Big enough for a finger, with everything else in the menu */
  isTouch: boolean;
  /** The column it is in, when that is worth a word */
  lane?: string;
  on: On;
  task: Task;
}
export const Fold = ({className, isOpen, on, task}: {className: string; isOpen: boolean; on: On; task: Task}) => (
  <button aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} more of ${task.title}`} className={className} data-empty={!isOpen && !hasMore(task)} data-tip={isOpen ? 'Fold' : hasMore(task) ? 'Steps, notes and files' : 'Add steps'} onClick={() => on.toggleFold(task)} type="button">
    <ChevronRight />
  </button>
);
export const StarButton = ({className, isStarred, on, task}: {className: string; isStarred: boolean; on: On; task: Task}) => (
  <button aria-label={`Star ${task.title}`} aria-pressed={isStarred} className={className} data-star data-tip={isStarred ? 'Remove the star' : 'Star'} data-tip-keys="S" onClick={() => on.toggleStar(task)} type="button">
    <Star />
  </button>
);

/** One reminder on one line: tick, title and next step, then the note it came from, category, priority and day in columns. */
const Row = React.memo(function Row({isCurrent, isOpen, isStarred, isTouch, isUnderNote, lane, on, task}: ItemProps & {isUnderNote: boolean}) {
  const [done, gist, steps] = [isDone(task), gistOf(task), stepsText(task)];
  const piece = {hasPlace: true, isPlain: isTouch, on, task};
  return (
    <li className={styles.item} data-id={task._id}>
      <div aria-current={isCurrent} className={styles.row} data-done={done} data-row onContextMenu={e => on.menu(e, task)} onKeyDown={e => itemKeys(e, task, isOpen, on)} style={isCurrent ? undefined : toneOf(task)} tabIndex={0}>
        {(!isTouch || hasMore(task)) && <Fold className={styles.fold} isOpen={isOpen} on={on} task={task} />}
        <Tick onToggle={on.toggle} task={task} />
        <span className={styles.name}>
          <button className={styles.title} data-name onClick={() => on.edit(task)} type="button">
            {task.title}
          </button>
          <span className={styles.facts}>
            {isTouch && isStarred && <Star aria-label="Starred" className={styles.starred} role="img" />}
            {isTouch && <Due {...piece} />}
            {isTouch && <PriorityFact {...piece} />}
            {steps && <span className={styles.steps}>{steps}</span>}
            {isTouch && <NoteLink {...piece} isUnderNote={isUnderNote} />}
            <Files isPlain={isTouch} task={task} />
            <Marks lane={lane} task={task} />
            {gist && !isOpen && !isTouch && <span className={styles.gist}>{gist}</span>}
          </span>
          {!isTouch && (
            <span className={styles.tools}>
              {!done &&
                [1, 3, 7].map(n => {
                  const label = `${n} day${n === 1 ? '' : 's'} later`;
                  return (
                    <button aria-label={`${label}: ${task.title}`} className={styles.tool} data-tip={label} key={n} onClick={() => on.addDays(task, n)} type="button">
                      +{n}
                    </button>
                  );
                })}
              <button aria-label={`Delete ${task.title}`} className={styles.tool} data-tip="Delete" data-tip-keys="Del" onClick={() => on.remove(task)} type="button">
                <Trash2 />
              </button>
            </span>
          )}
        </span>
        {!isTouch && (
          <>
            <span className={styles.note}>
              <NoteLink {...piece} isUnderNote={isUnderNote} />
            </span>
            <span className={styles.category}>
              <Category {...piece} />
            </span>
            <span className={styles.priority}>
              <PriorityFact {...piece} />
            </span>
            <span className={styles.due}>
              <Due {...piece} />
            </span>
          </>
        )}
        {!isTouch && <StarButton className={`${styles.tool} ${styles.star}`} isStarred={isStarred} on={on} task={task} />}
        <button aria-haspopup="menu" aria-label={`More for ${task.title}`} className={`${styles.tool} ${styles.menu}`} data-tip="More" onClick={e => on.menu(e, task)} type="button">
          <MoreHorizontal />
        </button>
      </div>
      {isOpen && (!isTouch || hasMore(task)) && <More on={on} task={task} />}
    </li>
  );
});
export default Row;
