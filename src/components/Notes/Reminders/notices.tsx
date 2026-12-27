'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- shown instead of a list */
import React from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import styles from './Reminders.module.css';

/** Grey lines, or grey cards, in the place of what is coming. */
export const Loading = ({layout}: {layout: 'board' | 'done' | 'list'}) => (
  <div aria-label="Loading" className={styles.loading} data-layout={layout} role="status">
    {Array.from({length: 12}, (_, i) => (
      <i key={i} />
    ))}
  </div>
);

export const Failed = ({isSmall = false, onAgain, words}: {isSmall?: boolean; onAgain: () => void; words: string}) => (
  <div className={isSmall ? styles.failed : lib.empty} role="alert">
    {!isSmall && <b>The reminders couldn’t be loaded</b>}
    <p>
      {isSmall && 'This list may be out of date. '}
      {words}
    </p>
    <button className={`${ui.btn} ${isSmall ? '' : ui.primary}`} onClick={onAgain} type="button">
      Try again
    </button>
  </div>
);

interface EmptyProps {
  isDone: boolean;
  /** Nothing there at all; else it is only hidden */
  isEmpty: boolean;
  onAdd: () => void;
  onShowAll: () => void;
}
export function Empty({isDone, isEmpty, onAdd, onShowAll}: EmptyProps) {
  const [title, text] = !isEmpty
    ? ['Nothing matches', 'Try other words, or take the filters away.']
    : isDone
    ? ['Nothing completed lately', 'What you complete stays here, the newest first.']
    : ['Nothing to do', 'Add a reminder in the line above, or start from an email.'];
  return (
    <div className={lib.empty}>
      <b>{title}</b>
      <p>{text}</p>
      {!isEmpty && (
        <button className={`${ui.btn} ${ui.outline}`} onClick={onShowAll} type="button">
          Show all {isDone ? 'completed' : 'open'} ones
        </button>
      )}
      {isEmpty && !isDone && (
        <button className={`${ui.btn} ${ui.outline}`} onClick={onAdd} type="button">
          Add a reminder
        </button>
      )}
    </div>
  );
}
