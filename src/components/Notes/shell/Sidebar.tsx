'use client';
/* eslint-disable react-memo/require-usememo -- drawn once, redrawn only when what it shows changes */
import {
  BookOpenIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ClipboardDocumentCheckIcon,
  DocumentTextIcon,
  MagnifyingGlassIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import React from 'react';

import type {INoteCategory} from '@/models/NoteCategory';

import CategoryList from '../CategoryList';
import {OpenTaskCount} from '../openTasks';
import type {NotesActions, View} from '../useNotes';
import Account from './Account';
import styles from './frame.module.css';
import {modKey} from './keys';
import ui from './ui.module.css';

const Sidebar = React.memo(function Sidebar({
  actions,
  areBooksFailed,
  books,
  isRail,
  onNotes,
  onSearch,
  onSettings,
  onToggle,
  onTools,
  selectedId,
  user,
  view,
}: {
  actions: NotesActions;
  areBooksFailed?: boolean;
  books?: INoteCategory[];
  isRail: boolean;
  onNotes: () => void;
  onSearch: (query?: string) => void;
  onSettings: () => void;
  /** Undefined where only icons fit */
  onToggle?: () => void;
  onTools: () => void;
  selectedId: string | null;
  user: {email: string; name: string};
  view: View;
}) {
  const tip = (text: string, keys?: string) => (isRail ? {'data-tip': text, 'data-tip-keys': keys, 'data-tip-side': 'right'} : {});
  return (
    <aside aria-label="Workspace" className={styles.side} data-rail={isRail}>
      {/* The home page belongs to the older part of the site: it is loaded whole either way, and a Link would ask for it on every visit */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a aria-label="Website home" className={styles.brand} href="/" {...tip('Website home')}>
        <i>
          <BookOpenIcon strokeWidth={2} />
        </i>
        {!isRail && 'notebook'}
      </a>
      <nav aria-label="Workspace" className={styles.nav}>
        <button aria-label={isRail ? 'Search' : undefined} className={styles.navItem} data-tool="search" onClick={() => onSearch()} type="button" {...tip('Search', modKey('K'))}>
          <MagnifyingGlassIcon />
          <span>Search</span>
          {!isRail && <kbd className={ui.kbd}>{modKey('K')}</kbd>}
        </button>
        <button aria-current={view === 'notes' ? 'page' : undefined} aria-label={isRail ? 'Notes' : undefined} className={styles.navItem} onClick={onNotes} type="button" {...tip('Notes')}>
          <DocumentTextIcon />
          <span>Notes</span>
        </button>
        <button aria-current={view === 'tasks' ? 'page' : undefined} aria-label={isRail ? 'Tasks' : undefined} className={styles.navItem} data-tool="tasks" onClick={actions.showTasks} type="button" {...tip('Tasks')}>
          <ClipboardDocumentCheckIcon />
          <span>Tasks</span>
          <OpenTaskCount className={styles.count} />
        </button>
        <button aria-label={isRail ? 'Tools' : undefined} className={styles.navItem} onClick={onTools} type="button" {...tip('Tools')}>
          <Squares2X2Icon />
          <span>Tools</span>
        </button>
      </nav>
      <div className={styles.books}>
        <CategoryList actions={actions} categories={books} failed={areBooksFailed} rail={isRail} selectedId={view === 'notes' ? selectedId : null} />
      </div>
      <div className={styles.foot}>
        <Account isRail={isRail} onSettings={onSettings} user={user} />
        {onToggle && (
          <button
            aria-label={isRail ? 'Show names in the sidebar' : 'Shrink the sidebar'}
            className={ui.iconBtn}
            data-tip={isRail ? 'Show names' : 'Shrink the sidebar'}
            data-tip-side={isRail ? 'right' : undefined}
            onClick={onToggle}
            type="button">
            {isRail ? <ChevronDoubleRightIcon /> : <ChevronDoubleLeftIcon />}
          </button>
        )}
      </div>
    </aside>
  );
});

export default Sidebar;
