'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short row of tabs; the row itself is memoized */
import {closestCenter, DndContext, DragEndEvent, MouseSensor, TouchSensor, useSensor, useSensors} from '@dnd-kit/core';
import {horizontalListSortingStrategy, SortableContext, useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {AlertTriangle, ArrowLeft, ArrowRight, Flag, MoreHorizontal, Palette, PenLine, Plus, Trash2} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {Task} from '../../Tasks/types';
import {useBadgeSettings} from '../BadgeSettingsContext';
import {askFirst} from '../shell/feedback';
import {Menu, MenuEntry, Popover} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {stopClickAfterDrag} from '../stopClickAfterDrag';
import textStyles from './editor.module.css';
import styles from './note.module.css';
import type {NoteStore, NoteTab} from './noteStore';

const WHITE = '#ffffff';
const COLORS = [
  ['No colour', WHITE],
  ['Red', '#f87171'],
  ['Orange', '#fb923c'],
  ['Yellow', '#facc15'],
  ['Green', '#4ade80'],
  ['Teal', '#2dd4bf'],
  ['Blue', '#60a5fa'],
  ['Purple', '#a78bfa'],
  ['Pink', '#f472b6'],
  ['Grey', '#94a3b8'],
];
/** Names a note's only tab gets by itself */
const PLAIN = /^(main|general|notes?|tab 1|untitled|)$/i;

/** One tab that was never named or coloured isn't worth a row of its own. */
export const hasTabRow = (tabs: NoteTab[], noteTitle: string) => tabs.length > 1 || !(PLAIN.test(tabs[0].title.trim()) || tabs[0].title === noteTitle) || tabs[0].color.toLowerCase() !== WHITE;

const DAY = 86_400_000;
/** Open to-dos of each tab: how many, and how soon the first one is due. */
function useDue(tabs: NoteTab[], tasks: Task[]) {
  return useMemo(() => {
    const due = new Map<string, {count: number; days: number | null}>();
    const today = new Date().setHours(0, 0, 0, 0);
    tabs.forEach(tab => {
      const mine = tasks.filter(task => (task.tabId ? task.tabId === tab.id : !!task.tabName && task.tabName === tab.title));
      const days = mine.filter(task => task.dueDate).map(task => Math.round((new Date(task.dueDate as string).setHours(0, 0, 0, 0) - today) / DAY));
      if (mine.length) due.set(tab.key, {count: mine.length, days: days.length ? Math.min(...days) : null});
    });
    return due;
  }, [tabs, tasks]);
}

interface TabProps {
  due?: {count: number; days: number | null};
  isActive: boolean;
  isRenaming: boolean;
  onMenu: (event: React.MouseEvent, tab: NoteTab) => void;
  onOpen: (key: string) => void;
  onRename: (key: string | null) => void;
  onStep: (event: React.KeyboardEvent, tab: NoteTab) => void;
  store: NoteStore;
  tab: NoteTab;
}
function Tab({due, isActive, isRenaming, onMenu, onOpen, onRename, onStep, store, tab}: TabProps) {
  const {getBadgeStyle} = useBadgeSettings();
  const {isDragging, listeners, setNodeRef, transform, transition} = useSortable({disabled: isRenaming, id: tab.key});
  const badge = due && getBadgeStyle(due.days);
  const finish = (name: string | null) => {
    if (name?.trim()) store.update(tab.key, {title: name.trim()});
    onRename(null);
  };
  return (
    <span className={styles.tab} data-active={isActive} data-dragging={isDragging} data-tab={tab.key} ref={setNodeRef} role="presentation" style={{transform: CSS.Translate.toString(transform), transition}} {...listeners}>
      {isRenaming ? (
        <input
          aria-label="Tab name"
          autoFocus
          defaultValue={tab.title}
          maxLength={60}
          onBlur={e => finish(e.currentTarget.value)}
          onFocus={e => e.currentTarget.select()}
          onInput={e => (e.currentTarget.style.width = `${Math.max(6, e.currentTarget.value.length + 1)}ch`)}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.key === 'Enter') finish(e.currentTarget.value);
            if (e.key === 'Escape') finish(null);
          }}
          style={{width: `${Math.max(6, tab.title.length + 1)}ch`}}
          type="text"
        />
      ) : (
        <button aria-selected={isActive} onClick={() => onOpen(tab.key)} onContextMenu={e => onMenu(e, tab)} onDoubleClick={() => onRename(tab.key)} onKeyDown={e => onStep(e, tab)} role="tab" tabIndex={isActive ? 0 : -1} type="button">
          {tab.color.toLowerCase() !== WHITE && <i style={{background: tab.color}} />}
          <span>{tab.title}</span>
          {tab.isImportant && <AlertTriangle aria-label="important" className={styles.important} role="img" />}
          {tab.isFlagged && <Flag aria-label="flagged" className={styles.flagged} role="img" />}
          {due && badge && (
            <b className={badge.className} data-tip={`${due.count} open to-do${due.count === 1 ? '' : 's'}`} style={badge.style}>
              {due.count}
            </b>
          )}
        </button>
      )}
      {isActive && !isRenaming && (
        <button aria-label={`Options for ${tab.title}`} className={styles.tabMore} onClick={e => onMenu(e, tab)} type="button">
          <MoreHorizontal />
        </button>
      )}
    </span>
  );
}

interface Props {
  activeKey: string;
  onOpen: (key: string) => void;
  store: NoteStore;
  tabs: NoteTab[];
  tasks: Task[];
}
const NoteTabs = React.memo(function NoteTabs({activeKey, onOpen, store, tabs, tasks}: Props) {
  const due = useDue(tabs, tasks);
  const row = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{anchor: HTMLElement; byKeyboard: boolean; tab: NoteTab | null} | null>(null);
  const [coloring, setColoring] = useState<{anchor: HTMLElement; key: string} | null>(null);
  const sensors = useSensors(useSensor(MouseSensor, {activationConstraint: {distance: 6}}), useSensor(TouchSensor, {activationConstraint: {delay: 250, tolerance: 6}}));

  useEffect(() => {
    row.current?.querySelector(`[data-tab="${activeKey}"]`)?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }, [activeKey, tabs.length]);

  const onMenu = useCallback((event: React.MouseEvent, tab: NoteTab | null) => {
    event.preventDefault();
    setMenu({anchor: event.currentTarget as HTMLElement, byKeyboard: event.detail === 0, tab});
  }, []);
  const remove = async (tab: NoteTab) => {
    const isSure = await askFirst({body: 'The text in this tab is deleted with it.', confirmLabel: 'Delete tab', danger: true, title: `Delete “${tab.title}”?`});
    if (!isSure) return;
    if (tab.key === activeKey) {
      const at = tabs.findIndex(item => item.key === tab.key);
      onOpen((tabs[at + 1] || tabs[at - 1]).key);
    }
    store.remove(tab.key);
  };
  const entriesFor = (tab: NoteTab, anchor: HTMLElement): MenuEntry[] => {
    const at = tabs.findIndex(item => item.key === tab.key);
    return [
      {hint: 'F2', Icon: PenLine, label: 'Rename', onSelect: () => setRenaming(tab.key)},
      {Icon: Palette, label: 'Colour…', onSelect: () => setColoring({anchor, key: tab.key})},
      {Icon: AlertTriangle, label: tab.isImportant ? 'Not important' : 'Mark important', onSelect: () => store.update(tab.key, {isImportant: !tab.isImportant})},
      {Icon: Flag, label: tab.isFlagged ? 'Remove the flag' : 'Flag', onSelect: () => store.update(tab.key, {isFlagged: !tab.isFlagged})},
      tabs.length > 1 && {kind: 'separator'},
      at > 0 && {Icon: ArrowLeft, label: 'Move left', onSelect: () => store.move(tab.key, at - 1)},
      at < tabs.length - 1 && {Icon: ArrowRight, label: 'Move right', onSelect: () => store.move(tab.key, at + 1)},
      tabs.length > 1 && {kind: 'separator'},
      tabs.length > 1 && {danger: true, Icon: Trash2, label: 'Delete tab…', onSelect: () => void remove(tab)},
    ];
  };
  const onStep = (event: React.KeyboardEvent, tab: NoteTab) => {
    const at = tabs.findIndex(item => item.key === tab.key);
    const to = {ArrowLeft: at - 1, ArrowRight: at + 1, End: tabs.length - 1, Home: 0}[event.key];
    if (event.key === 'F2') setRenaming(tab.key);
    else if (to !== undefined && tabs[to]) {
      onOpen(tabs[to].key);
      row.current?.querySelector<HTMLElement>(`[data-tab="${tabs[to].key}"] [role="tab"]`)?.focus();
    } else return;
    event.preventDefault();
  };
  const onDragEnd = ({active, over}: DragEndEvent) => {
    if (over && active.id !== over.id) store.move(String(active.id), tabs.findIndex(tab => tab.key === over.id));
  };
  const painted = coloring && tabs.find(tab => tab.key === coloring.key);

  return (
    <div className={styles.tabRow}>
      <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd} onDragStart={stopClickAfterDrag} sensors={sensors}>
        <SortableContext items={tabs.map(tab => tab.key)} strategy={horizontalListSortingStrategy}>
          <div aria-label="Tabs of this note" className={styles.tabs} onWheel={e => !e.deltaX && (e.currentTarget.scrollLeft += e.deltaY)} ref={row} role="tablist">
            {tabs.map(tab => (
              <Tab due={due.get(tab.key)} isActive={tab.key === activeKey} isRenaming={renaming === tab.key} key={tab.key} onMenu={onMenu} onOpen={onOpen} onRename={setRenaming} onStep={onStep} store={store} tab={tab} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <button aria-label="Add a tab" className={`${ui.iconBtn} ${ui.small}`} data-tip="Add a tab" onClick={() => onOpen(store.add())} type="button">
        <Plus />
      </button>
      {tabs.length > 6 && (
        <button aria-label="All tabs" className={`${ui.iconBtn} ${ui.small}`} data-tip="All tabs" onClick={e => onMenu(e, null)} type="button">
          <MoreHorizontal />
        </button>
      )}
      {menu && (
        <Menu
          align={menu.tab ? 'start' : 'end'}
          anchor={menu.anchor}
          entries={menu.tab ? entriesFor(menu.tab, menu.anchor) : tabs.map(tab => ({checked: tab.key === activeKey, label: tab.title, onSelect: () => onOpen(tab.key)}))}
          focusFirst={menu.byKeyboard}
          label={menu.tab ? `Options for ${menu.tab.title}` : 'All tabs'}
          onClose={() => setMenu(null)}
        />
      )}
      {coloring && painted && (
        <Popover anchor={coloring.anchor.isConnected ? coloring.anchor : row.current || document.body} label="Tab colour" onClose={() => setColoring(null)} sheet={false}>
          <div className={textStyles.panel}>
            <div className={styles.dots}>
              {COLORS.map(([name, value]) => (
                <button
                  aria-label={name}
                  aria-pressed={painted.color.toLowerCase() === value}
                  data-tip={name}
                  key={value}
                  onClick={() => {
                    store.update(coloring.key, {color: value});
                    setColoring(null);
                  }}
                  style={{background: value}}
                  type="button"
                />
              ))}
            </div>
            <footer>
              <label>
                <input onChange={e => store.update(coloring.key, {color: e.target.value})} type="color" value={/^#[0-9a-f]{6}$/i.test(painted.color) ? painted.color : WHITE} />
                Another colour
              </label>
            </footer>
          </div>
        </Popover>
      )}
    </div>
  );
});
export default NoteTabs;
