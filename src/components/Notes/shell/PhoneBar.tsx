'use client';
import {ClipboardDocumentCheckIcon, DocumentTextIcon, FolderIcon, PlusIcon, Squares2X2Icon} from '@heroicons/react/24/outline';
import React from 'react';

import {OpenTaskCount} from '../openTasks';
import type {View} from '../useNotes';
import styles from './frame.module.css';

/** The bar at the bottom of a phone. */
const PhoneBar = React.memo(function PhoneBar({
  isBrowsing,
  onBrowse,
  onNew,
  onNotes,
  onTasks,
  onTools,
  view,
}: {
  isBrowsing: boolean;
  onBrowse: () => void;
  onNew: (event: React.MouseEvent) => void;
  onNotes: () => void;
  onTasks: () => void;
  onTools: () => void;
  view: View;
}) {
  return (
    <nav aria-label="Main" className={styles.phoneBar}>
      <button aria-current={view === 'notes' && !isBrowsing ? 'page' : undefined} onClick={onNotes} type="button">
        <DocumentTextIcon />
        Notes
      </button>
      <button aria-current={isBrowsing ? 'page' : undefined} onClick={onBrowse} type="button">
        <FolderIcon />
        Browse
      </button>
      <button aria-haspopup="menu" data-new onClick={onNew} type="button">
        <PlusIcon />
        New
      </button>
      <button aria-current={view === 'tasks' && !isBrowsing ? 'page' : undefined} aria-label="Tasks" data-tool="tasks" onClick={onTasks} type="button">
        <ClipboardDocumentCheckIcon />
        Tasks
        <OpenTaskCount className={styles.count} />
      </button>
      <button onClick={onTools} type="button">
        <Squares2X2Icon />
        Tools
      </button>
    </nav>
  );
});

export default PhoneBar;
