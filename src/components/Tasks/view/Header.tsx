'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one bar */
import {ChevronDown, ChevronsDownUp, ChevronsUpDown, Columns3, List, MoreHorizontal, Plus, Search, Send, SlidersHorizontal, Sparkles, X} from 'lucide-react';
import React, {useState} from 'react';

import {MenuEntry, useMenu} from '../../Notes/shell/Menu';
import ui from '../../Notes/shell/ui.module.css';
import {CloseButton, FrameControls, MaxButton} from '../../Notes/shell/Window';
import {Group, Mode, Scope, SMART} from './model';
import {SMART_ICONS} from './Rail';
import type {TasksView} from './useTasksView';
import styles from './view.module.css';
import ViewOptions from './ViewOptions';

const MODES: {Icon: typeof List; key: Mode; label: string}[] = [
  {Icon: List, key: 'list', label: 'List'},
  {Icon: Columns3, key: 'board', label: 'Board'},
];
const HEADINGS: Partial<Record<Group['kind'], string>> = {mine: 'My groups', person: 'People', project: 'Projects', vendor: 'Vendors'};

/** The title, search, how the tasks are shown, and what can be made. One row at every width. */
export default function Header({
  frame,
  isPhone,
  more,
  onAssign,
  onCapture,
  onNew,
  searchField,
  view,
}: {
  /** The pop-out draws its window buttons here */
  frame?: FrameControls;
  isPhone: boolean;
  /** What else the "…" menu offers */
  more: MenuEntry[];
  onAssign: () => void;
  onCapture: () => void;
  onNew: () => void;
  searchField: React.RefObject<HTMLInputElement>;
  view: TasksView;
}) {
  const {actions, counts, groups, isAllFolded, mode, scope, setMode, setScope, setTyped, shownCount, title, typed} = view;
  const menu = useMenu();
  const [options, setOptions] = useState<HTMLElement | null>(null);
  // Phones: the search takes the place of the bar while it is used
  const [isFinding, setIsFinding] = useState(false);

  const openLists = (e: React.MouseEvent) => {
    const pick = (next: Scope, label: string, count: number | undefined, Icon?: (typeof SMART_ICONS)['open']): MenuEntry => ({
      checked: scope.kind === next.kind && scope.key === next.key,
      hint: count ? String(count) : undefined,
      Icon,
      label,
      onSelect: () => setScope(next),
    });
    let last = '';
    menu.open(
      e,
      [
        ...SMART.map(s => pick({key: s.key, kind: 'smart'}, s.label, counts[`smart:${s.key}`], SMART_ICONS[s.key])),
        ...groups.flatMap(group => {
          const heading = HEADINGS[group.kind] || '';
          const isNew = heading !== last;
          last = heading;
          return [isNew && ({kind: 'heading', label: heading} as MenuEntry), pick({key: group.key, kind: 'group'}, group.label, counts[`group:${group.key}`])];
        }),
      ],
      'Task lists',
    );
  };
  const foldLabel = isAllFolded ? 'Unfold all groups' : 'Fold all groups';
  const canFold = view.canFold;
  const isSearching = isPhone && (isFinding || !!typed);

  const search = (
    <div className={`${ui.search} ${styles.search}`}>
      <Search />
      <input
        aria-label="Search tasks"
        autoComplete="off"
        autoFocus={isSearching}
        onBlur={() => setIsFinding(false)}
        onChange={e => setTyped(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Escape' || !typed) return;
          e.preventDefault();
          e.stopPropagation();
          setTyped('');
          e.currentTarget.blur();
        }}
        placeholder="Search tasks"
        ref={searchField}
        value={typed}
      />
      {(typed || isSearching) && (
        <button
          aria-label="Clear the search"
          onClick={() => {
            setTyped('');
            setIsFinding(false);
          }}
          onMouseDown={e => e.preventDefault()}
          type="button">
          <X />
        </button>
      )}
    </div>
  );
  if (isSearching)
    return (
      <header className={styles.bar} data-tasks-head>
        {search}
      </header>
    );

  const icon = (label: string, Icon: typeof List, onClick: (e: React.MouseEvent) => void, className = '') => (
    <button aria-label={label} className={`${ui.iconBtn} ${className}`} data-tip={label} onClick={onClick} type="button">
      <Icon />
    </button>
  );
  return (
    <header className={styles.bar} data-tasks-head>
      <button aria-haspopup="menu" className={styles.titleButton} onClick={openLists} type="button">
        <span>{title}</span>
        <small>{shownCount || ''}</small>
        <ChevronDown />
      </button>
      <div className={styles.titleText}>
        <h2 title={title}>{title}</h2>
        <small>{shownCount || ''}</small>
      </div>
      {isPhone ? icon('Search tasks', Search, () => setIsFinding(true)) : search}
      {!isPhone && (
        <div aria-label="Show tasks as" className={`${styles.seg} ${styles.modes}`} role="radiogroup">
          {MODES.map(({Icon, key, label}) => (
            <button aria-checked={mode === key} aria-label={label} key={key} onClick={() => setMode(key)} role="radio" type="button">
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
      <button aria-expanded={!!options} aria-haspopup="dialog" aria-label="View" className={`${ui.btn} ${styles.viewButton}`} onClick={e => setOptions(options ? null : e.currentTarget)} type="button">
        <SlidersHorizontal />
        <span>View</span>
      </button>
      {!isPhone && canFold && icon(foldLabel, isAllFolded ? ChevronsUpDown : ChevronsDownUp, actions.foldAll)}
      {!isPhone && (
        <>
          <i className={styles.rule} />
          {icon('Create a task from pasted email or notes with AI', Sparkles, onCapture)}
          {icon('Assign work to someone', Send, onAssign)}
          <button className={`${ui.btn} ${ui.primary}`} onClick={onNew} title="With all its details and its own page" type="button">
            <Plus />
            New task
          </button>
        </>
      )}
      {icon('More', MoreHorizontal, e =>
        menu.open(
          e,
          isPhone
            ? [
                {Icon: Plus, label: 'New task with all details', onSelect: onNew},
                {Icon: Sparkles, label: 'Create a task with AI', onSelect: onCapture},
                {Icon: Send, label: 'Assign work to someone', onSelect: onAssign},
                {kind: 'separator'},
                ...MODES.map(({Icon, key, label}) => ({checked: mode === key, Icon, label, onSelect: () => setMode(key)})),
                canFold && {Icon: isAllFolded ? ChevronsUpDown : ChevronsDownUp, label: foldLabel, onSelect: actions.foldAll},
                {kind: 'separator'},
                ...more,
              ]
            : more,
          'More',
          'end',
        ),
      )}
      {frame && (
        <>
          <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />
          <CloseButton onClose={frame.close} />
        </>
      )}
      {menu.menu}
      {options && <ViewOptions anchor={options} isPhone={isPhone} onClose={() => setOptions(null)} view={view} />}
    </header>
  );
}
