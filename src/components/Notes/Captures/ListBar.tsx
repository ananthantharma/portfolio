'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a few buttons above the list */
import {ArrowDown, ArrowDownToLine, ArrowUp, ChevronsDownUp, ChevronsUpDown, RefreshCw, Trash2, X} from 'lucide-react';
import React from 'react';

import {folderSupported} from '@/lib/localSaveFolder';

import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {bytesOf, plural, sizeOf, type Source} from './captures';
import styles from './Captures.module.css';
import type {SortBy} from './tree';
import type {Captures} from './useCaptures';
import type {Tree} from './useTree';

/** Where the captures are, and how many there are. */
export function ListBar({captures, onSource}: {captures: Captures; onSource: (source: Source) => void}) {
  const {isBusy, reload, source} = captures;
  const list = captures.list || [];
  const files = list.reduce((n, c) => n + c.files.length, 0);
  const size = sizeOf(list.reduce((n, c) => n + bytesOf(c), 0));
  return (
    <div className={`${lib.bar} ${styles.bar}`}>
      {folderSupported() && (
        <Segments
          label="Where they are"
          onChange={onSource}
          options={[
            {id: 'drive', label: 'Google Drive'},
            {id: 'local', label: 'This computer'},
          ]}
          value={source}
        />
      )}
      {list.length > 0 && (
        <small>
          {plural(list.length, 'capture')}
          <span>
            , {plural(files, 'file')}
            {size && `, ${size}`}
          </span>
        </small>
      )}
      <span className={lib.gap} />
      <button aria-label="Refresh" className={ui.iconBtn} data-tip="Refresh" onClick={reload} type="button">
        <RefreshCw className={isBusy ? styles.spin : ''} />
      </button>
    </div>
  );
}

/** The folder on this computer that they are in. */
export function WhereLine({captures: {folder, pickFolder, source}}: {captures: Captures}) {
  if (source !== 'local' || !folder) return null;
  return (
    <p className={styles.where}>
      <span>{folder.name === 'Scroll captures' ? folder.name : `${folder.name} / Scroll captures`}</span>
      <button onClick={() => void pickFolder()} type="button">
        Change folder
      </button>
    </p>
  );
}

/** While some are ticked: what can be done with all of them. */
export function ChosenBar({count, isBusy, isLocal, on}: {count: number; isBusy: boolean; isLocal: boolean; on: {clear: () => void; download: () => void; remove: () => void}}) {
  return (
    <div aria-label="Selected captures" className={`${lib.bar} ${lib.chosen} ${styles.chosen}`} role="toolbar">
      <b>{count} selected</b>
      <span className={lib.gap} />
      <button className={ui.btn} disabled={isBusy} onClick={on.download} type="button">
        <ArrowDownToLine /> {isLocal ? 'Save copies' : 'Download'}
      </button>
      <button className={ui.btn} data-tip-keys="Del" onClick={on.remove} type="button">
        <Trash2 /> Delete
      </button>
      <button aria-label="Clear the selection" className={ui.iconBtn} data-tip="Clear the selection" data-tip-keys="Esc" onClick={on.clear} type="button">
        <X />
      </button>
    </div>
  );
}

const SORTS: {down: string; id: SortBy; label: string; up: string}[] = [
  {down: 'Z to A', id: 'name', label: 'Name', up: 'A to Z'},
  {down: 'newest first', id: 'date', label: 'Saved', up: 'oldest first'},
  {down: 'largest first', id: 'size', label: 'Size', up: 'smallest first'},
];

/** The heads of the columns: press one to sort by it, again to turn it round. Before them, all folders at once. */
export function ListHead({tree}: {tree: Tree}) {
  const {foldAll, sort, sortBy} = tree;
  const Icon = sort.isUp ? ArrowUp : ArrowDown;
  return (
    <div className={styles.head}>
      <button aria-label="Open all folders" data-tip="Open all folders" onClick={() => foldAll(true)} type="button">
        <ChevronsUpDown />
      </button>
      <button aria-label="Close all folders" data-tip="Close all folders" onClick={() => foldAll(false)} type="button">
        <ChevronsDownUp />
      </button>
      {SORTS.map(({down, id, label, up}) => (
        <button
          aria-label={sort.by === id ? `${label}, ${sort.isUp ? up : down}` : `${label}, sort by it`}
          data-by={id}
          data-on={sort.by === id}
          data-tip={sort.by === id ? (sort.isUp ? up : down).replace(/^./, c => c.toUpperCase()) : undefined}
          key={id}
          onClick={() => sortBy(id)}
          type="button">
          {label} {sort.by === id && <Icon />}
        </button>
      ))}
    </div>
  );
}
