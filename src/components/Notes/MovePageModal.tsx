'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one short list, drawn only while open */
import {MagnifyingGlassIcon} from '@heroicons/react/24/outline';
import axios from 'axios';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import type {INoteCategory} from '@/models/NoteCategory';
import type {INoteSection} from '@/models/NoteSection';

import styles from './MovePageModal.module.css';
import {Glyph, Tile} from './shell/ItemIcon';
import ui from './shell/ui.module.css';
import {idOf} from './useNotes';

/** Where a page goes: a section, or straight into a notebook (sectionId null). */
export interface MoveDestination {
  categoryId: string;
  sectionId: string | null;
}

/** Pick a notebook or section; the page moves with one click. */
export default function MovePageModal({
  categories,
  currentCategoryId,
  currentSectionId,
  onClose,
  onMove,
  pageTitle,
}: {
  categories: INoteCategory[];
  currentCategoryId: string | null;
  /** Null when the page sits directly in its notebook */
  currentSectionId: string | null;
  onClose: () => void;
  onMove: (to: MoveDestination) => void;
  pageTitle: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sections, setSections] = useState<INoteSection[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);
  useEffect(() => {
    let isCurrent = true;
    axios
      .get('/api/notes/sections?counts=0')
      .then(({data}) => isCurrent && setSections(data.data || []))
      .catch(() => isCurrent && setHasFailed(true));
    return () => {
      isCurrent = false;
    };
  }, []);

  const words = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const has = (text: string) => text.toLowerCase().includes(words);
    // The notebook the page is in comes first: most moves are to a neighbour
    const ordered = [...categories].sort((a, b) => Number(b._id === currentCategoryId) - Number(a._id === currentCategoryId));
    return ordered
      .map(notebook => {
        const inside = (sections || []).filter(section => idOf(section.categoryId) === String(notebook._id));
        const isMatch = has(notebook.name);
        return {inside: isMatch ? inside : inside.filter(section => has(section.name)), isMatch, notebook};
      })
      .filter(group => group.isMatch || group.inside.length);
  }, [categories, currentCategoryId, sections, words]);
  const isHere = (categoryId: string, sectionId: string | null) => (sectionId ? sectionId === currentSectionId : !currentSectionId && categoryId === currentCategoryId);
  const move = (to: MoveDestination) => {
    onClose();
    onMove(to);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const rows = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button[data-to]:not(:disabled)') || []);
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') rows[Math.min(at + 1, rows.length - 1)]?.focus();
    else if (e.key === 'ArrowUp') {
      if (at > 0) rows[at - 1].focus();
      else dialog.current?.querySelector('input')?.focus();
    } else if (e.key === 'Enter' && at === -1 && words) rows[0]?.click();
    else return;
    e.preventDefault();
  };

  return (
    <dialog
      aria-label={`Move “${pageTitle}”`}
      className={`${ui.dialog} ${styles.move}`}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={onKeyDown}
      ref={dialog}>
      <h2>Move “{pageTitle}” to</h2>
      <label className={ui.search}>
        <MagnifyingGlassIcon />
        <input aria-label="Find a notebook or section" autoComplete="off" autoFocus onChange={e => setQuery(e.target.value)} placeholder="Find a notebook or section" type="text" value={query} />
      </label>
      <div className={styles.list}>
        {groups.map(({inside, notebook}) => {
          const id = String(notebook._id);
          return (
            <React.Fragment key={id}>
              <button data-to disabled={isHere(id, null)} onClick={() => move({categoryId: id, sectionId: null})} type="button">
                <Tile item={notebook} size={20} />
                <strong>{notebook.name}</strong>
                <small>{isHere(id, null) ? 'It’s here now' : 'No section'}</small>
              </button>
              {inside.map(section => {
                const sectionId = String(section._id);
                return (
                  <button className={styles.inner} data-to disabled={isHere(id, sectionId)} key={sectionId} onClick={() => move({categoryId: id, sectionId})} type="button">
                    <Glyph fallback="Folder" item={section} />
                    <span>{section.name}</span>
                    {isHere(id, sectionId) && <small>It’s here now</small>}
                  </button>
                );
              })}
            </React.Fragment>
          );
        })}
        {!sections && !hasFailed && <p>Loading sections…</p>}
        {hasFailed && <p>Sections couldn’t be loaded. You can still move the page straight into a notebook.</p>}
        {sections && !groups.length && <p>Nothing matches “{query.trim()}”.</p>}
      </div>
      <footer>
        <button className={`${ui.btn} ${ui.outline}`} onClick={onClose} type="button">
          Cancel
        </button>
      </footer>
    </dialog>
  );
}
