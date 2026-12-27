'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists that change with the window */
import {Clock, Layers, MoreHorizontal, Pencil, Pin, Plus, Star, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import {dotOf} from '@/lib/bookmarksClient';

import lib from '../Notes/shell/library.module.css';
import {type MenuEntry, useMenu} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import {GENERAL, isSame, LONGEST, nameOf, type View} from './prompts';

export interface Shelf {
  categories: [name: string, count: number][];
  counts: {all: number; favorites: number; pinned: number; recent: number};
}
interface Props {
  isSheet?: boolean;
  /** A prompt was dropped on one of them */
  onDrop: (view: View, id: string) => void;
  onNew: (e: React.MouseEvent<HTMLElement>) => void;
  onRemove: (name: string) => void;
  onRename: (from: string, to: string) => void;
  /** `isPointed`: with the mouse, so the keyboard isn’t needed in this list */
  onView: (view: View, isPointed: boolean) => void;
  shelf: Shelf;
  view: View;
}
const takes = (view: View) => view.kind === 'category' || view.kind === 'favorites' || view.kind === 'pinned';

/** The groups on the left: what can be looked at, and where a prompt can be dropped. */
export default function Rail({isSheet = false, onDrop, onNew, onRemove, onRename, onView, shelf: {categories, counts}, view}: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [over, setOver] = useState<View | null>(null);
  const {menu, open} = useMenu();

  const entry = (id: View, icon: React.ReactNode, count: number, more?: MenuEntry[]) => {
    const name = nameOf(id);
    const showMore = (e: React.MouseEvent) => {
      if (more) open(e, more, name);
    };
    return (
      <div
        className={lib.entry}
        data-drop={!!over && isSame(over, id)}
        data-extra={!!more}
        data-on={isSame(view, id)}
        key={`${id.kind} ${name}`}
        onContextMenu={showMore}
        onDragLeave={() => setOver(null)}
        onDragOver={e => {
          if (!takes(id) || !e.dataTransfer.types.includes('text/prompt-id')) return;
          e.preventDefault();
          if (!over || !isSame(over, id)) setOver(id);
        }}
        onDrop={e => {
          setOver(null);
          const prompt = e.dataTransfer.getData('text/prompt-id');
          if (!takes(id) || !prompt) return;
          e.preventDefault();
          onDrop(id, prompt);
        }}>
        <button aria-current={isSame(view, id) ? 'page' : undefined} onClick={e => onView(id, e.detail > 0)} type="button">
          {icon}
          <span>{name}</span>
          {count > 0 && <small>{count}</small>}
        </button>
        {more && (
          <button aria-label={`More for ${name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="More" onClick={showMore} type="button">
            <MoreHorizontal />
          </button>
        )}
      </div>
    );
  };
  return (
    <nav aria-label="Categories" className={`${lib.rail} ${isSheet ? lib.sheet : ''}`}>
      {entry({kind: 'all'}, <Layers />, counts.all)}
      {entry({kind: 'pinned'}, <Pin />, counts.pinned)}
      {entry({kind: 'favorites'}, <Star />, counts.favorites)}
      {entry({kind: 'recent'}, <Clock />, counts.recent)}

      <h3>
        Categories
        <button aria-label="New category" className={`${ui.iconBtn} ${ui.small}`} data-tip="New category" onClick={onNew} type="button">
          <Plus />
        </button>
      </h3>
      {categories.map(([name, count]) =>
        renaming === name ? (
          <input
            aria-label={`New name for ${name}`}
            autoFocus
            className={ui.field}
            defaultValue={name}
            key={name}
            maxLength={LONGEST.category}
            onBlur={e => {
              setRenaming(null);
              const to = e.target.value.trim();
              if (to && to !== name) onRename(name, to);
            }}
            onFocus={e => e.target.select()}
            onKeyDown={e => {
              if (e.key !== 'Enter' && e.key !== 'Escape') return;
              // Or the same press would also answer the question that may come up
              e.preventDefault();
              if (e.key === 'Escape') e.currentTarget.value = name;
              e.currentTarget.blur();
            }}
          />
        ) : (
          entry({kind: 'category', name}, <i className={lib.dot} style={{background: dotOf(name)}} />, count, [
            {Icon: Pencil, label: 'Rename', onSelect: () => setRenaming(name)},
            name !== GENERAL && {Icon: Trash2, danger: true, label: 'Remove this category', onSelect: () => onRemove(name)},
          ])
        ),
      )}
      {!isSheet && (
        <p className={lib.note}>
          Enter copies the chosen prompt, Shift+Enter also closes. Arrows move, N new, E edit, P pin, F favourite. Drag a prompt onto a category to move it. Alt+P opens this from anywhere in Notes.
        </p>
      )}
      {menu}
    </nav>
  );
}
