'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './Calendar.module.css';
import {type Draft, trouble, withStart} from './days';

interface Props {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onLeave: () => void;
  /** Throws with what went wrong; the form stays open then */
  onSave: () => Promise<void>;
}

/** The form for a new event. The end moves along with the start. */
export default function EventForm({draft, onChange, onLeave, onSave}: Props) {
  const {day, endDay, from, isAllDay, notes, place, title, to} = draft;
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  const isTouch = useMedia('(pointer: coarse)');
  const change = (part: Partial<Draft>) => {
    setError('');
    onChange({...draft, ...part});
  };
  const move = (toDay: string, toTime: string) => {
    setError('');
    onChange(withStart(draft, toDay, toTime));
  };
  useEffect(() => {
    if (!isTouch) name.current?.focus({preventScroll: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  const submit = async () => {
    if (isSaving) return;
    const missing = trouble(draft);
    if (missing) {
      if (!title.trim()) name.current?.focus();
      return setError(missing);
    }
    setIsSaving(true);
    setError('');
    try {
      await onSave();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.');
      setIsSaving(false);
    }
  };

  return (
    <form
      aria-label="New event"
      className={lib.pane}
      noValidate
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        void submit();
      }}
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}>
      <header>
        <h3>New event</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" onClick={onLeave} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        <label>
          <span>Title</span>
          <input className={ui.field} onChange={e => change({title: e.target.value})} placeholder="What is it?" ref={name} type="text" value={title} />
        </label>
        <label className={styles.check}>
          <input checked={isAllDay} onChange={e => change({isAllDay: e.target.checked})} type="checkbox" />
          <b>All day</b>
        </label>
        <div className={lib.two} data-one={isAllDay}>
          <label>
            <span>Day</span>
            <input className={ui.field} onChange={e => move(e.target.value, from)} type="date" value={day} />
          </label>
          {!isAllDay && (
            <label>
              <span>From</span>
              <input className={ui.field} onChange={e => move(day, e.target.value)} type="time" value={from} />
            </label>
          )}
          <label>
            <span>Ends on</span>
            <input className={ui.field} min={day} onChange={e => change({endDay: e.target.value})} type="date" value={endDay} />
          </label>
          {!isAllDay && (
            <label>
              <span>To</span>
              <input className={ui.field} onChange={e => change({to: e.target.value})} type="time" value={to} />
            </label>
          )}
        </div>
        <label>
          <span>Place</span>
          <input className={ui.field} onChange={e => change({place: e.target.value})} placeholder="A room, an address or a link" type="text" value={place} />
        </label>
        <label>
          <span>Notes</span>
          <textarea className={ui.field} onChange={e => change({notes: e.target.value})} rows={5} value={notes} />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <span />
        <button className={ui.btn} disabled={isSaving} onClick={onLeave} type="button">
          Cancel
        </button>
        <button aria-label="Save" className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={isSaving} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </footer>
    </form>
  );
}
