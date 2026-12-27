'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the cards are memoized */
import {type Announcements, DndContext, DragOverlay, useDroppable} from '@dnd-kit/core';
import {SortableContext, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {ChevronsLeft} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import type {Task} from '../../Tasks/types';
import Resizer from '../shell/Resizer';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './Board.module.css';
import Card, {Held} from './Card';
import {laneIn, laneKey, nearest, SLOWLY, useDragging} from './drag';
import {useKept} from './kept';
import type {On} from './menus';
import {byPlace, DONE_LANE, isUnfolded, type Lane, type LaneId, laneOf, LANES, lastDone, MANY, type Waiting} from './model';

type Widths = Partial<Record<LaneId, number>>;
type Folded = Partial<Record<LaneId, boolean>>;
export const NO_WIDTHS: Widths = {};
export const WIDTHS_KEY = 'todo_col_widths';
const NONE_FOLDED: Folded = {};
const NARROW = 240;
const WIDE = 800;

const DONE_ONLY = [DONE_LANE];

interface Props {
  /** The one that is in the form beside the board */
  current?: string;
  isTouch: boolean;
  on: On;
  /** The completed ones, in one wide column */
  onlyDone?: boolean;
  starred: string[];
  tasks: Task[];
  unfolded: Set<string>;
  waiting: Waiting;
}

/** The reminders in columns, in the order they were dragged into. */
export default function Board({current, isTouch, on, onlyDone = false, starred, tasks, unfolded, waiting}: Props) {
  const [widths, setWidths] = useKept(WIDTHS_KEY, NO_WIDTHS);
  const [folded, setFolded] = useKept('todo_minimized_cols', NONE_FOLDED);
  const [held, setHeld] = useState<{lane: LaneId; task: Task; width?: number} | null>(null);
  const [over, setOver] = useState<LaneId | null>(null);
  const sensors = useDragging();
  const isStill = useMedia('(prefers-reduced-motion: reduce)');
  const stars = useMemo(() => new Set(starred), [starred]);
  const lanes = onlyDone ? DONE_ONLY : LANES;
  const byLane = useMemo(() => {
    const all = new Map<LaneId, Task[]>();
    [...tasks].sort(onlyDone ? lastDone : byPlace).forEach(task => {
      const lane = laneOf(task, waiting);
      all.set(lane, [...(all.get(lane) || []), task]);
    });
    return all;
  }, [onlyDone, tasks, waiting]);

  const find = (id: unknown) => tasks.find(task => task._id === id);
  const laneAt = (id: unknown): LaneId | null => {
    const task = find(id);
    return laneIn(id) || (task ? laneOf(task, waiting) : null);
  };
  const nameOf = (lane: LaneId | null) => lanes.find(each => each.id === lane)?.label || 'no column';
  const drop = () => {
    setHeld(null);
    setOver(null);
  };
  const says: Announcements = {
    onDragCancel: ({active}) => `Left ${find(active.id)?.title} where it was.`,
    onDragEnd: ({active, over: to}) => `Put ${find(active.id)?.title} in ${nameOf(laneAt(to?.id))}.`,
    onDragOver: ({active, over: to}) => (to ? `${find(active.id)?.title} is over ${nameOf(laneAt(to.id))}.` : undefined),
    onDragStart: ({active}) => `Picked up ${find(active.id)?.title}.`,
  };

  return (
    <DndContext
      accessibility={{announcements: says, screenReaderInstructions: {draggable: 'Press the space bar to pick it up, the arrow keys to move it, and the space bar again to put it down. Escape leaves it where it was.'}}}
      autoScroll={isTouch ? SLOWLY : true}
      collisionDetection={nearest}
      onDragCancel={drop}
      onDragEnd={({active, over: to}) => {
        const [task, lane] = [find(active.id), laneAt(to?.id)];
        drop();
        if (!task || !to || !lane) return;
        if (lane !== laneOf(task, waiting)) on.moveTo(task, lane);
        else if (find(to.id) && to.id !== active.id) void on.moveBeside(task._id, String(to.id));
      }}
      onDragOver={({over: to}) => setOver(laneAt(to?.id))}
      onDragStart={({active}) => {
        const task = find(active.id);
        if (task) setHeld({lane: laneOf(task, waiting), task, width: active.rect.current.initial?.width});
      }}
      sensors={sensors}>
      <div className={styles.board} data-held={!!held} data-items data-touch={isTouch}>
        {lanes.map(lane => (
          <Column
            isFolded={!!folded[lane.id]}
            isLit={over === lane.id && held?.lane !== lane.id}
            key={lane.id}
            lane={lane}
            onFold={isFolded => setFolded(now => ({...now, [lane.id]: isFolded}))}
            onWidth={width => setWidths(({[lane.id]: _, ...others}) => (width ? {...others, [lane.id]: width} : others))}
            size={byLane.get(lane.id)?.length || 0}
            width={isTouch ? undefined : widths[lane.id]}>
            <SortableContext items={(byLane.get(lane.id) || []).map(task => task._id)} strategy={verticalListSortingStrategy}>
              <ul>
                {(byLane.get(lane.id) || []).map(task => (
                  <Card isCurrent={task._id === current} isOpen={isUnfolded(task, unfolded)} isStarred={stars.has(task._id)} isTouch={isTouch} key={task._id} lane={lane.id} on={on} task={task} />
                ))}
              </ul>
            </SortableContext>
          </Column>
        ))}
      </div>
      {createPortal(
        <DragOverlay className={styles.overlay} dropAnimation={isStill ? null : {duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'}}>
          {held && <Held isOpen={false} isStarred={stars.has(held.task._id)} isTouch={isTouch} on={on} task={held.task} width={held.width} />}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

interface ColumnProps {
  children: React.ReactNode;
  isFolded: boolean;
  /** A card from another column is over it */
  isLit: boolean;
  lane: Lane;
  onFold: (isFolded: boolean) => void;
  onWidth: (width: number | null) => void;
  size: number;
  /** Its own; without one the columns share the room evenly */
  width?: number;
}
function Column({children, isFolded, isLit, lane, onFold, onWidth, size, width}: ColumnProps) {
  const {setNodeRef} = useDroppable({id: laneKey(lane.id)});
  const box = useRef<HTMLElement>(null);
  if (isFolded)
    return (
      <div className={styles.folded} data-drop={isLit} ref={setNodeRef}>
        <button aria-label={`Unfold ${lane.label}, ${size}`} data-tip={`Unfold ${lane.label}`} onClick={() => onFold(false)} type="button">
          <small>{size}</small> <span>{lane.label}</span>
        </button>
      </div>
    );
  return (
    <section
      aria-label={lane.label}
      className={styles.lane}
      data-drop={isLit}
      data-lane={lane.id}
      ref={node => {
        setNodeRef(node);
        (box as React.MutableRefObject<HTMLElement | null>).current = node;
      }}
      style={width ? {['--w' as string]: `${width}px`} : undefined}>
      <header>
        <h3>{lane.label}</h3>
        <small>{size}</small>
        <button aria-label={`Fold ${lane.label}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Fold this column" onClick={() => onFold(true)} type="button">
          <ChevronsLeft />
        </button>
      </header>
      {lane.id === 'in-progress' && size > MANY && <p className={styles.many}>That is more than {MANY} at once. Finish one before you start another.</p>}
      <div className={styles.cards}>
        {children}
        {!size && <p>{lane.empty}</p>}
      </div>
      <Resizer edge="right" label={`Width of ${lane.label}`} max={WIDE} min={NARROW} name="--w" onChange={onWidth} target={box} width={width || NARROW} />
    </section>
  );
}
