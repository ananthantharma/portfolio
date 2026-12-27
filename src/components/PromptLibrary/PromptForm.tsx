'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {Braces, X} from 'lucide-react';
import React, {forwardRef, useEffect, useId, useImperativeHandle, useRef, useState} from 'react';

import {askFirst} from '../Notes/shell/feedback';
import lib from '../Notes/shell/library.module.css';
import ui from '../Notes/shell/ui.module.css';
import {useMedia} from '../Notes/useMedia';
import {blanksOf, type Draft, GENERAL, LONGEST, plural, type Unsaved} from './prompts';
import styles from './Prompts.module.css';

export interface FormHandle {
  /** Asks first when something would be lost */
  leave: () => Promise<boolean>;
}
interface Props {
  /** Offered while typing the category */
  categories: string[];
  form: Unsaved;
  onClose: () => void;
  /** Throws with what went wrong; the form stays open then */
  onSave: (draft: Draft) => Promise<unknown>;
  /** What is in the form now, or null when that is nothing new: it is kept until it is saved */
  onTyped: (draft: Draft | null) => void;
}

/** The form for a new prompt, or to change one. */
const PromptForm = forwardRef<FormHandle, Props>(function PromptForm({categories, form: {id, start, typed}, onClose, onSave, onTyped}, ref) {
  const [draft, setDraft] = useState(typed || start);
  const [isSaving, setIsSaving] = useState(false);
  const [isTold, setIsTold] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const isTouch = useMedia('(pointer: coarse)');
  const name = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const heading = id ? 'Edit prompt' : 'New prompt';
  const isChanged = JSON.stringify(draft) !== JSON.stringify(start);
  const missing = {content: !draft.content.trim(), title: !draft.title.trim()};
  const blanks = blanksOf(draft.content);
  const change = (with_: Partial<Draft>) => {
    const next = {...draft, ...with_};
    setDraft(next);
    onTyped(JSON.stringify(next) === JSON.stringify(start) ? null : next);
  };

  useEffect(() => {
    if (!isTouch) name.current?.focus({preventScroll: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  const leave = async () => {
    if (isSaving) return false;
    const isSure =
      !isChanged ||
      (await askFirst({
        body: id ? 'What you changed here isn’t saved.' : 'It isn’t saved yet.',
        confirmLabel: id ? 'Discard the changes' : 'Discard it',
        danger: true,
        title: id ? 'Leave without saving?' : 'Leave the new prompt?',
      }));
    if (isSure) onClose();
    return isSure;
  };
  useImperativeHandle(ref, () => ({leave}));

  const submit = async () => {
    if (isSaving) return;
    if (missing.title || missing.content) {
      setIsTold(true);
      return (missing.title ? name : text).current?.focus();
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.');
      setIsSaving(false);
    }
  };
  /** Turns the chosen words into a blank, or puts a new one where the cursor is, ready to be named. */
  const addBlank = () => {
    const el = text.current;
    if (!el) return;
    const chosen = el.value.slice(el.selectionStart, el.selectionEnd).trim();
    const word = chosen && chosen.length <= 40 && !/[{}\n]/.test(chosen) ? chosen : 'name';
    const at = el.selectionStart;
    el.setRangeText(`{{${word}}}`, at, word === chosen ? el.selectionEnd : at, 'end');
    el.focus();
    el.setSelectionRange(at + 2, at + 2 + word.length);
    change({content: el.value});
  };
  const needed = (isMissing: boolean) => isTold && isMissing && <small className={styles.needed}>Needed</small>;

  return (
    <form
      aria-label={heading}
      className={`${lib.pane} ${styles.pane}`}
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
        <h3>{heading}</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={() => void leave()} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        {typed && <p className={styles.hint}>You hadn’t saved this yet. Here is what you typed.</p>}
        <label>
          <span>Name {needed(missing.title)}</span>
          <input
            aria-invalid={isTold && missing.title}
            autoComplete="off"
            className={ui.field}
            maxLength={LONGEST.title}
            onChange={e => change({title: e.target.value})}
            placeholder="Like “Shorten an email thread”"
            ref={name}
            type="text"
            value={draft.title}
          />
        </label>
        <div className={lib.two}>
          <label>
            <span>Category</span>
            <input
              autoComplete="off"
              className={ui.field}
              list={`${fieldId}list`}
              maxLength={LONGEST.category}
              onChange={e => change({category: e.target.value})}
              placeholder={GENERAL}
              type="text"
              value={draft.category}
            />
            <datalist id={`${fieldId}list`}>
              {categories.map(each => (
                <option key={each} value={each} />
              ))}
            </datalist>
          </label>
          <label>
            <span>Description</span>
            <input
              autoComplete="off"
              className={ui.field}
              maxLength={LONGEST.description}
              onChange={e => change({description: e.target.value})}
              placeholder="When you use it"
              type="text"
              value={draft.description}
            />
          </label>
        </div>
        <div className={`${lib.labelled} ${styles.long}`}>
          <span>
            <label htmlFor={`${fieldId}text`}>Prompt {needed(missing.content)}</label>
            <button className={ui.btn} data-tip="A part you fill in each time, before copying" onClick={addBlank} type="button">
              <Braces /> Add a blank
            </button>
          </span>
          <textarea
            aria-invalid={isTold && missing.content}
            className={ui.field}
            id={`${fieldId}text`}
            onChange={e => change({content: e.target.value})}
            placeholder={'Rewrite this email so it is shorter and friendlier:\n\n{{email}}'}
            ref={text}
            value={draft.content}
          />
        </div>
        <div className={styles.found}>
          {blanks.length > 0 ? (
            <>
              <span>To fill in:</span>
              {blanks.map(blank => (
                <mark key={blank}>{blank}</mark>
              ))}
            </>
          ) : (
            <span>Write {'{{name}}'} for a part you fill in each time.</span>
          )}
          <small>{plural(draft.content.length, 'character')}</small>
        </div>
        {error && (
          <p className={styles.wrong} role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <span />
        <button className={ui.btn} onClick={() => void leave()} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip={isTouch ? undefined : 'Save'} data-tip-keys="Ctrl Enter" disabled={isSaving} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </footer>
    </form>
  );
});

export default PromptForm;
