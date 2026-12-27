'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import React, {useState} from 'react';

import type {INotePage} from '@/models/NotePage';

import Window from '../shell/Window';
import {newDraft} from './draft';
import type {NoteRef} from './model';
import {NOTHING_TYPED} from './QuickLine';
import ReminderFormWindow from './ReminderFormWindow';
import Reminders from './Reminders';
import {useReminders} from './useReminders';

interface Props {
  /** Only the form for a new one, for a page that shows the tasks itself */
  isDirectCreateOpen?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onCloseDirectCreate?: () => void;
  onNavigate: (note: INotePage, tab?: string) => void;
}

/** Every task with the note it came from, as a list or on a board. */
export default function RemindersWindow({isDirectCreateOpen = false, isOpen, onClose, onCloseDirectCreate, onNavigate}: Props) {
  const reminders = useReminders(isOpen);
  // What was typed is still there when the window is opened again
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const [email, setEmail] = useState('');
  const closeNew = () => onCloseDirectCreate?.();
  return (
    <>
      {isOpen && (
        <Window height="min(900px, 94dvh)" label="Note reminders" maxKey="NOTES_REMINDERS_MAX" onClose={onClose} width="1360px">
          {frame => <Reminders email={email} frame={frame} onEmail={setEmail} onNavigate={(note: NoteRef, tab) => onNavigate(note as unknown as INotePage, tab)} onTyped={setTyped} reminders={reminders} typed={typed} />}
        </Window>
      )}
      {isDirectCreateOpen && <ReminderFormWindow noun="task" onClose={closeNew} onSaved={closeNew} start={newDraft()} />}
    </>
  );
}
