'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import React, {useState} from 'react';

import {askFirst} from '../shell/feedback';
import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import Window, {useBeforeClose} from '../shell/Window';
import styles from './page.module.css';

interface Props {
  children: React.ReactNode;
  /** Whether there is something to lose */
  isChanged: boolean;
  /** There is nothing to send yet */
  isDisabled?: boolean;
  /** Changes something that is there already */
  isEdit?: boolean;
  onClose: () => void;
  /** Throws with what is wrong; the window stays open then */
  onSubmit: () => Promise<unknown>;
  submitLabel: string;
  subtitle?: React.ReactNode;
  title: string;
  /** What it is, as in "Leave the new decision?" */
  what: string;
  width?: string;
}

function Body({children, close, isBusy, isChanged, isDisabled, isEdit, onClose, onSubmit, setIsBusy, submitLabel, what}: Props & {close: () => void; isBusy: boolean; setIsBusy: (is: boolean) => void}) {
  const [error, setError] = useState('');
  useBeforeClose(async () => !isChanged || askFirst({body: isEdit ? 'What you changed here isn’t saved.' : 'It isn’t saved yet.', confirmLabel: isEdit ? 'Discard the changes' : 'Discard it', danger: true, title: `Leave the ${isEdit ? '' : 'new '}${what}?`}));
  const submit = async () => {
    if (isBusy) return;
    setError('');
    setIsBusy(true);
    try {
      await onSubmit();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.');
      setIsBusy(false);
    }
  };
  return (
    <form
      className={styles.form}
      noValidate
      onKeyDown={e => {
        if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        void submit();
      }}
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}>
      <div className={lib.fields}>{children}</div>
      <footer>
        <p role="alert">{error}</p>
        <button className={ui.btn} onClick={close} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} disabled={isBusy || isDisabled} type="submit">
          {isBusy ? 'Saving…' : submitLabel}
        </button>
      </footer>
    </form>
  );
}

/** A form in the page's own window. Something half filled in is never lost without a question. */
export default function FormWindow(props: Props) {
  const {onClose, subtitle, title, width = '500px'} = props;
  const [isBusy, setIsBusy] = useState(false);
  return (
    <Window isBusy={isBusy} label={title} onClose={onClose} subtitle={subtitle} title={title} width={width}>
      {({close}) => <Body {...props} close={() => void close()} isBusy={isBusy} setIsBusy={setIsBusy} />}
    </Window>
  );
}

/** A choice of a few, with its name above it. */
export const Labelled = ({children, label}: {children: React.ReactNode; label: string}) => (
  <div className={lib.labelled}>
    <span>{label}</span>
    {children}
  </div>
);

/** What the form holds, how to change it, and whether that has happened. */
export function useForm<T extends object>(start: T) {
  const [first] = useState(start);
  const [values, setValues] = useState(first);
  const set = <K extends keyof T>(key: K, value: T[K]) => setValues(prev => ({...prev, [key]: value}));
  const hasChanged = (key: keyof T) => first[key] !== values[key];
  const isChanged = (Object.keys(first) as (keyof T)[]).some(hasChanged);
  /** Of what is there already, only what was changed here is sent: the rest may have been changed somewhere else since */
  const changedIn = <F extends Partial<Record<keyof T, unknown>>>(fields: F) => Object.fromEntries(Object.entries(fields).filter(([key]) => hasChanged(key as keyof T))) as Partial<F>;
  return {changedIn, isChanged, set, values};
}
