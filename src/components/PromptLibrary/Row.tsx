'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the row itself is memoized */
import {Check, Copy, MoreHorizontal, Pin, Star} from 'lucide-react';
import React, {memo} from 'react';

import {dotOf} from '@/lib/bookmarksClient';

import lib from '../Notes/shell/library.module.css';
import ui from '../Notes/shell/ui.module.css';
import {aboutOf, categoryOf, type Prompt, wordsOf} from './prompts';
import styles from './Prompts.module.css';

export interface RowActions {
  copy: (prompt: Prompt) => void;
  menu: (e: React.MouseEvent, prompt: Prompt) => void;
  show: (id: string) => void;
}

/** What was searched for stands out in the text. */
function Marked({text, words}: {text: string; words: string[]}) {
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi'));
  return <>{parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

interface Props {
  /** It was copied a moment ago */
  isCopied: boolean;
  isOn: boolean;
  isTouch: boolean;
  /** On the right: the category, how often it was used, … */
  meta: string;
  on: RowActions;
  prompt: Prompt;
  query: string;
}

/** One line of the list. A click shows the prompt, two clicks or the button copy it. */
const Row = memo(function Row({isCopied, isOn, isTouch, meta, on, prompt: p, query}: Props) {
  const words = wordsOf(query);
  const isOnButton = (e: React.MouseEvent) => !!(e.target as Element).closest('button:not([data-main])');
  return (
    <li
      data-id={p._id}
      data-on={isOn}
      draggable={!isTouch}
      onClick={e => {
        if (!isOnButton(e)) on.show(p._id);
      }}
      onContextMenu={e => on.menu(e, p)}
      onDoubleClick={e => {
        if (!isOnButton(e)) on.copy(p);
      }}
      onDragStart={e => {
        e.dataTransfer.setData('text/prompt-id', p._id);
        e.dataTransfer.effectAllowed = 'move';
      }}>
      <i className={lib.dot} style={{background: dotOf(categoryOf(p))}} />
      <span className={styles.line}>
        <button aria-pressed={isOn} data-main data-name type="button">
          <Marked text={p.title || 'Untitled'} words={words} />
        </button>
        {p.pinned && <Pin aria-label="Pinned" role="img" />}
        {p.favorite && <Star aria-label="Favourite" data-star role="img" />}
        <span className={styles.about}>
          <Marked text={aboutOf(p, words)} words={words} />
        </span>
      </span>
      <span className={styles.meta}>{meta}</span>
      <span className={styles.acts}>
        <button aria-label={`Copy ${p.title}`} className={ui.iconBtn} data-tip={isTouch ? undefined : 'Copy'} data-tip-keys="Enter" onClick={() => on.copy(p)} type="button">
          {isCopied ? <Check /> : <Copy />}
        </button>
        {!isTouch && (
          <button aria-label={`More for ${p.title}`} className={ui.iconBtn} data-tip="More" onClick={e => on.menu(e, p)} type="button">
            <MoreHorizontal />
          </button>
        )}
      </span>
    </li>
  );
});

export default Row;
