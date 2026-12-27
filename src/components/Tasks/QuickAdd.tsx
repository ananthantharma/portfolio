'use client';
/* eslint-disable react-memo/require-usememo -- one line of text with a few buttons */
import {Plus} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {readPaste} from '@/lib/pasted';

import ui from '../Notes/shell/ui.module.css';
import type {CaptureSeed} from './CaptureModal';
import styles from './QuickAdd.module.css';

interface Props {
  autoFocus?: boolean;
  /** Small buttons, there while nothing is typed */
  children?: (typed: () => string) => React.ReactNode;
  field?: React.Ref<HTMLInputElement>;
  label: string;
  onAdd: (text: string) => Promise<boolean>;
  /** Left empty, or Esc */
  onLeave?: () => void;
  /** An email, long notes or a screenshot goes to the AI instead of becoming a title */
  onPasted: (seed: CaptureSeed) => void;
  placeholder: string;
}

/**
 * One line to add a task. It keeps its own text, so typing doesn't redraw the list, and it is free
 * for the next task as soon as Enter is pressed; if saving fails the words come back.
 */
const QuickAdd = React.memo(function QuickAdd({autoFocus, children, field, label, onAdd, onLeave, onPasted, placeholder}: Props) {
  const [text, setText] = useState('');
  const current = useRef('');
  current.current = text;
  const submit = async () => {
    const line = text.trim();
    if (!line) return;
    setText('');
    if (!(await onAdd(line))) setText(now => now || line);
  };
  return (
    <form
      className={styles.add}
      onBlur={e => {
        if (onLeave && !text.trim() && !e.currentTarget.contains(e.relatedTarget)) onLeave();
      }}
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}>
      <Plus />
      <input
        aria-label={label}
        autoComplete="off"
        autoFocus={autoFocus}
        maxLength={300}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Escape' || !onLeave) return;
          e.stopPropagation();
          onLeave();
        }}
        onPaste={e => {
          const {files, text: pasted} = readPaste(e.clipboardData);
          const image = files.find(f => f.type.startsWith('image/'));
          if (!image && !/\n/.test(pasted.trim()) && pasted.trim().length <= 120) return;
          e.preventDefault();
          onPasted(image ? {file: image} : {text: pasted});
        }}
        placeholder={placeholder}
        ref={field}
        title="You can end with a date (tomorrow, fri, next week) and add !high, !med, !low or #tag"
        value={text}
      />
      {text.trim() ? (
        <button aria-label="Add task" className={`${ui.btn} ${ui.primary}`} type="submit">
          Add
        </button>
      ) : (
        children?.(() => current.current)
      )}
    </form>
  );
});

export default QuickAdd;
