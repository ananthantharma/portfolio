'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists that change with the window */
import {ArrowUpRight, Bookmark, Clock, Inbox, Pencil, Plus, Star} from 'lucide-react';
import React, {useState} from 'react';

import {BOOKMARK_DRIVE_FOLDER, dotOf, UNSORTED} from '@/lib/bookmarksClient';

import {linkIcon, type VendorOption} from '../../Tasks/TaskExtras';
import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import {plural} from './useBookmarks';

export type View = 'all' | 'favorites' | 'recent' | `cat:${string}` | `page:${string}` | `tag:${string}`;
export interface Shelf {
  collections: [name: string, count: number][];
  counts: {all: number; favorites: number; recent: number; unsorted: number};
  pages: {count: number; id: string; page?: VendorOption}[];
  tags: [name: string, count: number][];
}

const SOME = 14;
const Dot = ({name}: {name: string}) => <i className={lib.dot} style={{background: dotOf(name)}} />;

interface Props {
  isSheet?: boolean;
  onDrop: (view: View, data: DataTransfer) => void;
  onGo?: (page: VendorOption) => void;
  onNew: (e: React.MouseEvent) => void;
  onRename: (from: string, to: string) => void;
  onView: (view: View) => void;
  shelf: Shelf;
  view: View;
}

/** The groups on the left: what can be looked at, and where things can be dropped. */
export default function Rail({isSheet = false, onDrop, onGo, onNew, onRename, onView, shelf: {collections, counts, pages, tags}, view}: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [over, setOver] = useState<View | null>(null);
  const [isAll, setIsAll] = useState(false);

  const entry = (id: View, label: string, icon: React.ReactNode, count: number, extra?: React.ReactNode) => (
    <div
      className={lib.entry}
      data-drop={over === id}
      data-extra={!!extra}
      data-on={view === id}
      data-takes={id !== 'all' && id !== 'recent'}
      key={id}
      onDragLeave={() => setOver(null)}
      onDragOver={e => {
        if (id === 'all' || id === 'recent') return;
        e.preventDefault();
        e.stopPropagation();
        setOver(id);
      }}
      onDrop={e => {
        setOver(null);
        if (id === 'all' || id === 'recent') return;
        e.preventDefault();
        e.stopPropagation();
        onDrop(id, e.dataTransfer);
      }}>
      <button aria-current={view === id ? 'page' : undefined} onClick={() => onView(id)} type="button">
        {icon}
        <span>{label}</span>
        {count > 0 && <small>{count}</small>}
      </button>
      {extra}
    </div>
  );
  return (
    <nav aria-label="Collections" className={`${lib.rail} ${isSheet ? lib.sheet : ''}`}>
      {entry('all', 'All bookmarks', <Bookmark />, counts.all)}
      {entry(`cat:${UNSORTED}`, UNSORTED, <Inbox />, counts.unsorted)}
      {entry('favorites', 'Favourites', <Star />, counts.favorites)}
      {entry('recent', 'Recently opened', <Clock />, counts.recent)}

      <h3>
        Collections
        <button aria-label="New collection" className={`${ui.iconBtn} ${ui.small}`} data-tip="New collection" onClick={onNew} type="button">
          <Plus />
        </button>
      </h3>
      {collections.map(([name, count]) =>
        renaming === name ? (
          <input
            aria-label={`New name for ${name}`}
            autoFocus
            className={ui.field}
            defaultValue={name}
            key={name}
            onBlur={e => {
              setRenaming(null);
              const to = e.target.value.trim();
              if (to && to !== name) onRename(name, to);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') {
                e.preventDefault();
                e.currentTarget.value = name;
                e.currentTarget.blur();
              }
            }}
          />
        ) : (
          entry(
            `cat:${name}`,
            name,
            <Dot name={name} />,
            count,
            count > 0 && (
              <button aria-label={`Rename ${name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Rename" onClick={() => setRenaming(name)} type="button">
                <Pencil />
              </button>
            ),
          )
        ),
      )}

      {pages.length > 0 && <h3>Pages</h3>}
      {pages.map(({count, id, page}) => {
        const Icon = linkIcon(page?.kind);
        return entry(
          `page:${id}`,
          page?.name || 'A page that was removed',
          <Icon data-kind={page?.kind} />,
          count,
          page && onGo && (
            <button aria-label={`Go to ${page.name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Go to this page" onClick={() => onGo(page)} type="button">
              <ArrowUpRight />
            </button>
          ),
        );
      })}

      {tags.length > 0 && (
        <>
          <h3>Tags</h3>
          <div className={lib.tags}>
            {(isAll ? tags : tags.slice(0, SOME)).map(([tag, count]) => (
              <button aria-pressed={view === `tag:${tag}`} data-tip={plural(count, 'bookmark')} key={tag} onClick={() => onView(view === `tag:${tag}` ? 'all' : `tag:${tag}`)} type="button">
                #{tag}
              </button>
            ))}
            {tags.length > SOME && (
              <button onClick={() => setIsAll(!isAll)} type="button">
                {isAll ? 'Show fewer' : `${tags.length - SOME} more`}
              </button>
            )}
          </div>
        </>
      )}
      <p className={lib.note}>
        Paste or drop a link, a picture or a file anywhere in this window to save it. Pictures and files go to your Google Drive, in {BOOKMARK_DRIVE_FOLDER}.
      </p>
    </nav>
  );
}
