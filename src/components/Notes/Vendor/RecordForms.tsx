'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- forms, drawn only while they are open */
import React from 'react';

import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import FormWindow, {Labelled, useForm} from './FormWindow';
import styles from './page.module.css';
import {
  ATTENTION_SEVERITIES,
  ATTENTION_STATUSES,
  ATTENTION_TYPES,
  AttentionItem,
  dateInputToIso,
  DECISION_STATUSES,
  isoToDateInput,
  ProjectDecision,
  VendorDocument,
} from './vendorApi';

export interface NoteOption {
  _id: string;
  title: string;
}
interface Shared {
  onClose: () => void;
  /** Rejects with what went wrong */
  onSave: (values: Record<string, unknown>) => Promise<unknown>;
  submitLabel?: string;
  /** Where it comes from */
  subtitle?: string;
}

const choices = <T extends string>(all: readonly T[]) => all.map(id => ({id, label: id}));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const trimmed = <T extends object>(values: T) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));

/** A decision: what, when, why, and what it belongs to. */
export function DecisionWindow({documents, initial, notes, onClose, onSave, submitLabel, subtitle}: Shared & {documents: VendorDocument[]; initial: Partial<ProjectDecision>; notes: NoteOption[]}) {
  const isEdit = !!initial._id;
  const {isChanged, set, values} = useForm({
    decisionDate: initial.decisionDate ? isoToDateInput(initial.decisionDate) : today(),
    details: initial.details || '',
    documentId: initial.documentId || '',
    noteId: initial.noteId || '',
    pinned: !!initial.pinned,
    reason: initial.reason || '',
    status: initial.status || ('Active' as ProjectDecision['status']),
    title: initial.title || '',
  });
  const submit = async () => {
    if (!values.title.trim()) throw new Error('Give the decision a title.');
    await onSave({...trimmed(values), decisionDate: dateInputToIso(values.decisionDate), documentId: values.documentId || null, noteId: values.noteId || null});
  };
  return (
    <FormWindow
      isChanged={isChanged}
      isEdit={isEdit}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={submitLabel || (isEdit ? 'Save changes' : 'Save decision')}
      subtitle={subtitle}
      title={isEdit ? 'Edit decision' : 'New decision'}
      what="decision">
      <label>
        <span>Decision</span>
        <input autoFocus className={ui.field} maxLength={200} onChange={e => set('title', e.target.value)} placeholder="Proceed with Option B architecture" type="text" value={values.title} />
      </label>
      <label>
        <span>Details</span>
        <textarea className={ui.field} maxLength={6000} onChange={e => set('details', e.target.value)} placeholder="What was decided, exactly" rows={3} value={values.details} />
      </label>
      <label>
        <span>Reason</span>
        <textarea className={ui.field} maxLength={4000} onChange={e => set('reason', e.target.value)} placeholder="Why, what else was considered, who agreed" rows={2} value={values.reason} />
      </label>
      <div className={lib.two}>
        <label>
          <span>Date</span>
          <input className={ui.field} onChange={e => set('decisionDate', e.target.value)} type="date" value={values.decisionDate} />
        </label>
        <label>
          <span>Status</span>
          <select className={ui.field} onChange={e => set('status', e.target.value as ProjectDecision['status'])} value={values.status}>
            {DECISION_STATUSES.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Related note</span>
          <select className={ui.field} onChange={e => set('noteId', e.target.value)} value={values.noteId}>
            <option value="">None</option>
            {values.noteId && !notes.some(n => n._id === values.noteId) && <option value={values.noteId}>Linked note</option>}
            {notes.map(n => (
              <option key={n._id} value={n._id}>
                {n.title || 'Untitled'}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Related document</span>
          <select className={ui.field} onChange={e => set('documentId', e.target.value)} value={values.documentId}>
            <option value="">None</option>
            {documents.map(d => (
              <option key={d._id} value={d._id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={styles.tick}>
        <input checked={values.pinned} onChange={e => set('pinned', e.target.checked)} type="checkbox" />
        Pin to the overview
      </label>
    </FormWindow>
  );
}

/** A risk, an issue, a blocker or a dependency. */
export function AttentionWindow({initial, onClose, onSave, submitLabel, subtitle}: Shared & {initial: Partial<AttentionItem>}) {
  const isEdit = !!initial._id;
  const {isChanged, set, values} = useForm({
    description: initial.description || '',
    dueDate: isoToDateInput(initial.dueDate),
    resolution: initial.resolution || '',
    severity: initial.severity || ('Medium' as AttentionItem['severity']),
    status: initial.status || ('Open' as AttentionItem['status']),
    title: initial.title || '',
    type: initial.type || ('Risk' as AttentionItem['type']),
  });
  const submit = async () => {
    if (!values.title.trim()) throw new Error('Give it a short title.');
    await onSave({...trimmed(values), dueDate: dateInputToIso(values.dueDate)});
  };
  return (
    <FormWindow
      isChanged={isChanged}
      isEdit={isEdit}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={submitLabel || (isEdit ? 'Save changes' : 'Add')}
      subtitle={subtitle}
      title={isEdit ? 'Edit attention item' : 'New attention item'}
      what="attention item">
      <label>
        <span>What needs attention</span>
        <input autoFocus className={ui.field} maxLength={200} onChange={e => set('title', e.target.value)} placeholder="Data migration resource constraint" type="text" value={values.title} />
      </label>
      <Labelled label="Type">
        <Segments className={styles.wideChoice} label="Type" onChange={type => set('type', type)} options={choices(ATTENTION_TYPES)} value={values.type} />
      </Labelled>
      <Labelled label="Severity">
        <Segments className={styles.wideChoice} label="Severity" onChange={severity => set('severity', severity)} options={choices(ATTENTION_SEVERITIES)} value={values.severity} />
      </Labelled>
      <label>
        <span>Description</span>
        <textarea className={ui.field} maxLength={4000} onChange={e => set('description', e.target.value)} placeholder="What could happen or is happening, and the impact" rows={3} value={values.description} />
      </label>
      <label>
        <span>{values.status === 'Resolved' ? 'How it was resolved' : 'What is being done about it'}</span>
        <textarea className={ui.field} maxLength={4000} onChange={e => set('resolution', e.target.value)} rows={2} value={values.resolution} />
      </label>
      <div className={lib.two}>
        <label>
          <span>Due date</span>
          <input className={ui.field} onChange={e => set('dueDate', e.target.value)} type="date" value={values.dueDate} />
        </label>
        <label>
          <span>Status</span>
          <select className={ui.field} onChange={e => set('status', e.target.value as AttentionItem['status'])} value={values.status}>
            {ATTENTION_STATUSES.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
    </FormWindow>
  );
}
