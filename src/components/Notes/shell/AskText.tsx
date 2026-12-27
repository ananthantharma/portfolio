'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one field, shown for a moment */
import React, {useState} from 'react';

import {type Anchor, Popover} from './Menu';
import ui from './ui.module.css';

interface Props {
  align?: 'start' | 'end';
  anchor: Anchor;
  /** What the button says */
  done?: string;
  label: string;
  onClose: () => void;
  onDone: (text: string) => void;
  placeholder?: string;
  /** Shown as choices under the field, narrowed down while typing */
  suggestions?: string[];
  value?: string;
}

/** Asks for a short text right where it is needed. Enter takes it. */
export default function AskText({align, anchor, done = 'Add', label, onClose, onDone, placeholder, suggestions = [], value = ''}: Props) {
  const [text, setText] = useState(value);
  const typed = text.trim().toLowerCase();
  const offers = suggestions.filter(s => s.toLowerCase() !== typed && (!typed || s.toLowerCase().includes(typed))).slice(0, 8);
  const take = (what: string) => {
    if (!what.trim()) return;
    onClose();
    onDone(what.trim());
  };
  return (
    <Popover align={align} anchor={anchor} label={label} onClose={onClose} width={272}>
      <form
        className={ui.ask}
        onSubmit={e => {
          e.preventDefault();
          e.stopPropagation();
          take(text);
        }}>
        <div>
          <input aria-label={label} autoFocus className={ui.field} onChange={e => setText(e.target.value)} placeholder={placeholder} value={text} />
          <button className={`${ui.btn} ${ui.primary}`} disabled={!typed} type="submit">
            {done}
          </button>
        </div>
        {offers.length > 0 && (
          <p>
            {offers.map(offer => (
              <button key={offer} onClick={() => take(offer)} type="button">
                {offer}
              </button>
            ))}
          </p>
        )}
      </form>
    </Popover>
  );
}
