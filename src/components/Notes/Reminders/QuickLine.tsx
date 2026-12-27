'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one line */
import {CalendarDays, Flag, Plus} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import {type Anchor, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {AskDay, dayEntries, priorityEntries} from './menus';
import {dueText, type Line, type Priority, readLine, today} from './model';
import parts from './parts.module.css';
import styles from './Reminders.module.css';
import {wordsOf} from './useActions';

/** What is typed there, and what was chosen with its buttons instead of said in words. */
export interface Typed {
  day?: string;
  priority?: Priority;
  text: string;
}
export const NOTHING_TYPED: Typed = {text: ''};
/** What it stands for. One that names no day is due today. */
export const read = (typed: Typed): Line => {
  const line = readLine(typed.text);
  return {day: typed.day ?? (line.day || today()), priority: typed.priority ?? line.priority, title: line.title};
};
/** New words. What they say about the day or the priority counts again from then on. */
const retyped = (now: Typed, text: string): Typed => {
  if (!text.trim()) return {text};
  const [before, after] = [readLine(now.text), readLine(text)];
  return {day: after.day === before.day ? now.day : undefined, priority: after.priority === before.priority ? now.priority : undefined, text};
};

interface Props {
  input: React.RefObject<HTMLInputElement>;
  /** Throws when it couldn't be saved */
  onAdd: (line: Line) => Promise<unknown>;
  /** The rest of it in the form */
  onForm: () => void;
  onType: (typed: Typed) => void;
  typed: Typed;
}

/** Type and press Enter: "Call the printer tomorrow urgent". */
export default function QuickLine({input, onAdd, onForm, onType, typed}: Props) {
  const {menu, open} = useMenu();
  const [asked, setAsked] = useState<Anchor | null>(null);
  const [adding, setAdding] = useState(0);
  const [failed, setFailed] = useState<{again: Typed | null; words: string} | null>(null);
  const latest = useRef(typed);
  latest.current = typed;
  const isThere = useRef(true);
  useEffect(() => {
    isThere.current = true;
    return () => {
      isThere.current = false;
    };
  }, []);

  const add = async (what: Typed) => {
    const line = read(what);
    if (!line.title) return input.current?.focus();
    // Room for the next one at once
    if (what === latest.current) onType(NOTHING_TYPED);
    setFailed(null);
    setAdding(n => n + 1);
    try {
      await onAdd(line);
    } catch (cause) {
      const words = `“${line.title}” wasn’t added. ${wordsOf(cause)}`;
      // Back in the line, unless the next one is being typed there by now
      const isFree = !latest.current.text.trim();
      if (isFree) onType(what);
      if (isThere.current) setFailed({again: isFree ? null : what, words});
      else notify(words, {tone: 'error'});
    }
    setAdding(n => n - 1);
  };
  const choose = (with_: Partial<Typed>) => {
    onType({...typed, ...with_});
    input.current?.focus();
  };
  const {day, priority} = read(typed);

  return (
    <>
      <div className={styles.quick}>
        <label>
          <Plus />
          <input
            aria-label="Add a reminder"
            autoComplete="off"
            enterKeyHint="done"
            onChange={e => onType(retyped(typed, e.target.value))}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (e.shiftKey) onForm();
              else void add(typed);
            }}
            placeholder="Add a reminder, like “Call the printer tomorrow urgent”"
            ref={input}
            type="text"
            value={typed.text}
          />
        </label>
        {typed.text.trim() ? (
          <span>
            <button
              aria-label={`Due date: ${dueText(day).text}`}
              data-tip={dueText(day).long}
              onClick={e => {
                const anchor = e.currentTarget;
                const pick = (next: string) => choose({day: next});
                open(e, dayEntries(day, pick, () => setAsked(anchor)), 'Due date');
              }}
              type="button">
              <CalendarDays /> {dueText(day).text}
            </button>
            <button aria-label={`Priority: ${priority}`} data-tip="Priority" onClick={e => open(e, priorityEntries(priority, next => choose({priority: next})), 'Priority')} type="button">
              {priority === 'None' ? <Flag /> : <i className={parts.dot} data-priority={priority} />} {priority === 'None' ? 'Priority' : priority}
            </button>
            <button className={`${ui.btn} ${ui.outline}`} data-tip="Shift Enter opens the form" onClick={() => void add(typed)} type="button">
              Add
            </button>
          </span>
        ) : adding ? (
          <small>Adding…</small>
        ) : (
          <kbd className={ui.kbd}>N</kbd>
        )}
      </div>
      {failed && (
        <p className={styles.wrong} role="alert">
          {failed.words}
          {failed.again && (
            <button className={ui.btn} onClick={() => void (failed.again && add(failed.again))} type="button">
              Try again
            </button>
          )}
        </p>
      )}
      {menu}
      {asked && <AskDay anchor={asked} day={day || today()} onClose={() => setAsked(null)} onDone={next => choose({day: next})} />}
    </>
  );
}
