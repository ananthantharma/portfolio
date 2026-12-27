'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a text in place, drawn again only while it is written */
import {Pencil, Plus} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {modKey} from '../shell/keys';
import ui from '../shell/ui.module.css';
import styles from './page.module.css';

interface Props {
  /** Offered while there is no text; left out, nothing is shown then */
  addLabel?: string;
  /** Longer texts are cut off here until asked for */
  clampLines?: number;
  editLabel?: string;
  /** Opened from somewhere else, like a button in the same line */
  isWriting?: boolean;
  label: string;
  maxLength: number;
  onSave: (next: string) => Promise<unknown>;
  onWriting?: (is: boolean) => void;
  placeholder: string;
  value: string;
}

/** A text on the page, written right there. Going somewhere else saves what was written. */
export default function InlineNote({addLabel, clampLines = 3, editLabel = 'Edit note', isWriting: isOpened, label, maxLength, onSave, onWriting, placeholder, value}: Props) {
  const [isOwn, setIsOwn] = useState(false);
  const isWriting = isOpened ?? isOwn;
  const setIsWriting = onWriting || setIsOwn;
  const [draft, setDraft] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [isLong, setIsLong] = useState(false);
  const [isWhole, setIsWhole] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);

  const changed = isWriting && draft.trim() !== value.trim();
  const latest = useRef({changed, draft, onSave});
  latest.current = {changed, draft, onSave};
  useEffect(
    () => () => {
      const {changed: isChanged, draft: written, onSave: save} = latest.current;
      if (isChanged) save(written.trim()).catch(() => undefined);
    },
    [],
  );
  useEffect(() => {
    if (!isWriting) setDraft(value);
  }, [isWriting, value]);
  // Only offers more when something is really cut off
  useEffect(() => {
    const el = text.current;
    if (el && !isWhole) setIsLong(el.scrollHeight > el.clientHeight + 1);
  }, [isWhole, isWriting, value]);

  const leave = () => {
    latest.current.changed = false;
    setDraft(value);
    setError('');
    setIsWriting(false);
  };
  const save = async () => {
    if (!changed) return leave();
    setIsSaving(true);
    setError('');
    try {
      await onSave(draft.trim());
      latest.current.changed = false;
      setIsWriting(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isWriting)
    return (
      <div className={styles.writing}>
        <textarea
          aria-label={label}
          autoFocus
          className={ui.field}
          disabled={isSaving}
          maxLength={maxLength}
          onChange={e => setDraft(e.target.value)}
          onFocus={e => e.currentTarget.setSelectionRange(draft.length, draft.length)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void save();
            }
            if (e.key === 'Escape') leave();
          }}
          placeholder={placeholder}
          rows={Math.min(10, Math.max(3, draft.split('\n').length + 1, Math.ceil(draft.length / 80) + 1))}
          value={draft}
        />
        <div>
          <span>{modKey('Enter')} saves</span>
          <button className={ui.btn} onClick={leave} type="button">
            Cancel
          </button>
          <button className={`${ui.btn} ${ui.primary}`} disabled={isSaving} onClick={() => void save()} type="button">
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
        {error && (
          <p className={styles.wrong} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  if (!value.trim())
    return addLabel ? (
      <button className={styles.link} onClick={() => setIsWriting(true)} type="button">
        <Plus /> {addLabel}
      </button>
    ) : null;
  return (
    <div className={styles.note}>
      <div>
        <p data-clamped={!isWhole} ref={text} style={isWhole ? undefined : {WebkitLineClamp: clampLines}}>
          {value}
        </p>
        {(isLong || isWhole) && (
          <button aria-expanded={isWhole} className={styles.link} onClick={() => setIsWhole(v => !v)} type="button">
            {isWhole ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
      <button aria-label={editLabel} className={`${ui.iconBtn} ${ui.small}`} data-tip={editLabel} onClick={() => setIsWriting(true)} type="button">
        <Pencil />
      </button>
    </div>
  );
}
