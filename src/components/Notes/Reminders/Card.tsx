'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the card is memoized; it is drawn again only when its reminder or a flag changes */
import {useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {ChevronRight, MoreHorizontal, Star} from 'lucide-react';
import React from 'react';

import {Tick} from '../../Tasks/TaskRow';
import styles from './Card.module.css';
import {itemKeys} from './keys';
import {gistOf, hasMore, isDone, type LaneId, stepsText} from './model';
import More from './More';
import {Category, Due, Files, Marks, NoteLink, PriorityFact, toneOf} from './parts';
import {Fold, type ItemProps, StarButton} from './Row';

/** What is on a card: the title on as many lines as it needs, and the facts it has under it. */
function Face({isOpen, isStarred, isTouch, on, task}: ItemProps) {
  const [gist, steps] = [gistOf(task), stepsText(task)];
  const piece = {isPlain: isTouch, on, task};
  return (
    <>
      <Tick onToggle={on.toggle} task={task} />
      <button className={styles.title} data-name onClick={() => on.edit(task)} type="button">
        {task.title}
      </button>
      <span className={styles.tools}>
        {!gist && (!isTouch || hasMore(task)) && <Fold className={`${styles.tool} ${styles.fold}`} isOpen={isOpen} on={on} task={task} />}
        <button aria-haspopup="menu" aria-label={`More for ${task.title}`} className={styles.tool} data-tip="More" onClick={e => on.menu(e, task)} type="button">
          <MoreHorizontal />
        </button>
        {!isTouch && <StarButton className={styles.tool} isStarred={isStarred} on={on} task={task} />}
      </span>
      <span className={styles.facts}>
        {isTouch && isStarred && <Star aria-label="Starred" className={styles.starred} role="img" />}
        <Due {...piece} />
        <PriorityFact {...piece} />
        <Category {...piece} />
        <Files isPlain={isTouch} task={task} />
        <Marks task={task} />
        <NoteLink {...piece} />
      </span>
      {gist && (
        <button aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} more of ${task.title}${steps ? `: ${steps} steps done` : ''}`} className={styles.steps} onClick={() => on.toggleFold(task)} type="button">
          <ChevronRight /> {steps && <b>{steps}</b>} <span>{isOpen ? 'Less' : gist}</span>
        </button>
      )}
      {isOpen && (!isTouch || hasMore(task)) && (
        <div className={styles.unfolded} data-more>
          <More on={on} task={task} />
        </div>
      )}
    </>
  );
}

/** One reminder on the board. Drag it, or press the space bar and use the arrows. */
const Card = React.memo(function Card({lane, ...props}: Omit<ItemProps, 'lane'> & {lane: LaneId}) {
  const {isCurrent, isOpen, isTouch, on, task} = props;
  const {attributes, isDragging, listeners, setActivatorNodeRef, setNodeRef, transform, transition} = useSortable({data: {lane}, disabled: isDone(task), id: task._id});
  return (
    <li data-id={task._id} ref={setNodeRef} style={{transform: CSS.Translate.toString(transform), transition}}>
      <div
        {...listeners}
        aria-current={isCurrent}
        aria-describedby={attributes['aria-describedby']}
        aria-label={task.title}
        className={styles.card}
        data-card
        data-done={isDone(task)}
        data-dragging={isDragging}
        data-touch={isTouch}
        onContextMenu={e => {
          // Holding a finger on it picks it up
          if (isTouch) e.preventDefault();
          else if (!(e.target as Element).closest('[data-more]')) on.menu(e, task);
        }}
        onKeyDown={e => {
          if (isDragging || (e.target as Element).closest('[data-more]')) return;
          listeners?.onKeyDown?.(e);
          itemKeys(e, task, isOpen, on);
        }}
        ref={setActivatorNodeRef}
        role="group"
        style={isCurrent ? undefined : toneOf(task)}
        tabIndex={0}>
        <Face {...props} />
      </div>
    </li>
  );
});
export default Card;

/** The one in the hand. */
export const Held = ({width, ...props}: ItemProps & {width?: number}) => (
  <div className={`${styles.card} ${styles.held}`} data-touch={props.isTouch} style={{...toneOf(props.task), width}}>
    <Face {...props} />
  </div>
);
