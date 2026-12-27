'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the cards are memoized */
import {Search, SlidersHorizontal, X} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';

import {api} from '../../Tasks/api';
import type {Task} from '../../Tasks/types';
import {Feedback} from '../shell/feedback';
import type {Anchor} from '../shell/Menu';
import Tooltips from '../shell/Tooltips';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import Board from './Board';
import {draftOf} from './draft';
import {itemsIn} from './keys';
import {useMenus} from './menus';
import {matches, noteOf, type NoteRef, tabOf} from './model';
import ReminderFormWindow from './ReminderFormWindow';
import styles from './StandaloneBoard.module.css';
import {type Put, useActions} from './useActions';
import {useView} from './useView';
import ViewOptions from './ViewOptions';

interface Props {
  /** Every task the page has loaded */
  all: Task[];
  onChange: Put;
  onNavigate: (note: NoteRef, tab?: string) => void;
  /** The completed ones are what the page shows now */
  onlyDone: boolean;
  /** Those that the page's own filters let through */
  shown: Task[];
}

/** The board on a page of its own: the page keeps the tasks and has the filters. */
export default function StandaloneBoard({all, onChange, onNavigate, onlyDone, shown}: Props) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [view, setView] = useView();
  const isTouch = useMedia('(max-width: 760px), (pointer: coarse)');
  const box = useRef<HTMLDivElement>(null);
  const reload = async () => {
    try {
      const {tasks} = await api.listWithMeta(false);
      onChange(() => fresh(tasks));
    } catch {
      // What is shown stays; the next change asks again
    }
  };
  const {actions, fresh, starred, unfolded, waiting} = useActions({items: all, name: 'reminders board', onReload: () => void reload(), put: onChange});
  const openNote = (task: Task) => {
    const note = noteOf(task);
    if (note) onNavigate(note, tabOf(task));
  };
  const {menu, on} = useMenus({actions, edit: setEditing, isTouch, openNote, starred, waiting});
  const tasks = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return shown.filter(task => matches(task, words));
  }, [query, shown]);
  const close = () => {
    const id = editing?._id;
    setEditing(null);
    requestAnimationFrame(() => itemsIn(box.current).find(item => item.closest('[data-id]')?.getAttribute('data-id') === id)?.focus({preventScroll: true}));
  };

  return (
    <div className={styles.page} data-board="page" ref={box}>
      <div className={styles.bar}>
        <label className={ui.search}>
          <Search />
          <input aria-label="Search tasks" onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Escape' && setQuery('')} placeholder="Search titles, notes and steps" type="search" value={query} />
          {query && (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          )}
        </label>
        {query && !tasks.length && <p>Nothing matches.</p>}
        <button aria-expanded={!!anchor} className={ui.btn} onClick={e => setAnchor(anchor ? null : e.currentTarget)} type="button">
          <SlidersHorizontal /> View
        </button>
      </div>
      <Board isTouch={isTouch} on={on} onlyDone={onlyDone} starred={starred} tasks={tasks} unfolded={unfolded} waiting={waiting} />
      {menu}
      {anchor && <ViewOptions anchor={anchor} hasFilters={false} layout={onlyDone ? 'done' : 'board'} onChange={setView} onClose={() => setAnchor(null)} onFoldAll={isFolded => void actions.foldAll(shown, isFolded)} view={view} />}
      {editing && (
        <ReminderFormWindow
          noun="task"
          onClose={close}
          onDelete={task => {
            close();
            actions.remove(task);
          }}
          onOpenNote={openNote}
          onSaved={close}
          save={(task, patch) => actions.save(all.find(each => each._id === task._id) || task, patch)}
          start={draftOf(editing)}
          task={editing}
        />
      )}
      <Tooltips />
      <Feedback />
    </div>
  );
}
