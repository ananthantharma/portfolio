'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a few words, only while there is no list */
import {FolderOpen, Plus} from 'lucide-react';
import React from 'react';

import ConnectGoogle from '../shell/ConnectGoogle';
import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import styles from './Captures.module.css';
import type {Captures} from './useCaptures';

/** Why there is nothing in the list; null when there is. */
export type Emptiness = 'access' | 'error' | 'folder' | 'loading' | 'none' | 'nothing found' | null;
export function emptinessOf({error, folder, list, needsOk, source}: Captures, hasRows: boolean): Emptiness {
  if (source === 'local' && folder === null) return 'folder';
  if (source === 'local' && needsOk) return 'access';
  if (!list) return error ? 'error' : 'loading';
  if (hasRows) return null;
  return list.length ? 'nothing found' : 'none';
}

function Again({captures: {error, reload}}: {captures: Captures}) {
  return (
    <span>
      {/sign in with google/i.test(error) && <ConnectGoogle />}
      <button className={`${ui.btn} ${ui.outline}`} onClick={reload} type="button">
        Try again
      </button>
    </span>
  );
}

/** Above a list that couldn't be brought up to date. */
export function OldList({captures}: {captures: Captures}) {
  return (
    <div className={styles.old} role="alert">
      <p>
        <b>This list may be out of date.</b> {captures.error}
      </p>
      <Again captures={captures} />
    </div>
  );
}

/** What stands where the list would be, and what to do about it. */
export default function EmptyList({captures, onNewCapture, query, why}: {captures: Captures; onNewCapture: () => void; query: string; why: Emptiness}) {
  const {allowFolder, error, folder, pickFolder, source} = captures;
  if (!why) return null;
  if (why === 'loading')
    return (
      <div aria-label="Loading" className={styles.loading} role="status">
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
          <i key={i} />
        ))}
      </div>
    );
  if (why === 'error')
    return (
      <div className={lib.empty} role="alert">
        <b>The captures couldn’t be loaded</b>
        <p>{error}</p>
        <Again captures={captures} />
      </div>
    );
  if (why === 'folder')
    return (
      <div className={lib.empty}>
        <b>No folder chosen yet</b>
        <p>Pick the folder on this computer to keep captures in. It is the same one Scroll capture saves to by itself.</p>
        <button className={`${ui.btn} ${ui.outline}`} onClick={() => void pickFolder()} type="button">
          <FolderOpen /> Choose a folder
        </button>
      </div>
    );
  if (why === 'access')
    return (
      <div className={lib.empty}>
        <b>Allow access to {folder?.name}</b>
        <p>The browser asks once more after a restart. Choose “Allow on every visit” if it offers that.</p>
        <button className={`${ui.btn} ${ui.outline}`} onClick={() => void allowFolder()} type="button">
          Allow access
        </button>
      </div>
    );
  if (why === 'nothing found')
    return (
      <div className={lib.empty}>
        <b>Nothing matches “{query.trim()}”</b>
        <p>The search looks at names, dates and the files inside.</p>
      </div>
    );
  return (
    <div className={lib.empty}>
      <b>No captures yet</b>
      <p>{source === 'local' ? `What you save to “${folder?.name}” shows up here, each capture in a folder of its own.` : 'Each finished scroll capture is saved here, in a folder of its own.'}</p>
      <button className={`${ui.btn} ${ui.outline}`} onClick={onNewCapture} type="button">
        <Plus /> New capture
      </button>
    </div>
  );
}
