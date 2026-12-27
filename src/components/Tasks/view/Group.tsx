'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- headings and columns; the tasks in them are memoized */
import {ChevronLeft, ChevronRight, GripVertical, Plus, SquareArrowOutUpRight} from 'lucide-react';
import React, {useContext, useState} from 'react';

import ui from '../../Notes/shell/ui.module.css';
import type {CaptureSeed} from '../CaptureModal';
import QuickAdd from '../QuickAdd';
import type {Task} from '../types';
import {OpenVendorContext} from '../WorkspaceNavigation';
import {dragGroup, useDrop} from './drag';
import LaneIcon from './LaneIcon';
import {BoardBy, Column, GroupBy, Lane, patchFor, Side} from './model';
import type {TasksView} from './useTasksView';
import styles from './view.module.css';

export interface GroupProps {
  /** Adds a line of text as a task that belongs under this heading */
  addLine: (line: string, fields: Partial<Task>, where: string) => Promise<boolean>;
  canAdd: boolean;
  names: TasksView['names'];
  onDrop: (id: string, by: BoardBy | GroupBy, group: Lane) => void;
  /** An email or a screenshot pasted there goes to the AI, with what the heading gives a task */
  onPasted: (seed: CaptureSeed, fields: Partial<Task>) => void;
  renderTask: (task: Task) => React.ReactNode;
}

const Tool = ({children, label, onClick, tip}: {children: React.ReactNode; label: string; onClick: () => void; tip?: string}) => (
  <button aria-label={label} className={`${ui.iconBtn} ${ui.small}`} data-tip={tip || label} onClick={onClick} type="button">
    {children}
  </button>
);

/** A project's, vendor's or person's own page. */
function OpenPage({lane, names}: {lane: Lane; names: TasksView['names']}) {
  const openPage = useContext(OpenVendorContext);
  const id = lane.key.slice(2);
  const link = lane.key.startsWith('v:') ? names.links.get(id) : undefined;
  if (!openPage || !link) return null;
  return (
    <Tool label={`Open ${lane.label}`} onClick={() => openPage(id, link.notebookId)}>
      <SquareArrowOutUpRight />
    </Tool>
  );
}

// ─── A heading with its tasks, in the list ───────────────────────────────────

function Section({
  addLine,
  by,
  canAdd,
  canMove,
  column,
  columns,
  isFolded,
  lane,
  movingKey,
  names,
  onDrop,
  onFold,
  onMove,
  onMoving,
  onPasted,
  renderTask,
}: GroupProps & {
  by: GroupBy;
  canMove: boolean;
  column: number;
  columns: number;
  isFolded: boolean;
  lane: Lane;
  movingKey: string | null;
  onFold: () => void;
  onMove: (key: string, to: number, before: string | null) => void;
  onMoving: (key: string | null) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const fields = patchFor(by, lane.key);
  const {over, props} = useDrop(
    fields ? id => onDrop(id, by, lane) : null,
    canMove
      ? key => {
          onMoving(null);
          onMove(key, column, lane.key);
        }
      : null,
  );
  return (
    <section className={styles.section} data-drop={(over === 'group' && movingKey === lane.key ? undefined : over) || undefined} data-moving={movingKey === lane.key || undefined} {...props}>
      {lane.label && (
        <div
          className={styles.head}
          draggable={canMove}
          onDragEnd={() => onMoving(null)}
          onDragStart={e => {
            dragGroup(e, lane.key);
            // After the browser has taken its picture of it
            requestAnimationFrame(() => onMoving(lane.key));
          }}>
          <button aria-expanded={!isFolded} className={styles.headToggle} onClick={onFold} type="button">
            <ChevronRight className={styles.chevron} />
            <LaneIcon color={lane.color} kind={lane.kind} laneKey={lane.key} />
            <span>{lane.label}</span>
            <small>{lane.tasks.length}</small>
          </button>
          <span className={styles.headTools}>
            {canMove && columns > 1 && (
              <>
                {column > 0 && (
                  <Tool label={`Move ${lane.label} to the column on the left`} onClick={() => onMove(lane.key, column - 1, null)} tip="Move to the column on the left">
                    <ChevronLeft />
                  </Tool>
                )}
                {column < columns - 1 && (
                  <Tool label={`Move ${lane.label} to the column on the right`} onClick={() => onMove(lane.key, column + 1, null)} tip="Move to the column on the right">
                    <ChevronRight />
                  </Tool>
                )}
              </>
            )}
            <OpenPage lane={lane} names={names} />
            {canAdd && fields && (
              <Tool
                label={`Add a task to ${lane.label}`}
                onClick={() => {
                  if (isFolded) onFold();
                  setIsAdding(!isAdding);
                }}>
                <Plus />
              </Tool>
            )}
            {canMove && <GripVertical className={styles.grip} />}
          </span>
        </div>
      )}
      {isAdding && fields && (
        <div className={styles.addHere}>
          <QuickAdd autoFocus label={`New task in ${lane.label}`} onAdd={line => addLine(line, fields, lane.label)} onLeave={() => setIsAdding(false)} onPasted={seed => onPasted(seed, fields)} placeholder={`Add to ${lane.label}`} />
        </div>
      )}
      {!isFolded && lane.tasks.map(renderTask)}
    </section>
  );
}

/** Where a group can be let go: under the last group of a column. */
function ColumnEnd({isMoving, onDrop}: {isMoving: boolean; onDrop: (key: string) => void}) {
  const {over, props} = useDrop(null, onDrop);
  return (
    <p className={styles.columnEnd} data-drop={!!over} {...props}>
      {isMoving ? 'Drop here' : 'Empty column. Drag a group here by its heading.'}
    </p>
  );
}

const EMPTY_SIDE: Partial<Record<Side, string>> = {
  linked: 'Tasks linked to a project, vendor or person show up here. Use “Belongs to” in a task’s menu.',
  mine: 'Nothing of your own in this view.',
};

/** The list: one to four columns of headings with their tasks. */
export function ListColumns({
  by,
  canMove,
  columns,
  foldedKeys,
  foldKeyOf,
  isCustom,
  onFold,
  onMove,
  ...group
}: GroupProps & {
  by: GroupBy;
  canMove: boolean;
  columns: Column[];
  foldKeyOf: (side: Side, key: string) => string;
  foldedKeys: Set<string>;
  isCustom: boolean;
  onFold: (key: string) => void;
  onMove: (key: string, to: number, before: string | null) => void;
}) {
  const [movingKey, setMovingKey] = useState<string | null>(null);
  return (
    <div className={styles.columns} style={{['--n' as string]: columns.length}}>
      {columns.map((column, i) => (
        <div className={styles.column} data-task-column key={column.side === 'all' ? i : column.side}>
          {column.title && (
            <h3>
              {column.title} <small>{column.lanes.reduce((sum, lane) => sum + lane.tasks.length, 0)}</small>
            </h3>
          )}
          {!column.lanes.length && !isCustom && !movingKey && <p className={styles.sideEmpty}>{EMPTY_SIDE[column.side]}</p>}
          {column.lanes.map(lane => {
            const key = foldKeyOf(column.side, lane.key);
            return (
              <Section
                {...group}
                by={by}
                canMove={canMove}
                column={i}
                columns={columns.length}
                isFolded={foldedKeys.has(key) && !!lane.label}
                key={lane.key}
                lane={lane}
                movingKey={movingKey}
                onFold={() => onFold(key)}
                onMove={onMove}
                onMoving={setMovingKey}
              />
            );
          })}
          {canMove && (movingKey || (isCustom && !column.lanes.length)) && (
            <ColumnEnd
              isMoving={!!movingKey}
              onDrop={key => {
                setMovingKey(null);
                onMove(key, i, null);
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── The board ───────────────────────────────────────────────────────────────

function BoardLane({addLine, by, canAdd, isFolded, lane, names, onDrop, onFold, onPasted, renderTask}: GroupProps & {by: BoardBy; isFolded: boolean; lane: Lane; onFold: () => void}) {
  const [isAdding, setIsAdding] = useState(false);
  const {over, props} = useDrop(id => onDrop(id, by, lane));
  const icon = <LaneIcon color={lane.color} kind={lane.kind} laneKey={lane.key} />;
  if (isFolded)
    return (
      <div aria-label={lane.label} className={styles.laneFolded} data-drop={!!over} role="group" {...props}>
        <button aria-expanded={false} aria-label={`Unfold ${lane.label}, ${lane.tasks.length}`} onClick={onFold} title={`Unfold ${lane.label}`} type="button">
          {icon}
          <small>{lane.tasks.length}</small>
          <span>{lane.label}</span>
        </button>
      </div>
    );
  const fields = patchFor(by, lane.key);
  return (
    <div aria-label={lane.label} className={styles.lane} data-drop={!!over} role="group" {...props}>
      <div className={styles.head}>
        <button aria-expanded className={styles.headToggle} onClick={onFold} title={`Fold ${lane.label}`} type="button">
          {icon}
          <span>{lane.label}</span>
          <small>{lane.tasks.length}</small>
        </button>
        <span className={styles.headTools}>
          <OpenPage lane={lane} names={names} />
          {canAdd && fields && (
            <Tool label={`Add a task to ${lane.label}`} onClick={() => setIsAdding(!isAdding)}>
              <Plus />
            </Tool>
          )}
        </span>
      </div>
      {isAdding && fields && (
        <div className={styles.addHere}>
          <QuickAdd autoFocus label={`New task in ${lane.label}`} onAdd={line => addLine(line, fields, lane.label)} onLeave={() => setIsAdding(false)} onPasted={seed => onPasted(seed, fields)} placeholder="Add a task" />
        </div>
      )}
      <div className={styles.cards}>
        {lane.tasks.map(renderTask)}
        {!lane.tasks.length && !isAdding && <p className={styles.columnEnd}>Drop tasks here</p>}
      </div>
    </div>
  );
}

/** Columns of cards; dragging a card to another column files it there. */
export function Board({by, foldedKeys, foldKeyOf, lanes, onFold, ...group}: GroupProps & {by: BoardBy; foldKeyOf: (key: string) => string; foldedKeys: Set<string>; lanes: Lane[]; onFold: (key: string) => void}) {
  return (
    <div className={styles.board}>
      {lanes.map(lane => {
        const key = foldKeyOf(lane.key);
        return <BoardLane {...group} by={by} isFolded={foldedKeys.has(key)} key={lane.key} lane={lane} onFold={() => onFold(key)} />;
      })}
    </div>
  );
}
