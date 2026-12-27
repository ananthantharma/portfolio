'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one short list at a time */
import {Search} from 'lucide-react';
import React, {useId, useMemo, useState} from 'react';

import {useMedia} from '../useMedia';
import {Anchor, Popover} from './Menu';
import styles from './Picker.module.css';
import ui from './ui.module.css';

export interface Choice {
  detail?: string;
  face?: React.ReactNode;
  group?: string;
  id: string;
  label: string;
  /** More to find it by than what is shown */
  words?: string;
}

interface Props {
  align?: 'end' | 'start';
  anchor: Anchor;
  /** Above the search */
  children?: React.ReactNode;
  /** Not loaded yet: null */
  choices: Choice[] | null;
  /** When there is nothing (left) to choose */
  empty: string;
  /** Under the list, always in view */
  footer?: React.ReactNode;
  label: string;
  onClose: () => void;
  onPick: (id: string) => void;
  placeholder: string;
  /** To choose several, one after the other */
  staysOpen?: boolean;
}

const MOST = 60;

/** One of many, found by typing a part of its name. The arrow keys move, Enter takes it. */
export default function Picker({align, anchor, children, choices, empty, footer, label, onClose, onPick, placeholder, staysOpen}: Props) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const listId = useId();
  const isTouch = useMedia('(pointer: coarse)');
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (choices || [])
      .filter(c => {
        const text = `${c.label} ${c.detail || ''} ${c.words || ''}`.toLowerCase();
        return words.every(word => text.includes(word));
      })
      .slice(0, MOST);
  }, [choices, query]);
  const on = Math.min(at, found.length - 1);
  const pick = (id: string) => {
    onPick(id);
    if (!staysOpen) return;
    setQuery('');
    setAt(0);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && found[on]) {
      e.preventDefault();
      pick(found[on].id);
    }
    const to = {ArrowDown: on + 1, ArrowUp: on - 1}[e.key];
    if (to === undefined || !found.length) return;
    e.preventDefault();
    const next = (to + found.length) % found.length;
    setAt(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({block: 'nearest'});
  };
  return (
    <Popover align={align} anchor={anchor} className={styles.panel} label={label} onClose={onClose} width={340}>
      {children}
      <label className={`${ui.search} ${styles.search}`}>
        <Search />
        <input
          aria-activedescendant={found.length ? `${listId}-${on}` : undefined}
          aria-controls={listId}
          aria-expanded
          aria-label={placeholder}
          // On a phone the keyboard would cover most of the list
          autoFocus={!isTouch}
          onChange={e => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          role="combobox"
          type="search"
          value={query}
        />
      </label>
      <div aria-label={label} className={styles.list} id={listId} role="listbox">
        {found.map((c, i) => (
          <React.Fragment key={c.id}>
            {c.group && c.group !== found[i - 1]?.group && (
              <div className={ui.menuHeading} role="presentation">
                {c.group}
              </div>
            )}
            <button aria-selected={i === on} className={styles.choice} id={`${listId}-${i}`} onClick={() => pick(c.id)} role="option" tabIndex={-1} type="button">
              {c.face}
              <span>
                <span>{c.label}</span>
                {c.detail && <small>{c.detail}</small>}
              </span>
            </button>
          </React.Fragment>
        ))}
        {!found.length && <p>{!choices ? 'Loading…' : query.trim() && choices.length ? 'Nothing matches that.' : empty}</p>}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </Popover>
  );
}
