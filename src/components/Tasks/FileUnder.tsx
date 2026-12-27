'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, there only while it is open */
import {Check, Plus, Search, Tag, X} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {Popover} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import {api} from './api';
import styles from './FileUnder.module.css';
import {linkIcon, taskGroupsApi, useTaskGroups, useVendorOptions, VendorOption} from './TaskExtras';
import {Task, vendorIdOf, vendorOf} from './types';

const KINDS: [VendorOption['kind'], string][] = [
  ['project', 'Projects'],
  ['vendor', 'Vendors'],
  ['person', 'People'],
];

/** Picks what a task belongs to: a project, a vendor, a person or one of your groups. Typing a new name makes a group. */
export function FileUnder({onDone, task}: {onDone: (notice?: string) => void; task: Task}) {
  const links = useVendorOptions();
  const groups = useTaskGroups();
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const words = query.trim().toLowerCase();
  const has = (name: string) => !words || name.toLowerCase().includes(words);
  const found = (links || []).filter(link => has(link.name));
  const mine = (groups || []).filter(group => has(group.name));
  const canCreate = !!words && !(groups || []).some(group => group.name.toLowerCase() === words);
  const linkId = vendorIdOf(task);
  const link = linkId ? links?.find(l => l._id === linkId)?.name || vendorOf(task)?.name || 'its link' : '';
  const group = linkId ? undefined : groups?.find(g => g._id === task.taskGroupId);

  const save = async (makePatch: () => Promise<Record<string, unknown>> | Record<string, unknown>, notice: string) => {
    setIsSaving(true);
    setError('');
    try {
      await api.change(task, await makePatch());
      onDone(notice);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Not saved. Try again.');
      setIsSaving(false);
    }
  };
  const create = () =>
    void save(async () => ({taskGroupId: (await taskGroupsApi.create(query.trim()))._id, vendorSectionId: null}), `Moved to ${query.trim()}`);
  const row = (key: string, Icon: typeof Tag, name: string, onPick: () => void, more: {isOn?: boolean; kind?: string; note?: string} = {}) => (
    <button aria-pressed={more.isOn} className={styles.row} data-kind={more.kind} disabled={isSaving} key={key} onClick={more.isOn ? () => onDone() : onPick} type="button">
      <Icon />
      <span>{name}</span>
      {more.isOn ? <Check /> : more.note && <small>{more.note}</small>}
    </button>
  );

  return (
    <div className={styles.box} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <label className={ui.search}>
        <Search />
        <input
          aria-label="Find or create a group"
          autoComplete="off"
          autoFocus
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && canCreate && !isSaving && !found.length && !mine.length) create();
          }}
          placeholder="Find one, or name a new group"
          value={query}
        />
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.list}>
        {canCreate && row('new', Plus, `Create group “${query.trim()}”`, create, {kind: 'new'})}
        {!!link && !words && row('unlink', X, `Unlink from ${link}`, () => void save(() => ({vendorSectionId: null}), `Unlinked from ${link}`))}
        {group && !words && row('out', X, `Take out of ${group.name}`, () => void save(() => ({taskGroupId: null}), `Taken out of ${group.name}`))}
        {mine.length > 0 && <h4>My groups</h4>}
        {mine.map(g => row(g._id, Tag, g.name, () => void save(() => ({taskGroupId: g._id, vendorSectionId: null}), `Moved to ${g.name}`), {isOn: group?._id === g._id, kind: 'mine'}))}
        {links === null && <p>Loading…</p>}
        {links !== null && !found.length && !mine.length && !words && <p>Type a name to create your first group.</p>}
        {KINDS.map(([kind, heading]) => {
          const list = found.filter(l => l.kind === kind);
          if (!list.length) return null;
          return (
            <React.Fragment key={kind}>
              <h4>{heading}</h4>
              {list.map(l => row(l._id, linkIcon(kind), l.name, () => void save(() => ({taskGroupId: null, vendorSectionId: l._id}), `Moved to ${l.name}`), {isOn: l._id === linkId, kind, note: l.notebook}))}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** Opens the picker for what a task belongs to. `children` and `className` replace the default "+ Group" pill. */
export function FileUnderButton({children, className, task}: {children?: React.ReactNode; className?: string; task: Task}) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const link = vendorOf(task);
  return (
    <>
      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={className ?? styles.pill}
        onClick={e => {
          e.stopPropagation();
          setIsOpen(open => !open);
        }}
        onPointerDown={e => e.stopPropagation()}
        ref={button}
        title={link ? `Linked to ${link.name}. Click to change.` : 'Put this task under a project, a vendor, a person, or your own group'}
        type="button">
        {children ?? '+ Group'}
      </button>
      {isOpen && button.current && (
        <Popover anchor={button.current} label={`What ${task.title} belongs to`} onClose={() => setIsOpen(false)} width={272}>
          <FileUnder onDone={() => setIsOpen(false)} task={task} />
        </Popover>
      )}
    </>
  );
}
