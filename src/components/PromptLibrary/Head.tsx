'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn with the window */
import {MessageSquareText, Plus, Search, X} from 'lucide-react';
import React, {forwardRef} from 'react';

import lib from '../Notes/shell/library.module.css';
import ui from '../Notes/shell/ui.module.css';
import {CloseButton, type FrameControls, MaxButton} from '../Notes/shell/Window';
import styles from './Prompts.module.css';

interface Props {
  frame: FrameControls;
  /** The category that is searched, if it isn't all of them */
  inside?: string;
  isNarrow: boolean;
  isTouch: boolean;
  onAdd: () => void;
  onQuery: (query: string) => void;
  query: string;
}

/** The heading: search, a new prompt, and the window's own buttons. The ref is the search field. */
const Head = forwardRef<HTMLInputElement, Props>(function Head({frame, inside, isNarrow, isTouch, onAdd, onQuery, query}, search) {
  return (
    <header className={lib.head}>
      <h2>
        <MessageSquareText /> Prompt library
      </h2>
      <label className={`${ui.search} ${styles.search}`}>
        <Search />
        <input aria-label="Search prompts" onChange={e => onQuery(e.target.value)} placeholder={`Search${inside ? ` ${inside}` : ''}, then Enter to copy`} ref={search} type="search" value={query} />
        {query ? (
          <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => onQuery('')} type="button">
            <X />
          </button>
        ) : (
          !isNarrow && <kbd className={ui.kbd}>/</kbd>
        )}
      </label>
      <div className={lib.ends}>
        <button aria-label="New prompt" className={`${ui.btn} ${ui.outline} ${styles.new}`} data-tip={isTouch ? undefined : 'Write a new prompt'} data-tip-keys="N" onClick={onAdd} type="button">
          <Plus /> New{!isNarrow && ' prompt'}
        </button>
        {!isNarrow && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
        <CloseButton onClose={frame.close} />
      </div>
    </header>
  );
});

export default Head;
