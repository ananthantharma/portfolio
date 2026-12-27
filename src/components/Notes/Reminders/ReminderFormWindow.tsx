'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import React, {useRef} from 'react';

import Window from '../shell/Window';
import styles from './Form.module.css';
import ReminderForm, {type FormHandle, type FormProps, headingOf} from './ReminderForm';

/** The form on its own, for a page that shows no list beside it. */
export default function ReminderFormWindow({onOpenNote, ...props}: Omit<FormProps, 'className'>) {
  const form = useRef<FormHandle>(null);
  return (
    <Window label={headingOf(props)} onClose={() => void form.current?.leave()} width="440px">
      <ReminderForm {...props} className={styles.alone} onOpenNote={onOpenNote && (async task => (await form.current?.leave()) && onOpenNote(task))} ref={form} />
    </Window>
  );
}
