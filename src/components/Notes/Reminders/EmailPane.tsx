'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small form */
import {Sparkles, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import {type Draft, draftFrom} from './draft';
import styles from './Form.module.css';
import {wordsOf} from './useActions';

interface Props {
  onClose: () => void;
  onFound: (draft: Draft) => void;
  onText: (text: string) => void;
  /** Kept by the window, so it is still there after closing this */
  text: string;
}

/** An email goes in, a filled-in form comes out. */
export default function EmailPane({onClose, onFound, onText, text}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const asked = useRef<AbortController | null>(null);
  useEffect(() => {
    field.current?.focus({preventScroll: true});
    return () => asked.current?.abort();
  }, []);

  const read = async () => {
    if (isReading) return;
    if (!text.trim()) return field.current?.focus();
    const ask = new AbortController();
    asked.current = ask;
    setIsReading(true);
    setError(null);
    try {
      const res = await fetch('/api/gemini/email-parser', {body: JSON.stringify({emailText: text}), headers: {'Content-Type': 'application/json'}, method: 'POST', signal: ask.signal});
      const answer = await res.json().catch(() => null);
      if (ask.signal.aborted) return;
      if (!res.ok || !answer?.success || !answer.data) throw new Error(res.status === 403 && answer?.error ? answer.error : 'The email couldn’t be read. Try again.');
      onFound(draftFrom(answer.data));
    } catch (cause) {
      if (ask.signal.aborted) return;
      setError(wordsOf(cause));
      setIsReading(false);
    }
  };
  return (
    <form
      aria-label="From an email"
      className={`${lib.pane} ${styles.form}`}
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        void read();
      }}
      onSubmit={e => {
        e.preventDefault();
        void read();
      }}>
      <header>
        <h3>From an email</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={`${lib.fields} ${styles.email}`}>
        <p className={styles.hint}>AI finds what is asked of you, by when and how urgent it is. You check it before it is saved.</p>
        <label>
          <span>Email</span>
          <textarea className={ui.field} onChange={e => onText(e.target.value)} placeholder="Paste the whole email here, with the ones it answers" readOnly={isReading} ref={field} value={text} />
        </label>
      </div>
      {error && (
        <div className={styles.wrong} role="alert">
          <p>{error}</p>
        </div>
      )}
      <footer>
        <span />
        <button className={ui.btn} onClick={onClose} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip="Read the email" data-tip-keys="Ctrl Enter" disabled={isReading || !text.trim()} type="submit">
          <Sparkles /> {isReading ? 'Reading…' : 'Read it'}
        </button>
      </footer>
    </form>
  );
}
