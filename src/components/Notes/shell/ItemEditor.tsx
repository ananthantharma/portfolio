'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a small form, open one at a time */
import React, {useState} from 'react';

import {COLOR_PALETTE} from '../ColorPicker';
import {IconPicker} from '../IconPicker';
import styles from './ItemEditor.module.css';
import {Anchor, Popover} from './Menu';
import ui from './ui.module.css';

export type NotebookKind = 'standard' | 'vendor' | 'project' | 'people';
export interface ItemLook {
  color: string;
  icon: string;
  image: string | null;
  kind?: NotebookKind;
  name: string;
}

export const NOTEBOOK_KINDS: Array<{hint: string; label: string; value: NotebookKind}> = [
  {value: 'standard', label: 'Regular', hint: 'Sections hold pages.'},
  {value: 'vendor', label: 'Vendors', hint: 'Each section is a vendor: org chart, contacts, tasks, links, agreements and notes.'},
  {value: 'project', label: 'Projects', hint: 'Each section is a project: contacts, tasks, links, agreements and meeting notes.'},
  {value: 'people', label: 'People', hint: 'Each section is a person: details, tasks you assign them, talking points and 1:1 notes.'},
];

/** The one form for naming a notebook, section or page and choosing its icon and colour. */
export default function ItemEditor({
  anchor,
  initial,
  maxLength = 60,
  onClose,
  onSubmit,
  placeholder,
  submitLabel,
  title,
  withKind = false,
}: {
  anchor: Anchor;
  initial?: Partial<ItemLook>;
  maxLength?: number;
  onClose: () => void;
  onSubmit: (look: ItemLook) => void;
  placeholder?: string;
  submitLabel: string;
  title: string;
  /** New notebooks also choose what kind they are */
  withKind?: boolean;
}) {
  const [look, setLook] = useState<ItemLook>({color: '#000000', icon: 'Folder', image: null, kind: 'standard', name: '', ...initial});
  const set = (change: Partial<ItemLook>) => setLook(prev => ({...prev, ...change}));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = look.name.trim();
    if (!name) return;
    onSubmit({...look, name});
    onClose();
  };
  return (
    <Popover anchor={anchor} label={title} onClose={onClose}>
      <form className={styles.editor} onSubmit={submit}>
        <h3>{title}</h3>
        <div className={styles.name}>
          <IconPicker onSelectIcon={(icon, image) => set({icon, image: image || null})} selectedIcon={look.icon} selectedImage={look.image} />
          <input
            aria-label="Name"
            autoComplete="off"
            autoFocus
            className={ui.field}
            maxLength={maxLength}
            onChange={e => set({name: e.target.value})}
            onFocus={e => e.currentTarget.select()}
            placeholder={placeholder || 'Name'}
            type="text"
            value={look.name}
          />
        </div>
        <div aria-label="Colour" className={styles.swatches} role="group">
          {COLOR_PALETTE.map(color => (
            <button
              aria-label={color.value === '#000000' ? 'No colour' : color.name}
              aria-pressed={look.color === color.value}
              data-tip={color.value === '#000000' ? 'No colour' : color.name}
              key={color.value}
              onClick={() => set({color: color.value})}
              style={{'--swatch': color.value === '#000000' ? '#c9d0ca' : color.value} as React.CSSProperties}
              type="button"
            />
          ))}
        </div>
        {withKind && (
          <>
            <div aria-label="Notebook type" className={styles.kinds} role="radiogroup">
              {NOTEBOOK_KINDS.map(kind => (
                <label key={kind.value}>
                  <input checked={look.kind === kind.value} name="notebook-kind" onChange={() => set({kind: kind.value})} type="radio" />
                  {kind.label}
                </label>
              ))}
            </div>
            <p className={styles.hint}>{NOTEBOOK_KINDS.find(k => k.value === look.kind)?.hint}</p>
          </>
        )}
        <div className={styles.foot}>
          <button className={ui.btn} onClick={onClose} type="button">
            Cancel
          </button>
          <button className={`${ui.btn} ${ui.primary}`} disabled={!look.name.trim()} type="submit">
            {submitLabel}
          </button>
        </div>
      </form>
    </Popover>
  );
}
