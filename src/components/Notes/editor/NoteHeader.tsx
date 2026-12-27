'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one of each on the page */
import {Check, CircleAlert, CircleDashed} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './note.module.css';
import type {ClashChoice, NoteSnapshot, SaveState} from './noteStore';

/** The note's name, typed right where it stands. Enter goes on to the text, Esc takes the change back. */
export const NoteTitle = React.memo(function NoteTitle({isFresh, onDone, onRename, title}: {isFresh: boolean; onDone: () => void; onRename: (title: string) => void; title: string}) {
  const field = useRef<HTMLInputElement>(null);
  /** What is being typed; null shows the note's own title */
  const [draft, setDraft] = useState<string | null>(null);
  const isCancelled = useRef(false);

  useEffect(() => {
    if (!isFresh) return;
    field.current?.focus();
    field.current?.select();
  }, [isFresh]);

  return (
    <input
      aria-label="Note title"
      autoComplete="off"
      className={styles.title}
      maxLength={100}
      onBlur={() => {
        const next = draft?.trim();
        if (next && next !== title && !isCancelled.current) onRename(next);
        isCancelled.current = false;
        setDraft(null);
      }}
      onChange={e => setDraft(e.target.value)}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
          onDone();
        } else if (e.key === 'Escape') {
          isCancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      placeholder="Untitled"
      ref={field}
      spellCheck={false}
      type="text"
      value={draft ?? title}
    />
  );
});

const LOOKS: Record<SaveState, {as: string; Icon: typeof Check; text: string}> = {
  clash: {as: 'conflict', Icon: CircleAlert, text: 'Not saved'},
  failed: {as: 'error', Icon: CircleAlert, text: 'Not saved'},
  saved: {as: 'saved', Icon: Check, text: 'Saved'},
  saving: {as: 'saving', Icon: CircleDashed, text: 'Saving'},
  waiting: {as: 'unsaved', Icon: CircleDashed, text: 'Editing'},
};

/** "Saved", "Editing", "Not saved": always in the same spot, so it can be read without looking for it. */
export const SaveStatus = React.memo(function SaveStatus({state, updatedAt}: {state: SaveState; updatedAt?: Date | string}) {
  const {as, Icon, text} = LOOKS[state];
  const when = timeAgo(updatedAt);
  const tip = state === 'saved' ? `${when ? `Edited ${when}. ` : ''}Changes save by themselves.` : state === 'waiting' ? 'Saves when you pause. Ctrl+S saves now.' : undefined;
  return (
    <span aria-live="polite" className={styles.state} data-save-state={as} data-tip={tip}>
      <Icon />
      <span>{text}</span>
    </span>
  );
});

/** Above the text when it can't be saved: what happened, and what to do about it. */
export const SaveProblem = React.memo(function SaveProblem({onRetry, onSettle, snapshot, tabTitle}: {onRetry: () => void; onSettle: (choice: ClashChoice) => void; snapshot: NoteSnapshot; tabTitle: string}) {
  if (snapshot.clash)
    return (
      <div className={styles.notice} data-tone="warn" role="alert">
        <CircleAlert />
        <p>
          <b>{tabTitle}</b> was changed on another device while you were writing.
        </p>
        <span>
          <button className={`${ui.btn} ${ui.primary}`} data-tip="The other version goes into a tab of its own, next to this one" onClick={() => onSettle('both')} type="button">
            Keep both
          </button>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => onSettle('mine')} type="button">
            Keep mine
          </button>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => onSettle('theirs')} type="button">
            Use the other one
          </button>
        </span>
      </div>
    );
  if (snapshot.state !== 'failed') return null;
  return (
    <div className={styles.notice} data-tone="error" role="alert">
      <CircleAlert />
      <p>{snapshot.error}</p>
      <span>
        <button className={`${ui.btn} ${ui.outline}`} onClick={onRetry} type="button">
          Try now
        </button>
      </span>
    </div>
  );
});
