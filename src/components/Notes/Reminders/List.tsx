'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the lines are memoized */
import {ChevronRight} from 'lucide-react';
import React from 'react';

import type {Task} from '../../Tasks/types';
import styles from './List.module.css';
import type {On} from './menus';
import {type Group, type GroupBy, isUnfolded, laneOf, LANES, type Waiting} from './model';
import Row from './Row';

interface Props {
  by: GroupBy;
  /** The one that is in the form beside the list */
  current?: string;
  folded: string[];
  groups: Group[];
  isTouch: boolean;
  on: On;
  onFold: (key: string) => void;
  starred: string[];
  unfolded: Set<string>;
  waiting: Waiting;
}
const isPlainLane = (lane: string) => lane === 'todo' || lane === 'done';

/** The reminders, one slim line each, in groups that fold. */
export default function List({by, current, folded, groups, isTouch, on, onFold, starred, unfolded, waiting}: Props) {
  const stars = new Set(starred);
  const laneName = (task: Task) => {
    const lane = laneOf(task, waiting);
    return isPlainLane(lane) ? undefined : LANES.find(each => each.id === lane)?.label;
  };
  return (
    <div className={styles.list} data-items data-touch={isTouch}>
      {groups.map(({key, label, list, tone}) => {
        // Without a heading there is nothing to unfold it with
        const isOpen = !label || !folded.includes(key);
        return (
          <section key={key}>
            {label && (
              <header>
                <button aria-expanded={isOpen} data-tone={tone} onClick={() => onFold(key)} type="button">
                  <ChevronRight />
                  <span>{label}</span> <small>{list.length}</small>
                </button>
              </header>
            )}
            {isOpen && (
              <ul>
                {list.map(task => (
                  <Row isCurrent={task._id === current} isOpen={isUnfolded(task, unfolded)} isStarred={stars.has(task._id)} isTouch={isTouch} isUnderNote={by === 'note'} key={task._id} lane={laneName(task)} on={on} task={task} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
