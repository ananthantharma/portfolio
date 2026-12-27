'use client';
/* eslint-disable react-memo/require-usememo -- drawn once, redrawn only when what it shows changes */
import {
  ArrowLeftOnRectangleIcon,
  BookOpenIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ClipboardDocumentCheckIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  HomeIcon,
  MagnifyingGlassIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import {signOut} from 'next-auth/react';
import React from 'react';

import type {INoteCategory} from '@/models/NoteCategory';

import CategoryList from '../CategoryList';
import {OpenTaskCount} from '../openTasks';
import type {NotesActions, View} from '../useNotes';
import styles from './frame.module.css';
import {modKey} from './keys';
import {useMenu} from './Menu';
import ui from './ui.module.css';

/** The person's name, menu entries and signing out. */
export function useAccountMenu(user: {email: string; name: string}, onSettings: () => void) {
  const menu = useMenu();
  const openAccount = (event: React.MouseEvent) =>
    menu.open(
      event,
      [
        {kind: 'heading', label: user.email},
        {label: 'Settings', Icon: Cog6ToothIcon, onSelect: onSettings},
        {label: 'Website home', Icon: HomeIcon, onSelect: () => window.location.assign('/')},
        {kind: 'separator'},
        {label: 'Sign out', Icon: ArrowLeftOnRectangleIcon, onSelect: () => void signOut({callbackUrl: '/login'})},
      ],
      'Account',
    );
  return {...menu, openAccount};
}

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
  const {anchor, menu, openAccount} = useAccountMenu(user, onSettings);
  const tip = (text: string, keys?: string) => (isRail ? {'data-tip': text, 'data-tip-keys': keys, 'data-tip-side': 'right'} : {});
  const first = user.name.split(' ')[0] || 'Account';
  return (
    <aside aria-label="Workspace" className={styles.side} data-rail={isRail}>
      <Link aria-label="Website home" className={styles.brand} href="/" {...tip('Website home')}>
        <i>
          <BookOpenIcon strokeWidth={2} />
        </i>
        {!isRail && 'notebook'}
      </Link>
      <nav aria-label="Workspace" className={styles.nav}>
        <button aria-label={isRail ? 'Search' : undefined} className={styles.navItem} onClick={() => onSearch()} type="button" {...tip('Search', modKey('K'))}>
          <MagnifyingGlassIcon />
          <span>Search</span>
          {!isRail && <kbd className={ui.kbd}>{modKey('K')}</kbd>}
        </button>
        <button aria-current={view === 'notes' ? 'page' : undefined} aria-label={isRail ? 'Notes' : undefined} className={styles.navItem} onClick={onNotes} type="button" {...tip('Notes')}>
          <DocumentTextIcon />
          <span>Notes</span>
        </button>
        <button aria-current={view === 'tasks' ? 'page' : undefined} aria-label={isRail ? 'Tasks' : undefined} className={styles.navItem} onClick={actions.showTasks} type="button" {...tip('Tasks')}>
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
        <button aria-expanded={!!anchor} aria-haspopup="menu" aria-label={`Account: ${user.name || user.email}`} className={styles.account} onClick={openAccount} type="button" {...tip(first)}>
          <i>{(user.name || user.email).charAt(0).toUpperCase()}</i>
          {!isRail && <span>{first}</span>}
        </button>
        {!isRail && (
          <button aria-label="Settings" className={ui.iconBtn} data-tip="Settings" onClick={onSettings} type="button">
            <Cog6ToothIcon />
          </button>
        )}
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
      {menu}
    </aside>
  );
});

export default Sidebar;
