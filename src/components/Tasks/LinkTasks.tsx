'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one short list, open for a moment */
import {Check, Unlink} from 'lucide-react';
import React, {useMemo} from 'react';

import type {Anchor} from '../Notes/shell/Menu';
import Picker from '../Notes/shell/Picker';
import picker from '../Notes/shell/Picker.module.css';
import {dueText} from '../Notes/shell/time';
import ui from '../Notes/shell/ui.module.css';
import {api} from './api';
import {useTaskCollection} from './TaskProvider';
import {isLinkedTo, smartCompare, statusOf, Task, TaskVendor, vendorIdOf} from './types';
import {useTicking} from './useTicking';

const noteOf = (task: Task) => (typeof task.sourcePageId === 'object' ? task.sourcePageId?._id : task.sourcePageId) || null;
const noteNameOf = (task: Task) => (typeof task.sourcePageId === 'object' && task.sourcePageId?.title) || 'another note';

/** How many open tasks are linked to each note. */
export function useNoteTaskCounts() {
  const {tasks} = useTaskCollection();
  return useMemo(() => {
    const counts: Record<string, number | undefined> = {};
    for (const t of tasks) {
      const note = !t.isTemplate && !t.isArchived && statusOf(t) !== 'done' && noteOf(t);
      if (note) counts[note] = (counts[note] || 0) + 1;
    }
    return counts;
  }, [tasks]);
}

interface Props {
  align?: 'end' | 'start';
  anchor: Anchor;
  note: {id: string; title: string};
  onClose: () => void;
  /** Where the note is: a task that isn't filed anywhere yet goes there too */
  vendor?: TaskVendor | null;
}

/** The tasks linked to a note, and any other open one to link. */
export default function LinkTasks({align, anchor, note, onClose, vendor}: Props) {
  const {busy, tasks} = useTaskCollection();
  const {execute} = useTicking();
  const {linked, others} = useMemo(() => {
    const live = tasks.filter(t => !t.isTemplate && !t.isArchived);
    const isHere = (t: Task) => noteOf(t) === note.id;
    // The ones that belong to this page already come first
    const rank = (t: Task) => (vendor && isLinkedTo(t, vendor._id) ? 0 : 1);
    return {
      linked: live.filter(isHere).sort(smartCompare),
      others: live.filter(t => !isHere(t) && statusOf(t) !== 'done').sort((a, b) => rank(a) - rank(b) || smartCompare(a, b)),
    };
  }, [note.id, tasks, vendor]);
  const change = (task: Task, patch: Record<string, unknown>) => void execute(task._id, () => api.change(task, patch));
  const link = (id: string) => {
    const task = others.find(t => t._id === id);
    if (task) change(task, {sourcePageId: note.id, ...(vendor && !vendorIdOf(task) && {vendorSectionId: vendor._id})});
  };
  return (
    <Picker
      align={align}
      anchor={anchor}
      choices={others.map(t => ({
        detail: [t.dueDate && `Due ${dueText(t.dueDate).text}`, noteOf(t) && `Moves from ${noteNameOf(t)}`, vendor && isLinkedTo(t, vendor._id) && `On ${vendor.name}`].filter(Boolean).join(' · ') || undefined,
        id: t._id,
        label: t.title,
        words: `${t.category || ''} ${(t.tags || []).join(' ')}`,
      }))}
      empty="Every open task is already linked here."
      label={`Tasks for ${note.title}`}
      onClose={onClose}
      onPick={link}
      placeholder="Find an open task to link"
      staysOpen>
      {linked.length > 0 && (
        <ul aria-label="Linked tasks" className={picker.taken}>
          {linked.map(t => (
            <li data-done={statusOf(t) === 'done'} key={t._id}>
              {statusOf(t) === 'done' ? <Check aria-label="Done" role="img" /> : <i />}
              <span>{t.title}</span>
              {t.dueDate && statusOf(t) !== 'done' && <small>{dueText(t.dueDate).text}</small>}
              <button aria-label={`Unlink ${t.title} from this note`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Unlink. The task stays." disabled={busy.includes(t._id)} onClick={() => change(t, {sourcePageId: null})} type="button">
                <Unlink />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Picker>
  );
}
