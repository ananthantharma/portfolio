'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one bar, redrawn only when what it shows changes */
import {ArrowLeftIcon, ArrowsPointingInIcon, ArrowsPointingOutIcon, ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon, PlusIcon} from '@heroicons/react/24/outline';
import {PanelLeft, PanelRight} from 'lucide-react';
import React from 'react';

import {NOWHERE, Place, placeToHash} from '@/lib/notes/place';

import type {View} from '../useNotes';
import styles from './frame.module.css';
import {modKey} from './keys';
import {toolById, ToolId} from './tools';
import ui from './ui.module.css';

export interface Crumb {
  label: string;
  place: Place;
}

/** Where you are, the tools you pinned, and New note. */
const TopBar = React.memo(function TopBar({
  areTasksShown,
  crumbs,
  isFocus,
  isListShown,
  isPhone,
  onBack,
  onGo,
  onNew,
  onNewMenu,
  onOpenTool,
  onSearch,
  onToggleFocus,
  onToggleList,
  onToggleTasks,
  pinned,
  title,
  view,
}: {
  areTasksShown: boolean;
  crumbs: Crumb[];
  isFocus: boolean;
  /** Undefined when there is no list to show (no notebook is open) */
  isListShown?: boolean;
  isPhone: boolean;
  /** Phones: up one level; undefined at the top */
  onBack?: () => void;
  onGo: (place: Place) => void;
  onNew: () => void;
  onNewMenu: (event: React.MouseEvent) => void;
  onOpenTool: (id: ToolId) => void;
  onSearch: () => void;
  onToggleFocus: () => void;
  onToggleList: () => void;
  onToggleTasks: () => void;
  pinned: ToolId[];
  title: string;
  view: View;
}) {
  const pins = (
    <div className={styles.pins}>
      {pinned.map(id => {
        const tool = toolById(id);
        return (
          tool && (
            <button aria-label={tool.label} className={ui.iconBtn} data-tip={tool.label} data-tip-keys={tool.keys} data-tool={id} key={id} onClick={() => onOpenTool(id)} type="button">
              <tool.Icon />
            </button>
          )
        );
      })}
    </div>
  );
  if (isPhone)
    return (
      <header className={styles.bar}>
        {onBack && (
          <button aria-label="Back" className={ui.iconBtn} onClick={onBack} type="button">
            <ArrowLeftIcon />
          </button>
        )}
        <span className={styles.title}>{title}</span>
        <button aria-label="Search" className={ui.iconBtn} data-tool="search" onClick={() => onSearch()} type="button">
          <MagnifyingGlassIcon />
        </button>
        {pins}
      </header>
    );
  return (
    <header className={styles.bar}>
      {isListShown !== undefined && !isFocus && (
        <button
          aria-label={isListShown ? 'Hide sections and pages' : 'Show sections and pages'}
          className={ui.iconBtn}
          data-tip={isListShown ? 'Hide sections and pages' : 'Show sections and pages'}
          onClick={onToggleList}
          type="button">
          <PanelLeft strokeWidth={1.7} />
        </button>
      )}
      <nav aria-label="Breadcrumb" className={styles.crumbs}>
        <ol>
          {view === 'tasks' ? (
            <li>
              <span aria-current="page" className={styles.crumb}>
                Tasks
              </span>
            </li>
          ) : (
            [{label: 'Notes', place: NOWHERE}, ...crumbs].map((crumb, i, all) => (
              <li key={placeToHash(crumb.place)}>
                {i > 0 && <ChevronRightIcon aria-hidden />}
                {i === all.length - 1 ? (
                  <span aria-current="page" className={styles.crumb} title={crumb.label}>
                    {crumb.label}
                  </span>
                ) : (
                  <a
                    className={styles.crumb}
                    href={placeToHash(crumb.place)}
                    onClick={e => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onGo(crumb.place);
                    }}
                    title={crumb.label}>
                    {crumb.label}
                  </a>
                )}
              </li>
            ))
          )}
        </ol>
      </nav>
      {pins}
      <span className={styles.divider} />
      <button aria-label={isFocus ? 'Leave focus mode' : 'Focus mode'} aria-pressed={isFocus} className={ui.iconBtn} data-tip={isFocus ? 'Leave focus mode' : 'Focus mode: only the page'} data-tip-keys={modKey('\\')} onClick={onToggleFocus} type="button">
        {isFocus ? <ArrowsPointingInIcon /> : <ArrowsPointingOutIcon />}
      </button>
      {view === 'notes' && !isFocus && (
        <button
          aria-label={areTasksShown ? 'Hide the tasks panel' : 'Show the tasks panel'}
          aria-pressed={areTasksShown}
          className={ui.iconBtn}
          data-tip={areTasksShown ? 'Hide the tasks panel' : 'Show tasks beside your notes'}
          onClick={onToggleTasks}
          type="button">
          <PanelRight strokeWidth={1.7} />
        </button>
      )}
      <div className={styles.new}>
        <button className={`${ui.btn} ${ui.primary}`} onClick={onNew} type="button">
          <PlusIcon strokeWidth={2} />
          New note
        </button>
        <button aria-haspopup="menu" aria-label="More to add" className={`${ui.btn} ${ui.primary}`} data-tip="Section, notebook, task…" onClick={onNewMenu} type="button">
          <ChevronDownIcon />
        </button>
      </div>
    </header>
  );
});

export default TopBar;
