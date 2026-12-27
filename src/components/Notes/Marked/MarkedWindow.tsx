'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one short list, drawn only while it is open */
import {AlertTriangle, Flag, Search, X} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {INotePage} from '@/models/NotePage';

import {Marked} from '../Contacts/parts';
import {Glyph} from '../shell/ItemIcon';
import lib from '../shell/library.module.css';
import {timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import Window from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './Marked.module.css';

type Mark = 'flag' | 'important';
interface Line {
  key: string;
  note: INotePage;
  tab?: {_id?: string; title: string};
  where: string;
}
interface Props {
  fetchItems: () => Promise<INotePage[]>;
  icon: Mark;
  isOpen: boolean;
  onClose: () => void;
  onSelect: (note: INotePage, tabId?: string) => void;
  title: string;
}

const MANY = 8;
const nameIn = (parent: unknown) => (parent as {name?: string} | null | undefined)?.name || '';
/** One line for each marked tab, the last changed note first. */
function linesOf(notes: INotePage[], mark: Mark): Line[] {
  const field = mark === 'flag' ? 'isFlagged' : 'isImportant';
  return [...notes]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .flatMap(note => {
      const where = nameIn(note.sectionId) || nameIn(note.categoryId);
      const tabs = (note.tabs || []).filter(tab => tab[field]);
      const line = (tab?: Line['tab']) => ({key: `${note._id}${tab?._id || ''}`, note, tab, where});
      return tabs.length ? tabs.map(tab => line({_id: tab._id && String(tab._id), title: note.tabs.length > 1 ? tab.title : ''})) : [line()];
    });
}

/** The notes with a flagged (or an important) tab. */
export default function MarkedWindow({fetchItems, icon, isOpen, onClose, onSelect, title}: Props) {
  // Kept while it is closed: the list is there at once, and brought up to date behind it
  const [notes, setNotes] = useState<INotePage[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      setNotes(await fetchItems());
    } catch {
      setHasFailed(true);
    }
  }, [fetchItems]);
  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);
  const lines = useMemo(() => notes && linesOf(notes, icon), [icon, notes]);
  if (!isOpen) return null;
  return (
    <Window Icon={icon === 'flag' ? Flag : AlertTriangle} label={title} onClose={onClose} title={title} width="600px">
      <List hasFailed={hasFailed} icon={icon} lines={lines} onRetry={() => void load()} onSelect={onSelect} />
    </Window>
  );
}

function List({hasFailed, icon, lines, onRetry, onSelect}: {hasFailed: boolean; icon: Mark; lines: Line[] | null; onRetry: () => void; onSelect: Props['onSelect']}) {
  const [query, setQuery] = useState('');
  const isTouch = useMedia('(pointer: coarse)');
  const box = useRef<HTMLDivElement>(null);
  const asked = query.trim().toLowerCase();
  const shown = (lines || []).filter(({note, tab, where}) => !asked || `${note.title} ${tab?.title || ''} ${where}`.toLowerCase().includes(asked));
  const onKeyDown = (e: React.KeyboardEvent) => {
    const rows = Array.from(box.current?.querySelectorAll<HTMLButtonElement>('li button') || []);
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' && query) setQuery('');
    else if (e.key === 'ArrowDown') rows[Math.min(at + 1, rows.length - 1)]?.focus();
    else if (e.key === 'ArrowUp') rows[Math.max(at - 1, 0)]?.focus();
    else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) rows[0]?.click();
    else return;
    e.preventDefault();
  };
  return (
    <div className={styles.body} onKeyDown={onKeyDown} ref={box}>
      {lines && lines.length > MANY && (
        <label className={`${ui.search} ${styles.search}`}>
          <Search />
          <input aria-label="Find a note" autoFocus={!isTouch} onChange={e => setQuery(e.target.value)} placeholder="Find a note" type="search" value={query} />
          {query && (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          )}
        </label>
      )}
      {hasFailed && (
        <div className={styles.failed} role="alert">
          <p>{lines ? 'This list may not be up to date.' : 'The list couldn’t be loaded.'}</p>
          <button className={`${ui.btn} ${ui.outline}`} onClick={onRetry} type="button">
            Try again
          </button>
        </div>
      )}
      {!lines && !hasFailed && (
        <div aria-label="Loading" className={styles.loading} role="status">
          {[0, 1, 2, 3].map(i => (
            <i key={i} />
          ))}
        </div>
      )}
      {shown.length > 0 && (
        <ul>
          {shown.map(({key, note, tab, where}) => (
            <li key={key}>
              <button onClick={() => onSelect(note, tab?._id)} type="button">
                <Glyph fallback="FileText" item={note} />
                <span>
                  <b>
                    <Marked query={query} text={note.title || 'Untitled'} />
                  </b>
                  {tab?.title && (
                    <em>
                      <Marked query={query} text={tab.title} />
                    </em>
                  )}
                </span>
                <small>
                  {where && <span>{where}</span>}
                  <time dateTime={String(note.updatedAt)}>{timeAgo(note.updatedAt)}</time>
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {lines && !shown.length && (
        <div className={lib.empty}>
          <b>{asked ? `Nothing here matches “${query.trim()}”` : icon === 'flag' ? 'Nothing is flagged' : 'Nothing is marked important'}</b>
          <p>{asked ? 'It looks at titles, tabs and sections.' : `Open a note and choose ${icon === 'flag' ? 'the flag' : 'the warning sign'} beside its tabs. That tab then shows here.`}</p>
        </div>
      )}
    </div>
  );
}
