'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, drawn again when it changes */
import {FileText, Gavel, MoreHorizontal, NotebookPen, Pencil, Pin, PinOff, Plus, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import {MenuEntry, useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './page.module.css';
import {Chip, notSaved} from './parts';
import PinButton from './PinButton';
import {DecisionWindow, NoteOption} from './RecordForms';
import {focusedOn} from './usePart';
import type {ProfileStore} from './useProfile';
import {createRecord, DECISION_STATUSES, DecisionStatus, ProjectDecision, updateRecord, VendorDocument, vendorFileUrl} from './vendorApi';

export function docHref(doc?: VendorDocument) {
  if (!doc) return undefined;
  return doc.fileId ? vendorFileUrl(doc.fileId) : doc.url || undefined;
}

interface Props {
  decisions: ProjectDecision[];
  documents: VendorDocument[];
  /** Asked for from somewhere else: its details are open */
  focusId?: string;
  notes: NoteOption[];
  onOpenNote: (id: string) => void;
  sectionId: string;
  store: ProfileStore;
}

const dateOf = (d: ProjectDecision) => d.decisionDate || d.createdAt;

/** What was decided, when and why. */
export default function DecisionsCard({decisions, documents, focusId, notes, onOpenNote, sectionId, store}: Props) {
  const [filter, setFilter] = useState<DecisionStatus | 'all'>('all');
  const [form, setForm] = useState<Partial<ProjectDecision> | null>(null);
  const [opened, setOpened] = useState<string | null>(() => focusedOn('decision', focusId));
  const {menu, open} = useMenu();
  // Pinned first, then the newest
  const shown = decisions
    .filter(d => filter === 'all' || d.status === filter)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || new Date(dateOf(b) || 0).getTime() - new Date(dateOf(a) || 0).getTime());
  const pin = (d: ProjectDecision) => void store.inTurn(() => updateRecord(sectionId, 'decisions', d._id, {pinned: !d.pinned})).catch(notSaved);
  const more = (d: ProjectDecision): MenuEntry[] => [
    {Icon: Pencil, label: 'Edit', onSelect: () => setForm(d)},
    {Icon: d.pinned ? PinOff : Pin, label: d.pinned ? 'Unpin' : 'Pin to the overview', onSelect: () => pin(d)},
    {kind: 'separator'},
    {danger: true, Icon: Trash2, label: 'Delete', onSelect: () => store.takeOut('decisions', d, 'Decision deleted')},
  ];

  return (
    <section aria-label="Decisions" className={styles.part}>
      <div className={styles.bar}>
        <Segments
          className={styles.slide}
          label="Show"
          onChange={setFilter}
          options={[{id: 'all' as const, label: 'All'}, ...DECISION_STATUSES.map(id => ({count: decisions.filter(d => d.status === id).length, id, label: id}))]}
          value={filter}
        />
        <span className={styles.gap} />
        <button aria-label="New decision" className={`${ui.btn} ${ui.primary}`} onClick={() => setForm({})} type="button">
          <Plus />
          <span>
            New<span className={styles.wide}> decision</span>
          </span>
        </button>
      </div>
      {!shown.length ? (
        <p className={styles.empty}>{decisions.length ? 'No decisions like this.' : 'Write the important calls down here, so they don’t get lost in meeting notes.'}</p>
      ) : (
        <ul className={styles.items}>
          {shown.map(d => {
            const isOut = opened === d._id;
            const document = documents.find(x => String(x._id) === d.documentId);
            return (
              <li className={styles.item} data-off={d.status !== 'Active'} id={`decision-${d._id}`} key={d._id} onContextMenu={e => open(e, more(d), `More for ${d.title}`)}>
                <div className={styles.line}>
                  <Gavel />
                  <button aria-expanded={isOut} className={styles.title} onClick={() => setOpened(isOut ? null : d._id)} type="button">
                    <strong>{d.title}</strong>
                    {!isOut && d.details && <small>{d.details}</small>}
                  </button>
                  {d.pinned && <Pin aria-label="Pinned" className={`${styles.pin} ${styles.narrow}`} role="img" />}
                  {d.status !== 'Active' && <Chip look={d.status === 'Reversed' ? 'bad' : 'plain'}>{d.status}</Chip>}
                  <span className={styles.when}>{shortDate(dateOf(d))}</span>
                  <div className={styles.tools}>
                    <PinButton className={styles.wide} label={d.title} onToggle={() => pin(d)} pinned={!!d.pinned} />
                    <button aria-haspopup="menu" aria-label={`More for ${d.title}`} className={ui.iconBtn} onClick={e => open(e, more(d), `More for ${d.title}`, 'end')} type="button">
                      <MoreHorizontal />
                    </button>
                  </div>
                </div>
                {isOut && (
                  <div className={styles.under}>
                    {d.details && <p>{d.details}</p>}
                    {d.reason && (
                      <p>
                        <b>Why: </b>
                        {d.reason}
                      </p>
                    )}
                    {(d.noteId || document) && (
                      <div className={styles.links}>
                        {d.noteId && (
                          <button className={styles.related} onClick={() => onOpenNote(d.noteId as string)} type="button">
                            <NotebookPen />
                            <span>{notes.find(n => n._id === d.noteId)?.title || 'Related note'}</span>
                          </button>
                        )}
                        {document && (
                          <a className={styles.related} href={docHref(document)} rel="noopener noreferrer" target="_blank">
                            <FileText />
                            <span>{document.title}</span>
                          </a>
                        )}
                      </div>
                    )}
                    <small>
                      Added {shortDate(d.createdAt)} · changed {shortDate(d.updatedAt)}
                    </small>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {menu}
      {form && (
        <DecisionWindow
          documents={documents}
          initial={form}
          notes={notes}
          onClose={() => setForm(null)}
          onSave={values => store.inTurn(async () => (form._id ? updateRecord(sectionId, 'decisions', form._id, values) : (await createRecord(sectionId, 'decisions', values)).profile))}
        />
      )}
    </section>
  );
}
