'use client';
import {Check, CircleAlert, CircleDashed} from 'lucide-react';
import React from 'react';

import type {SaveState} from '../editor/noteStore';
import styles from './SaveStatus.module.css';
import {timeAgo} from './time';

const LOOKS: Record<SaveState, {as: string; Icon: typeof Check; text: string}> = {
  clash: {as: 'conflict', Icon: CircleAlert, text: 'Not saved'},
  failed: {as: 'error', Icon: CircleAlert, text: 'Not saved'},
  saved: {as: 'saved', Icon: Check, text: 'Saved'},
  saving: {as: 'saving', Icon: CircleDashed, text: 'Saving'},
  waiting: {as: 'unsaved', Icon: CircleDashed, text: 'Editing'},
};

/** "Saved", "Editing", "Not saved": always in the same spot, so it can be read without looking for it. */
const SaveStatus = React.memo(function SaveStatus({state, updatedAt}: {state: SaveState; updatedAt?: Date | string}) {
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

export default SaveStatus;
