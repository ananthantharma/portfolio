'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one prompt */
import {Check, Copy, MoreHorizontal, Pencil, Pin, Star, X} from 'lucide-react';
import React, {forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef} from 'react';

import {dotOf} from '@/lib/bookmarksClient';

import lib from '../Notes/shell/library.module.css';
import {timeAgo} from '../Notes/shell/time';
import ui from '../Notes/shell/ui.module.css';
import {blanksOf, categoryOf, filledIn, given, piecesOf, plural, type Prompt, type Values} from './prompts';
import styles from './Prompts.module.css';

export interface DetailsHandle {
  /** Puts the keyboard in the first blank that is still empty */
  toBlank: () => void;
}
interface Props {
  isCopied: boolean;
  isTouch: boolean;
  onCategory: () => void;
  onClear: () => void;
  /** Left out where the prompt always lies beside the list */
  onClose?: () => void;
  onCopy: (closes: boolean) => void;
  onEdit: () => void;
  onFill: (blank: string, text: string) => void;
  onMenu: (e: React.MouseEvent) => void;
  onToggle: (what: 'favorite' | 'pinned') => void;
  prompt: Prompt;
  values?: Values;
}

/** A field that grows with what is typed or pasted. */
function Blank({isTouch, name, onChange, onCopy, value}: {isTouch: boolean; name: string; onChange: (text: string) => void; onCopy: (closes: boolean) => void; value: string}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <label>
      <span>{name}</span>
      <textarea
        className={ui.field}
        data-blank={name}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
          e.preventDefault();
          onCopy(e.shiftKey);
        }}
        placeholder={isTouch ? '' : 'Ctrl+Enter copies'}
        ref={field}
        rows={1}
        value={value}
      />
    </label>
  );
}

/** One prompt: its blanks to fill in, and the text as it will be copied. */
const Details = forwardRef<DetailsHandle, Props>(function Details({isCopied, isTouch, onCategory, onClear, onClose, onCopy, onEdit, onFill, onMenu, onToggle, prompt, values}, ref) {
  const box = useRef<HTMLDivElement>(null);
  const blanks = blanksOf(prompt.content);
  const pieces = piecesOf(prompt.content, values);
  const toBlank = (name?: string) => {
    const fields = Array.from(box.current?.querySelectorAll<HTMLTextAreaElement>('[data-blank]') || []);
    (fields.find(field => (name ? field.dataset.blank === name : !field.value.trim())) || fields[0])?.focus();
  };
  useImperativeHandle(ref, () => ({toBlank: () => toBlank()}));
  useEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [prompt._id]);

  const length = filledIn(prompt.content, values).length;
  const toggle = (what: 'favorite' | 'pinned', label: string, keys: string, icon: React.ReactNode) => (
    <button aria-label={label} aria-pressed={!!prompt[what]} className={ui.iconBtn} data-tip={label} data-tip-keys={keys} data-what={what} onClick={() => onToggle(what)} type="button">
      {icon}
    </button>
  );
  return (
    <aside aria-label="Prompt" className={`${lib.pane} ${styles.pane}`}>
      <header>
        <button className={`${ui.btn} ${styles.category}`} data-tip="Show this category" onClick={onCategory} type="button">
          <i className={lib.dot} style={{background: dotOf(categoryOf(prompt))}} />
          <span>{categoryOf(prompt)}</span>
        </button>
        <span className={lib.gap} />
        {toggle('pinned', prompt.pinned ? 'Unpin' : 'Pin to the top', 'P', <Pin />)}
        {toggle('favorite', prompt.favorite ? 'Remove from favourites' : 'Add to favourites', 'F', <Star />)}
        <button aria-label="Edit" className={ui.iconBtn} data-tip="Edit" data-tip-keys="E" onClick={onEdit} type="button">
          <Pencil />
        </button>
        <button aria-label="More" className={ui.iconBtn} data-tip="More" onClick={onMenu} type="button">
          <MoreHorizontal />
        </button>
        {onClose && (
          <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
            <X />
          </button>
        )}
      </header>
      <div className={styles.read} ref={box}>
        <h3>{prompt.title || 'Untitled'}</h3>
        {prompt.description && <p className={styles.description}>{prompt.description}</p>}
        <p className={styles.used}>{prompt.useCount ? `Copied ${plural(prompt.useCount, 'time')}, last used ${timeAgo(prompt.lastUsedAt)}` : 'Not copied yet'}</p>
        {blanks.length > 0 && (
          <section className={styles.blanks}>
            <h4>
              Fill in before copying
              {blanks.some(name => given(values, name)) && (
                <button className={ui.btn} onClick={onClear} type="button">
                  Clear
                </button>
              )}
            </h4>
            <div>
              {blanks.map(name => (
                <Blank isTouch={isTouch} key={`${prompt._id} ${name}`} name={name} onChange={text => onFill(name, text)} onCopy={onCopy} value={given(values, name)} />
              ))}
            </div>
          </section>
        )}
        <div className={styles.text}>
          {pieces.map(({blank, isEmpty, text}, i) =>
            blank ? (
              <mark data-empty={!!isEmpty} key={i} onClick={() => toBlank(blank)}>
                {text}
              </mark>
            ) : (
              text
            ),
          )}
          {!prompt.content && <span className={styles.nothing}>There is no text yet. Edit this prompt to write it.</span>}
        </div>
      </div>
      <footer>
        <small>{plural(length, 'character')}</small>
        <span />
        <button className={ui.btn} data-tip={isTouch ? undefined : 'Copy, and close this window'} data-tip-keys="Shift Enter" onClick={() => onCopy(true)} type="button">
          Copy and close
        </button>
        <button className={`${ui.btn} ${ui.primary} ${styles.copy}`} data-tip={isTouch ? undefined : 'Copy'} data-tip-keys="Enter" onClick={() => onCopy(false)} type="button">
          {isCopied ? <Check /> : <Copy />} {isCopied ? 'Copied' : 'Copy prompt'}
        </button>
      </footer>
    </aside>
  );
});

export default Details;
