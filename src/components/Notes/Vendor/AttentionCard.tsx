'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, drawn again when it changes */
import {AlertTriangle, Ban, CircleAlert, CircleCheck, Link2, MoreHorizontal, Pencil, Plus, RotateCcw, Telescope, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import {MenuEntry, useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import {dueText, shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './page.module.css';
import {Chip, Look, notSaved} from './parts';
import {AttentionWindow} from './RecordForms';
import {focusedOn} from './usePart';
import type {ProfileStore} from './useProfile';
import {AttentionItem, AttentionSeverity, AttentionType, createRecord, updateRecord} from './vendorApi';

export const ATTENTION_ICONS: Record<AttentionType, typeof AlertTriangle> = {Blocker: Ban, Dependency: Link2, Issue: CircleAlert, Risk: AlertTriangle};

const RANK: Record<AttentionSeverity, number> = {Critical: 0, High: 1, Low: 3, Medium: 2};
export const severityLook = (severity: AttentionSeverity): Look => (severity === 'Critical' ? 'bad' : severity === 'High' ? 'warn' : 'plain');
export const isOpenAttention = (a: AttentionItem) => a.status !== 'Resolved';
export const isSerious = (a: AttentionItem) => isOpenAttention(a) && (a.severity === 'High' || a.severity === 'Critical');

/** Open first, then the most severe, then what is due soonest. */
export function sortAttention(list: AttentionItem[]) {
  const due = (a: AttentionItem) => (a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER);
  return [...list].sort((a, b) => Number(isOpenAttention(b)) - Number(isOpenAttention(a)) || RANK[a.severity] - RANK[b.severity] || due(a) - due(b));
}

type View = 'all' | 'open' | 'resolved';

interface Props {
  /** Asked for from somewhere else: it is in view, with its details open */
  focusId?: string;
  items: AttentionItem[];
  sectionId: string;
  store: ProfileStore;
}

/** Risks, issues, blockers and dependencies. */
export default function AttentionCard({focusId, items, sectionId, store}: Props) {
  const [opened, setOpened] = useState<string | null>(() => focusedOn('attention', focusId));
  const [view, setView] = useState<View>(() => (items.some(a => a._id === opened && !isOpenAttention(a)) ? 'resolved' : 'open'));
  const [form, setForm] = useState<Partial<AttentionItem> | null>(null);
  const {menu, open} = useMenu();
  const count = items.filter(isOpenAttention).length;
  const shown = sortAttention(items.filter(a => view === 'all' || isOpenAttention(a) === (view === 'open')));
  const change = (a: AttentionItem, changes: Record<string, unknown>) => store.inTurn(() => updateRecord(sectionId, 'attention', a._id, changes)).catch(notSaved);

  const more = (a: AttentionItem): MenuEntry[] => [
    {Icon: Pencil, label: 'Edit', onSelect: () => setForm(a)},
    isOpenAttention(a)
      ? {Icon: CircleCheck, label: 'Mark as resolved', onSelect: () => void change(a, {status: 'Resolved'})}
      : {Icon: RotateCcw, label: 'Open again', onSelect: () => void change(a, {status: 'Open'})},
    a.status === 'Open' && {Icon: Telescope, label: 'Only keep an eye on it', onSelect: () => void change(a, {status: 'Monitoring'})},
    {kind: 'separator'},
    {danger: true, Icon: Trash2, label: 'Delete', onSelect: () => store.takeOut('attention', a, 'Attention item deleted')},
  ];

  return (
    <section aria-label="Attention" className={styles.part}>
      <div className={styles.bar}>
        <Segments
          label="Show"
          onChange={setView}
          options={[
            {count, id: 'open', label: 'Open'},
            {count: items.length - count, id: 'resolved', label: 'Resolved'},
            {id: 'all', label: 'All'},
          ]}
          value={view}
        />
        <span className={styles.gap} />
        <button className={`${ui.btn} ${ui.primary}`} onClick={() => setForm({})} type="button">
          <Plus /> Add item
        </button>
      </div>
      {!shown.length ? (
        <p className={styles.empty}>{view === 'open' ? 'Nothing needs attention. Add risks, issues, blockers or dependencies as they come up.' : view === 'resolved' ? 'What you resolve is kept here.' : 'Nothing here yet.'}</p>
      ) : (
        <ul className={styles.items}>
          {shown.map(a => {
            const Icon = ATTENTION_ICONS[a.type];
            const isOpen = isOpenAttention(a);
            const due = isOpen ? dueText(a.dueDate) : null;
            const isOut = opened === a._id;
            return (
              <li className={styles.item} data-off={!isOpen} id={`attention-${a._id}`} key={a._id} onContextMenu={e => open(e, more(a), `More for ${a.title}`)}>
                <div className={styles.line}>
                  <Icon data-look={isOpen ? severityLook(a.severity) : undefined} />
                  <button aria-expanded={isOut} className={styles.title} onClick={() => setOpened(isOut ? null : a._id)} type="button">
                    <strong>{a.title}</strong>
                    <small>{[a.type, a.status !== 'Open' && a.status, !isOut && a.description].filter(Boolean).join(' · ')}</small>
                  </button>
                  {isOpen && a.severity !== 'Low' && <Chip look={severityLook(a.severity)}>{a.severity}</Chip>}
                  {due?.text && (
                    <span className={styles.when} data-look={due.late ? 'bad' : undefined}>
                      {due.text}
                    </span>
                  )}
                  <div className={styles.tools}>
                    {isOpen && (
                      <button aria-label={`Resolve ${a.title}`} className={ui.iconBtn} data-tip="Mark as resolved" onClick={() => void change(a, {status: 'Resolved'})} type="button">
                        <CircleCheck />
                      </button>
                    )}
                    <button aria-haspopup="menu" aria-label={`More for ${a.title}`} className={ui.iconBtn} onClick={e => open(e, more(a), `More for ${a.title}`, 'end')} type="button">
                      <MoreHorizontal />
                    </button>
                  </div>
                </div>
                {isOut && (
                  <div className={styles.under}>
                    {a.description && <p>{a.description}</p>}
                    {a.resolution && (
                      <p>
                        <b>{isOpen ? 'What is being done: ' : 'How it was resolved: '}</b>
                        {a.resolution}
                      </p>
                    )}
                    <small>{[`${a.severity} severity`, `added ${shortDate(a.createdAt)}`, a.dueDate && `due ${shortDate(a.dueDate)}`, a.resolvedAt && `resolved ${shortDate(a.resolvedAt)}`].filter(Boolean).join(' · ')}</small>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {menu}
      {form && (
        <AttentionWindow
          initial={form}
          onClose={() => setForm(null)}
          onSave={values => store.inTurn(async () => (form._id ? updateRecord(sectionId, 'attention', form._id, values) : (await createRecord(sectionId, 'attention', values)).profile))}
        />
      )}
    </section>
  );
}
