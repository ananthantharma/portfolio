'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import React, {useEffect, useState} from 'react';

import {api} from '../../Tasks/api';
import {TaskVendor} from '../../Tasks/types';
import {notify} from '../shell/feedback';
import ui from '../shell/ui.module.css';
import FormWindow, {useForm} from './FormWindow';
import styles from './page.module.css';
import {AttentionWindow, DecisionWindow} from './RecordForms';
import {createRecord, fetchVendor, VendorDocument, VendorProfile} from './vendorApi';

export type NoteRecordRequest =
  | {items: string[]; kind: 'review-decisions'}
  | {items: string[]; kind: 'review-tasks'}
  | {kind: 'attention'; text: string}
  | {kind: 'decision'; text: string; title?: string}
  | {kind: 'task'; text: string};

interface Props {
  note: {id: string; title: string};
  onClose: () => void;
  /** With what is saved with the page now, unless it was a task */
  onCreated?: (profile?: VendorProfile) => void;
  project: TaskVendor;
  request: NoteRecordRequest;
}
interface Shared extends Omit<Props, 'request'> {
  from: string;
}

const firstLine = (text: string) => text.split('\n').map(l => l.trim()).find(Boolean) || '';
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Belongs to the project or vendor, and leads back to the note it came from. */
const createTask = (project: TaskVendor, noteId: string, title: string, notes = '') =>
  api.create({isCompleted: false, notes, priority: 'None', sourcePageId: noteId, status: 'todo', title, vendorSectionId: project._id});

function TaskFromNote({from, note, onClose, onCreated, project, text}: Shared & {text: string}) {
  const {isChanged, set, values} = useForm({notes: text, title: clip(firstLine(text), 200)});
  const submit = async () => {
    if (!values.title.trim()) throw new Error('Give the task a title.');
    await createTask(project, note.id, values.title.trim(), values.notes.trim());
    onCreated?.();
    notify('Task created');
  };
  return (
    <FormWindow isChanged={isChanged} onClose={onClose} onSubmit={submit} submitLabel="Create task" subtitle={from} title="Create a task" what="task">
      <label>
        <span>Task</span>
        <input autoFocus className={ui.field} maxLength={200} onChange={e => set('title', e.target.value)} type="text" value={values.title} />
      </label>
      <label>
        <span>Description</span>
        <textarea className={ui.field} onChange={e => set('notes', e.target.value)} rows={5} value={values.notes} />
      </label>
      <p className={styles.hint}>Linked to {project.name} and to this note.</p>
    </FormWindow>
  );
}

/** The points of a list in the note, to go through before anything is made of them. */
function ReviewList({from, isTasks, items: found, note, onClose, onCreated, project}: Shared & {isTasks: boolean; items: string[]}) {
  const {isChanged, set, values} = useForm({items: found.map(text => ({isOn: true, text: clip(text, 200)}))});
  const change = (at: number, to: Partial<{isOn: boolean; text: string}>) => set('items', values.items.map((item, i) => (i === at ? {...item, ...to} : item)));
  const chosen = values.items.filter(i => i.isOn && i.text.trim()).map(i => i.text.trim());
  const count = `${chosen.length} ${isTasks ? 'task' : 'decision'}${chosen.length === 1 ? '' : 's'}`;
  const submit = async () => {
    if (!chosen.length) throw new Error('Tick at least one.');
    let profile: VendorProfile | undefined;
    for (const title of chosen) {
      if (isTasks) await createTask(project, note.id, title);
      else ({profile} = await createRecord(project._id, 'decisions', {details: title, noteId: note.id, title}));
    }
    onCreated?.(profile);
    notify(`${count} created`);
  };
  return (
    <FormWindow
      isChanged={isChanged}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={`Create ${chosen.length ? count : isTasks ? 'tasks' : 'decisions'}`}
      subtitle={from}
      title={isTasks ? 'Create tasks from action items' : 'Create decisions from this note'}
      what={isTasks ? 'tasks' : 'decisions'}>
      <p className={styles.hint}>
        Untick what you don’t want, and change the wording where needed. {isTasks ? `Each task is linked to ${project.name} and to this note.` : 'Each decision leads back to this note.'}
      </p>
      <ul className={styles.review}>
        {values.items.map((item, i) => (
          <li key={i}>
            <input aria-label={`Create: ${item.text}`} checked={item.isOn} onChange={e => change(i, {isOn: e.target.checked})} type="checkbox" />
            <input aria-label={`${isTasks ? 'Task' : 'Decision'} ${i + 1}`} className={ui.field} disabled={!item.isOn} maxLength={200} onChange={e => change(i, {text: e.target.value})} type="text" value={item.text} />
          </li>
        ))}
      </ul>
    </FormWindow>
  );
}

function DecisionFromNote({from, note, onClose, onCreated, project, text, title}: Shared & {text: string; title?: string}) {
  const [documents, setDocuments] = useState<VendorDocument[]>([]);
  useEffect(() => {
    fetchVendor(project._id).then(
      page => setDocuments(page.documents || []),
      () => undefined,
    );
  }, [project._id]);
  return (
    <DecisionWindow
      documents={documents}
      initial={{details: text, noteId: note.id, title: clip(title || firstLine(text), 200)}}
      notes={[{_id: note.id, title: note.title}]}
      onClose={onClose}
      onSave={async values => {
        onCreated?.((await createRecord(project._id, 'decisions', values)).profile);
        notify('Decision created');
      }}
      submitLabel="Create decision"
      subtitle={from}
    />
  );
}

/**
 * Makes something of a note, or of a part of it, for the project or vendor it belongs to. Everything
 * is filled in from the note, and nothing is made before it is confirmed.
 */
export default function NoteRecordModal({request, ...rest}: Props) {
  const {note, onClose, onCreated, project} = rest;
  const shared: Shared = {...rest, from: `${project.name}, from “${clip(note.title || 'Untitled', 60)}”`};
  if (request.kind === 'task') return <TaskFromNote {...shared} text={request.text} />;
  if (request.kind === 'decision') return <DecisionFromNote {...shared} text={request.text} title={request.title} />;
  if (request.kind !== 'attention') return <ReviewList {...shared} isTasks={request.kind === 'review-tasks'} items={request.items} />;
  return (
    <AttentionWindow
      initial={{description: request.text, title: clip(firstLine(request.text), 200)}}
      onClose={onClose}
      onSave={async values => {
        onCreated?.((await createRecord(project._id, 'attention', values)).profile);
        notify('Added to attention');
      }}
      submitLabel="Add to attention"
      subtitle={shared.from}
    />
  );
}
