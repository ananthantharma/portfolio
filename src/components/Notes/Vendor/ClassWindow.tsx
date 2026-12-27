'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list in a window */
import {closestCenter, DndContext, DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors} from '@dnd-kit/core';
import {arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical, Plus, X} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {INoteClass} from '@/models/NoteCategory';

import {askFirst} from '../shell/feedback';
import ui from '../shell/ui.module.css';
import FormWindow from './FormWindow';
import {CLASS_COLORS} from './notes';
import styles from './page.module.css';

interface Row {
  color: string;
  id: string;
  isNew?: boolean;
  name: string;
}

function ClassRow({count, isOnly, onChange, onRemove, row}: {count: number; isOnly: boolean; onChange: (changes: Partial<Row>) => void; onRemove: () => void; row: Row}) {
  const {attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition} = useSortable({disabled: isOnly, id: row.id});
  const name = row.name.trim() || 'the new one';
  return (
    <li ref={setNodeRef} style={{transform: CSS.Translate.toString(transform), transition}}>
      <button {...attributes} {...listeners} aria-label={`Move ${name}`} className={styles.grip} disabled={isOnly} ref={setActivatorNodeRef} type="button">
        <GripVertical />
      </button>
      <label className={styles.dye} data-tip="Colour" style={{background: row.color}}>
        <input aria-label={`Colour of ${name}`} onChange={e => onChange({color: e.target.value})} type="color" value={row.color} />
      </label>
      <input aria-label="Classification name" autoFocus={row.isNew} className={ui.field} maxLength={40} onChange={e => onChange({name: e.target.value})} placeholder="Reviews, contracts, ideas…" type="text" value={row.name} />
      <small>{count > 0 && `${count} note${count === 1 ? '' : 's'}`}</small>
      <button aria-label={`Remove ${name}`} className={ui.iconBtn} data-tip="Remove" onClick={onRemove} type="button">
        <X />
      </button>
    </li>
  );
}

/** The classifications of a notebook: names, colours and order. Every page in it shares them. */
export default function ClassWindow({classes, counts, onClose, onSave}: {classes: INoteClass[]; counts: Record<string, number>; onClose: () => void; onSave: (classes: INoteClass[]) => Promise<unknown>}) {
  const made = useRef(0);
  const blank = (at: number): Row => ({color: CLASS_COLORS[at % CLASS_COLORS.length], id: `new-${(made.current += 1)}`, isNew: true, name: ''});
  const [first] = useState<Row[]>(() => classes.map(c => ({color: c.color, id: String(c._id), name: c.name})));
  const [rows, setRows] = useState<Row[]>(() => (first.length ? first : [blank(0)]));
  const sensors = useSensors(useSensor(PointerSensor, {activationConstraint: {distance: 4}}), useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}));
  const real = (list: Row[]) => list.filter(r => r.name.trim());
  const text = (list: Row[]) => JSON.stringify(real(list).map(r => [r.id, r.name.trim(), r.color]));
  const change = (id: string, changes: Partial<Row>) => setRows(prev => prev.map(r => (r.id === id ? {...r, ...changes} : r)));
  const remove = async (row: Row) => {
    const n = counts[row.id] || 0;
    const sure = !n || (await askFirst({body: `It comes off ${n} note${n === 1 ? '' : 's'} here, and off notes on the other pages of this notebook. The notes themselves are kept.`, confirmLabel: 'Remove', danger: true, title: `Remove “${row.name}”?`}));
    if (sure) setRows(prev => prev.filter(r => r.id !== row.id));
  };
  const onDragEnd = ({active, over}: DragEndEvent) => {
    if (over && over.id !== active.id) setRows(prev => arrayMove(prev, prev.findIndex(r => r.id === active.id), prev.findIndex(r => r.id === over.id)));
  };
  return (
    <FormWindow
      isChanged={text(rows) !== text(first)}
      isEdit
      onClose={onClose}
      onSubmit={async () => {
        const list = real(rows).map(r => ({...(!r.isNew && {_id: r.id}), color: r.color, name: r.name.trim()}));
        if (new Set(list.map(c => c.name.toLowerCase())).size !== list.length) throw new Error('Each classification needs a different name.');
        await onSave(list as INoteClass[]).catch(() => {
          throw new Error('The classifications couldn’t be saved. Try again.');
        });
      }}
      submitLabel="Save"
      subtitle="Shared by every page in this notebook"
      title="Classifications"
      what="classifications"
      width="460px">
      <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd} sensors={sensors}>
        <SortableContext items={rows.map(r => r.id)} strategy={verticalListSortingStrategy}>
          <ul className={styles.classes}>
            {rows.map(row => (
              <ClassRow count={counts[row.id] || 0} isOnly={rows.length < 2} key={row.id} onChange={changes => change(row.id, changes)} onRemove={() => void remove(row)} row={row} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <button className={`${ui.btn} ${styles.more}`} onClick={() => setRows(prev => [...prev, blank(prev.length)])} type="button">
        <Plus /> Add a classification
      </button>
    </FormWindow>
  );
}
