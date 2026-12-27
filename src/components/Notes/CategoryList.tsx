'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list; its rows are memoized */
import {closestCenter, DndContext, DragEndEvent, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors} from '@dnd-kit/core';
import {arrayMove, SortableContext, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {BarsArrowDownIcon, EllipsisHorizontalIcon, PencilSquareIcon, PlusIcon, TrashIcon} from '@heroicons/react/24/outline';
import {ArrowDown, ArrowUp, Pin, PinOff} from 'lucide-react';
import React, {useCallback, useMemo, useRef, useState} from 'react';

import {NOWHERE, placeToHash} from '@/lib/notes/place';
import type {INoteCategory} from '@/models/NoteCategory';

import {useBadgeSettings} from './BadgeSettingsContext';
import {DueDot, NoteStat, useNoteStats} from './openTasks';
import ItemEditor from './shell/ItemEditor';
import {Tile} from './shell/ItemIcon';
import {Anchor, MenuEntry, useMenu} from './shell/Menu';
import styles from './shell/rows.module.css';
import ui from './shell/ui.module.css';
import {stopClickAfterDrag} from './stopClickAfterDrag';
import type {NotesActions} from './useNotes';

const PINNED_KEY = 'NOTES_PINNED_CATEGORIES';
const SORT_KEY = 'NOTES_NOTEBOOKS_SORT_ALPHA';

function readPinned(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(PINNED_KEY) || '[]');
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch {
    return [];
  }
}
const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
};

interface RowProps {
  draggable: boolean;
  isMenuOpen: boolean;
  isOn: boolean;
  isPinned: boolean;
  notebook: INoteCategory;
  onMenu: (event: React.MouseEvent, notebook: INoteCategory) => void;
  onOpen: (event: React.MouseEvent, id: string) => void;
  rail: boolean;
  stat?: NoteStat;
}

const Row = React.memo(function Row({draggable, isMenuOpen, isOn, isPinned, notebook, onMenu, onOpen, rail, stat}: RowProps) {
  const id = String(notebook._id);
  const {getBadgeStyle} = useBadgeSettings();
  const {isDragging, listeners, setNodeRef, transform, transition} = useSortable({disabled: !draggable, id});
  const href = placeToHash({...NOWHERE, categoryId: id});
  const style = {transform: CSS.Translate.toString(transform), transition};
  if (rail) {
    const badge = stat?.todo.count ? getBadgeStyle(stat.todo.minDays) : null;
    return (
      <li className={isDragging ? styles.moving : undefined} ref={setNodeRef} style={style} {...listeners}>
        <a
          aria-current={isOn ? 'page' : undefined}
          aria-label={notebook.name}
          className={styles.tile}
          data-on={isOn}
          data-tip={badge ? `${notebook.name} · ${stat?.todo.count} to-do${stat?.todo.count === 1 ? '' : 's'}` : notebook.name}
          data-tip-side="right"
          draggable={false}
          href={href}
          onClick={e => onOpen(e, id)}
          onContextMenu={e => onMenu(e, notebook)}>
          <Tile item={notebook} size={24} />
          {badge && <i className={badge.className} style={badge.style} />}
        </a>
      </li>
    );
  }
  return (
    <li className={isDragging ? styles.moving : undefined} ref={setNodeRef} style={style}>
      <div className={styles.row} data-menu={isMenuOpen} data-on={isOn} onContextMenu={e => onMenu(e, notebook)}>
        <a aria-current={isOn ? 'page' : undefined} className={styles.link} draggable={false} href={href} onClick={e => onOpen(e, id)} {...listeners}>
          <Tile item={notebook} size={20} />
          <span className={styles.name}>{notebook.name}</span>
          <span className={styles.meta}>
            <DueDot stat={stat} />
            {isPinned && <Pin aria-label="Pinned" className={styles.pinned} fill="currentColor" strokeWidth={1.6} />}
          </span>
        </a>
        <button aria-haspopup="menu" aria-label={`Options for ${notebook.name}`} className={styles.more} onClick={e => onMenu(e, notebook)} type="button">
          <EllipsisHorizontalIcon />
        </button>
      </div>
    </li>
  );
});

/** Every notebook: pinned ones first, then your own order (drag) or A–Z. */
const CategoryList = React.memo(function CategoryList({
  actions,
  categories,
  failed,
  onOpened,
  rail = false,
  selectedId,
}: {
  actions: NotesActions;
  categories?: INoteCategory[];
  failed?: boolean;
  onOpened?: () => void;
  /** Icons only */
  rail?: boolean;
  selectedId: string | null;
}) {
  const stats = useNoteStats().categories;
  const [pinned, setPinned] = useState(readPinned);
  const [isAlpha, setIsAlpha] = useState(() => readFlag(SORT_KEY));
  const [editor, setEditor] = useState<{anchor: Anchor; notebook?: INoteCategory} | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const {anchor, menu, open} = useMenu();

  const {rest, top} = useMemo(() => {
    const all = categories || [];
    const others = all.filter(notebook => !pinned.includes(String(notebook._id)));
    return {
      rest: isAlpha ? [...others].sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'})) : others,
      top: all.filter(notebook => pinned.includes(String(notebook._id))),
    };
  }, [categories, isAlpha, pinned]);

  const togglePin = useCallback((id: string) => {
    setPinned(prev => {
      const next = prev.includes(id) ? prev.filter(other => other !== id) : [...prev, id];
      store(PINNED_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  const reorder = useCallback((from: number, to: number) => void actions.reorderNotebooks([...top, ...arrayMove(rest, from, to)]), [actions, rest, top]);

  const now = useRef({dragging, isAlpha, pinned, reorder, rest});
  now.current = {dragging, isAlpha, pinned, reorder, rest};
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const onMenu = useCallback(
    (event: React.MouseEvent, notebook: INoteCategory) => {
      const id = String(notebook._id);
      const target = event.currentTarget as HTMLElement;
      // A long press on a phone starts a drag, and the browser reports it as a right-click too
      if (now.current.dragging) {
        event.preventDefault();
        return;
      }
      const isPinned = now.current.pinned.includes(id);
      const at = now.current.rest.findIndex(item => item._id === id);
      const canMove = !now.current.isAlpha && !isPinned;
      const entries: MenuEntry[] = [
        {label: isPinned ? 'Unpin' : 'Pin to the top', Icon: isPinned ? PinOff : Pin, onSelect: () => togglePin(id)},
        {label: 'Rename, icon and colour', Icon: PencilSquareIcon, onSelect: () => setEditor({anchor: target, notebook})},
        canMove && at > 0 && {label: 'Move up', Icon: ArrowUp, onSelect: () => now.current.reorder(at, at - 1)},
        canMove && at < now.current.rest.length - 1 && {label: 'Move down', Icon: ArrowDown, onSelect: () => now.current.reorder(at, at + 1)},
        {kind: 'separator'},
        {label: 'Delete', Icon: TrashIcon, danger: true, onSelect: () => void actions.removeNotebook(notebook)},
      ];
      setMenuFor(id);
      open(event, entries, `Options for ${notebook.name}`);
    },
    [actions, open, togglePin],
  );
  const onOpen = useCallback(
    (event: React.MouseEvent, id: string) => {
      // New tab, new window or download: leave those to the browser
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      actions.go({...NOWHERE, categoryId: id});
      onOpened?.();
    },
    [actions, onOpened],
  );

  const sensors = useSensors(useSensor(MouseSensor, {activationConstraint: {distance: 8}}), useSensor(TouchSensor, {activationConstraint: {delay: 250, tolerance: 8}}));
  const onDragEnd = ({active, over}: DragEndEvent) => {
    setDragging(null);
    if (!over || active.id === over.id) return;
    const from = rest.findIndex(item => item._id === active.id);
    const to = rest.findIndex(item => item._id === over.id);
    if (from !== -1 && to !== -1) reorder(from, to);
  };

  const row = (notebook: INoteCategory, isPinned: boolean) => {
    const id = String(notebook._id);
    return (
      <Row
        draggable={!isPinned && !isAlpha}
        isMenuOpen={!!anchor && menuFor === id}
        isOn={id === selectedId}
        isPinned={isPinned}
        key={id}
        notebook={notebook}
        onMenu={onMenu}
        onOpen={onOpen}
        rail={rail}
        stat={stats[id]}
      />
    );
  };
  const moved = dragging ? rest.find(item => item._id === dragging) : null;
  const listClass = `${styles.list} ${rail ? styles.rail : ''}`;
  return (
    <nav aria-label="Notebooks">
      {!rail && (
        <div className={styles.head}>
          <span>Notebooks</span>
          <button
            aria-label={isAlpha ? 'Back to your own order' : 'Sort notebooks A to Z'}
            aria-pressed={isAlpha}
            className={`${ui.iconBtn} ${ui.small}`}
            data-tip={isAlpha ? 'Back to your own order' : 'Sort A to Z'}
            onClick={() => {
              store(SORT_KEY, String(!isAlpha));
              setIsAlpha(!isAlpha);
            }}
            type="button">
            <BarsArrowDownIcon />
          </button>
          <button aria-label="New notebook" className={`${ui.iconBtn} ${ui.small}`} data-tip="New notebook" onClick={e => setEditor({anchor: e.currentTarget})} type="button">
            <PlusIcon />
          </button>
        </div>
      )}
      {!categories && !failed && (
        <div className={`${listClass} ${styles.waiting}`}>
          {[64, 48, 72, 55].map(width => (
            <span className={styles.wait} key={width} style={{'--w': rail ? '0' : `${width}%`} as React.CSSProperties} />
          ))}
        </div>
      )}
      {failed && !rail && (
        <p className={styles.note}>
          Your notebooks couldn’t be loaded.{' '}
          <button onClick={() => actions.retry('categories')} type="button">
            Try again
          </button>
        </p>
      )}
      {categories && !categories.length && !rail && (
        <p className={styles.note}>
          A notebook holds sections and pages.{' '}
          <button onClick={e => setEditor({anchor: e.currentTarget})} type="button">
            Make your first one
          </button>
        </p>
      )}
      {!!top.length && <ul className={listClass}>{top.map(notebook => row(notebook, true))}</ul>}
      <DndContext
        collisionDetection={closestCenter}
        onDragCancel={() => setDragging(null)}
        onDragEnd={onDragEnd}
        onDragStart={({active}) => {
          stopClickAfterDrag();
          setDragging(String(active.id));
        }}
        sensors={sensors}>
        <SortableContext items={rest.map(notebook => String(notebook._id))} strategy={verticalListSortingStrategy}>
          <ul className={listClass}>{rest.map(notebook => row(notebook, false))}</ul>
        </SortableContext>
        <DragOverlay dropAnimation={null}>{moved && <span className={styles.ghost}>{moved.name}</span>}</DragOverlay>
      </DndContext>
      {rail && (
        <div className={styles.list} style={{alignItems: 'center'}}>
          <button aria-label="New notebook" className={styles.tile} data-tip="New notebook" data-tip-side="right" onClick={e => setEditor({anchor: e.currentTarget})} type="button">
            <PlusIcon height={18} width={18} />
          </button>
        </div>
      )}
      {menu}
      {editor && (
        <ItemEditor
          anchor={editor.anchor}
          initial={editor.notebook && {color: editor.notebook.color || '#000000', icon: editor.notebook.icon || 'Folder', image: editor.notebook.image || null, name: editor.notebook.name}}
          onClose={() => setEditor(null)}
          onSubmit={look => void (editor.notebook ? actions.renameNotebook(editor.notebook, look) : actions.addNotebook(look))}
          placeholder="Notebook name"
          submitLabel={editor.notebook ? 'Save' : 'Create'}
          title={editor.notebook ? 'Edit notebook' : 'New notebook'}
          withKind={!editor.notebook}
        />
      )}
    </nav>
  );
});

export default CategoryList;
