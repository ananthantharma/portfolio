'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one field, there for a few seconds */
import React, {useRef, useState} from 'react';

import {baseOf, type CaptureFile, extOf} from './captures';
import styles from './Captures.module.css';

/** The name to change, without a file's ending. Enter or a click elsewhere takes it, Esc leaves it as it was. */
export default function RenameField({file, name, onDone}: {file?: CaptureFile; name: string; onDone: (name: string | null) => void}) {
  const [value, setValue] = useState(file ? baseOf(name) : name);
  const isDone = useRef(false);
  const done = (to: string | null) => {
    if (isDone.current) return;
    isDone.current = true;
    onDone(to);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    // Neither may reach the window: they would open the file, or close it all
    e.preventDefault();
    e.stopPropagation();
    // The keyboard goes back to the name that stands here again
    const home = e.currentTarget.closest('li, section');
    requestAnimationFrame(() => home?.querySelector<HTMLElement>('[data-main], [data-title]')?.focus({preventScroll: true}));
    done(e.key === 'Enter' ? value : null);
  };
  return (
    <span className={styles.rename} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      <input
        aria-label="New name"
        autoComplete="off"
        autoFocus
        data-1p-ignore
        onBlur={() => done(value)}
        onChange={e => setValue(e.target.value)}
        onFocus={e => e.target.select()}
        onKeyDown={onKeyDown}
        spellCheck={false}
        value={value}
      />
      {file && <small>{extOf(name)}</small>}
    </span>
  );
}
