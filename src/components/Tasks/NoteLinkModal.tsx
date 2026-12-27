'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list in a window of its own */
import {FilePlus2, FileText, Search} from 'lucide-react';
import React, {useEffect, useId, useRef, useState} from 'react';

import {readRecents} from '../Notes/recents';
import ui from '../Notes/shell/ui.module.css';
import Window from '../Notes/shell/Window';
import styles from './NoteLinkModal.module.css';
import {notesApi} from './notesApi';

interface Found {
  id: string;
  title: string;
  where?: string;
}

/** Finds a note by its name, or starts one, for a task. Before you type it shows the notes you opened last. */
export default function NoteLinkModal({initialMode = 'search', onClose, onLinked, taskTitle}: {initialMode?: 'create' | 'search'; onClose: () => void; onLinked: (page: {_id: string; title: string}) => void; taskTitle: string}) {
  const [query, setQuery] = useState(initialMode === 'create' ? taskTitle : '');
  const [found, setFound] = useState<{notes: Found[]; words: string} | null>(null);
  const [recents] = useState<Found[]>(() => readRecents().map(({categoryName, id, sectionName, title}) => ({id, title, where: sectionName || categoryName})));
  // The row for a new note comes last
  const [active, setActive] = useState(initialMode === 'create' ? Infinity : 0);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const words = query.trim();
  const isTyped = words.length > 1;
  const isWaiting = isTyped && found?.words !== words;

  useEffect(() => {
    if (!isTyped) return;
    let isGone = false;
    const timer = setTimeout(() => {
      notesApi
        .searchByTitle(words)
        .then(pages => {
          if (isGone) return;
          setError(null);
          setFound({notes: pages.map(p => ({id: p._id, title: p.title || 'Untitled', where: p.sectionId && typeof p.sectionId === 'object' ? p.sectionId.name : undefined})), words});
        })
        .catch(() => {
          if (isGone) return;
          setError('Search isn’t answering. Check your connection and try again.');
          setFound({notes: [], words});
        });
    }, 200);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [isTyped, words]);

  const notes = isTyped ? found?.notes || [] : recents.filter(note => note.title.toLowerCase().includes(words.toLowerCase()));
  const at = Math.min(active, notes.length);
  const newName = words || taskTitle.trim() || 'Untitled';

  const create = async () => {
    if (isCreating) return;
    setIsCreating(true);
    setError(null);
    try {
      const page = await notesApi.createPage(newName);
      onLinked({_id: page._id, title: page.title});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The note couldn’t be made. Try again.');
      setIsCreating(false);
    }
  };
  const choose = (i: number) => (notes[i] ? onLinked({_id: notes[i].id, title: notes[i].title}) : void create());
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + notes.length + 1) % (notes.length + 1);
      setActive(next);
      list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({block: 'nearest'});
    } else if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    // The results may still be on their way: don't start a note by accident
    else if (!isWaiting || active === Infinity) choose(at);
    e.preventDefault();
  };
  const row = (i: number) => ({'aria-selected': i === at, className: styles.row, 'data-index': i, id: `${listId}-${i}`, onClick: () => choose(i), onPointerMove: () => i !== at && setActive(i), role: 'option', tabIndex: -1, type: 'button' as const});

  return (
    <Window Icon={FileText} height="440px" isBusy={isCreating} label="Link a note" onClose={onClose} title="Link a note" width="460px">
      <div className={styles.search}>
        <Search />
        <input
          aria-activedescendant={`${listId}-${at}`}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded
          aria-label="Find a note, or name a new one"
          autoComplete="off"
          autoFocus
          className={ui.field}
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onFocus={e => e.target.select()}
          onKeyDown={onKeyDown}
          placeholder="Find a note, or name a new one"
          role="combobox"
          type="text"
          value={query}
        />
      </div>
      <div className={styles.list} id={listId} ref={list} role="listbox">
        {!isTyped && notes.length > 0 && <h3>Opened recently</h3>}
        {notes.map((note, i) => (
          <button key={note.id} {...row(i)}>
            <FileText />
            <span>{note.title}</span>
            {note.where && <small>{note.where}</small>}
          </button>
        ))}
        {!notes.length && <p>{isWaiting ? 'Searching…' : isTyped && !error ? `No note is called “${words}”.` : 'Type part of a note’s name.'}</p>}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.new}>
        <button {...row(notes.length)} disabled={isCreating}>
          <FilePlus2 />
          <span>{isCreating ? 'Making the note…' : `New note “${newName}”`}</span>
          <small>in Tasks</small>
        </button>
      </div>
    </Window>
  );
}
