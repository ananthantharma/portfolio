'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, one open at a time */
import {ArrowDown, ArrowUp, Layers, Pencil, Plus, Tag, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import {askFirst} from '../Notes/shell/feedback';
import type {IconType} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import Window from '../Notes/shell/Window';
import styles from './ListEditors.module.css';
import {categoriesApi, CATEGORY_PALETTE, taskGroupsApi, useTaskCategories, useTaskGroups} from './TaskExtras';
import {useOptionalTaskCollection} from './TaskProvider';
import {bucketOf, TaskCategory} from './types';

const LEAST = 'Keep at least one category';
const inWords = (count: number) => `${count} task${count === 1 ? '' : 's'}`;

/** Runs one change at a time, and holds on to what went wrong. */
export function useAttempt() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That wasn’t saved. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  };
  return {attempt, busy, error, setError};
}

/** A small button at the end of a row. `label` says what it is for, `tip` can say it shorter. */
export function RowButton({danger, disabled, Icon, label, onClick, tip}: {danger?: boolean; disabled?: boolean; Icon: IconType; label: string; onClick: () => void; tip: string}) {
  return (
    <button aria-label={label} className={ui.iconBtn} data-danger={danger} data-tip={tip} disabled={disabled} onClick={onClick} type="button">
      <Icon />
    </button>
  );
}

/** Enter saves, Esc leaves the row as it was (and doesn't close the window). */
export const editKeys = (onSave: () => void, onCancel: () => void) => (e: React.KeyboardEvent) => {
  if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
  e.preventDefault();
  if (e.key === 'Enter') onSave();
  else onCancel();
};

export function Decide({confirmLabel = 'Save', danger, disabled, onCancel, onConfirm}: {confirmLabel?: string; danger?: boolean; disabled?: boolean; onCancel: () => void; onConfirm: () => void}) {
  return (
    <span className={styles.decide}>
      <button className={ui.btn} onClick={onCancel} type="button">
        Cancel
      </button>
      <button className={`${ui.btn} ${danger ? ui.danger : ui.primary}`} disabled={disabled} onClick={onConfirm} type="button">
        {confirmLabel}
      </button>
    </span>
  );
}

export function Problem({children}: {children: React.ReactNode}) {
  return children ? (
    <p className={styles.problem} role="alert">
      {children}
    </p>
  ) : null;
}

export function ListBones() {
  return (
    <div aria-label="Loading" className={styles.bones} role="status">
      <i />
      <i />
      <i />
    </div>
  );
}

function Swatches({onChange, value}: {onChange: (color: string) => void; value: string}) {
  return (
    <div aria-label="Colour" className={styles.swatches} role="radiogroup">
      {CATEGORY_PALETTE.map((color, i) => (
        <button aria-checked={value === color} aria-label={`Colour ${i + 1}`} key={color} onClick={() => onChange(color)} role="radio" style={{background: color, ['--ring' as string]: color}} type="button" />
      ))}
    </div>
  );
}

/**
 * Your task categories (the tabs above the tasks): add, rename, recolour, reorder and delete. The
 * first one is where new tasks go. Deleting one moves its tasks to a category you choose.
 */
export function CategoryListEditor() {
  const categories = useTaskCategories();
  const tasks = useOptionalTaskCollection()?.tasks;
  const {attempt, busy, error, setError} = useAttempt();
  const [editing, setEditing] = useState<{color: string; key: string; label: string} | null>(null);
  const [removing, setRemoving] = useState<{key: string; moveTo: string} | null>(null);
  const [adding, setAdding] = useState({color: CATEGORY_PALETTE[4], label: ''});

  const countOf = (key: string) => (tasks ? tasks.filter(t => !t.isTemplate && bucketOf(t) === key).length : null);
  const cancel = () => {
    setEditing(null);
    setRemoving(null);
    setError(null);
  };
  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.label.trim()) return setError('Give the category a name.');
    if (await attempt(editing.key, () => categoriesApi.update(editing.key, {color: editing.color, label: editing.label}))) setEditing(null);
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding.label.trim() || busy) return;
    if (await attempt('add', () => categoriesApi.add(adding.label, adding.color))) setAdding({color: CATEGORY_PALETTE[(CATEGORY_PALETTE.indexOf(adding.color) + 1) % CATEGORY_PALETTE.length], label: ''});
  };
  const confirmRemove = async () => {
    if (removing && (await attempt(removing.key, () => categoriesApi.remove(removing.key, removing.moveTo)))) setRemoving(null);
  };

  const row = (c: TaskCategory, i: number) => {
    if (editing?.key === c.key)
      return (
        <li className={styles.edit} key={c.key}>
          <input
            aria-label="Category name"
            autoFocus
            className={ui.field}
            maxLength={40}
            onChange={e => setEditing({...editing, label: e.target.value})}
            onKeyDown={editKeys(() => void saveEdit(), cancel)}
            value={editing.label}
          />
          <Swatches onChange={color => setEditing({...editing, color})} value={editing.color} />
          <Decide disabled={busy === c.key || !editing.label.trim()} onCancel={cancel} onConfirm={() => void saveEdit()} />
        </li>
      );
    const count = countOf(c.key);
    if (removing?.key === c.key)
      return (
        <li className={styles.edit} key={c.key}>
          <p>
            Delete <b>{c.label}</b>? {count === 0 ? 'It has no tasks.' : `Its ${count === null ? 'tasks' : inWords(count)} will move to:`}
          </p>
          <select aria-label="Move its tasks to" className={ui.field} onChange={e => setRemoving({...removing, moveTo: e.target.value})} value={removing.moveTo}>
            {categories
              .filter(x => x.key !== c.key)
              .map(x => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
          </select>
          <Decide confirmLabel="Delete" danger disabled={busy === c.key} onCancel={cancel} onConfirm={() => void confirmRemove()} />
        </li>
      );
    return (
      <li key={c.key}>
        <i className={styles.dot} style={{background: c.color}} />
        <span>
          <b>{c.label}</b>
          <small>{[count !== null && inWords(count), i === 0 && 'New tasks go here'].filter(Boolean).join(' · ')}</small>
        </span>
        <RowButton Icon={ArrowUp} disabled={!!busy || i === 0} label={`Move ${c.label} up`} onClick={() => void attempt(c.key, () => categoriesApi.move(c.key, -1))} tip="Move up" />
        <RowButton Icon={ArrowDown} disabled={!!busy || i === categories.length - 1} label={`Move ${c.label} down`} onClick={() => void attempt(c.key, () => categoriesApi.move(c.key, 1))} tip="Move down" />
        <RowButton
          Icon={Pencil}
          disabled={!!busy}
          label={`Edit ${c.label}`}
          onClick={() => {
            cancel();
            setEditing({color: c.color, key: c.key, label: c.label});
          }}
          tip="Rename or change its colour"
        />
        <RowButton
          Icon={Trash2}
          danger
          disabled={!!busy || categories.length < 2}
          label={`Delete ${c.label}`}
          onClick={() => {
            cancel();
            setRemoving({key: c.key, moveTo: categories.find(x => x.key !== c.key)!.key});
          }}
          tip={categories.length < 2 ? LEAST : 'Delete'}
        />
      </li>
    );
  };

  return (
    <div className={styles.editor}>
      <ul className={styles.list}>{categories.map(row)}</ul>
      <Problem>{error}</Problem>
      {categories.length < 12 && (
        <form className={styles.add} onSubmit={add}>
          <div>
            <input aria-label="New category name" className={ui.field} maxLength={40} onChange={e => setAdding({...adding, label: e.target.value})} placeholder="New category, e.g. Side projects" value={adding.label} />
            <button className={`${ui.btn} ${ui.primary}`} disabled={!adding.label.trim() || busy === 'add'} type="submit">
              <Plus />
              Add
            </button>
          </div>
          <Swatches onChange={color => setAdding({...adding, color})} value={adding.color} />
        </form>
      )}
    </div>
  );
}

/** Your own groups, for tasks that aren't linked to a project or vendor: add, rename, delete. */
export function GroupListEditor({onPicked}: {onPicked?: (id: string) => void}) {
  const groups = useTaskGroups();
  const tasks = useOptionalTaskCollection()?.tasks;
  const {attempt, busy, error, setError} = useAttempt();
  const [editing, setEditing] = useState<{id: string; name: string} | null>(null);
  const [name, setName] = useState('');

  const countOf = (id: string) => (tasks ? tasks.filter(t => !t.isTemplate && t.taskGroupId === id).length : null);
  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return setError('Give the group a name.');
    if (await attempt(editing.id, () => taskGroupsApi.rename(editing.id, editing.name.trim()))) setEditing(null);
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    let id = '';
    const isAdded = await attempt('add', async () => {
      id = (await taskGroupsApi.create(name.trim()))._id;
    });
    if (!isAdded) return;
    setName('');
    onPicked?.(id);
  };
  const remove = async (id: string, label: string) => {
    const count = countOf(id);
    const body = count ? `Its ${inWords(count)} ${count === 1 ? 'stays, without a group' : 'stay, without a group'}.` : 'It has no tasks.';
    if (await askFirst({body, confirmLabel: 'Delete', danger: true, title: `Delete the group “${label}”?`})) void attempt(id, () => taskGroupsApi.remove(id));
  };

  return (
    <div className={styles.editor}>
      {groups === null ? (
        <ListBones />
      ) : !groups.length ? (
        <p className={styles.empty}>No groups yet. Add one below, then choose it on a task.</p>
      ) : (
        <ul className={styles.list}>
          {groups.map(g =>
            editing?.id === g._id ? (
              <li className={styles.edit} key={g._id}>
                <input
                  aria-label="Group name"
                  autoFocus
                  className={ui.field}
                  maxLength={80}
                  onChange={e => setEditing({...editing, name: e.target.value})}
                  onKeyDown={editKeys(
                    () => void saveEdit(),
                    () => setEditing(null),
                  )}
                  value={editing.name}
                />
                <Decide disabled={busy === g._id || !editing.name.trim()} onCancel={() => setEditing(null)} onConfirm={() => void saveEdit()} />
              </li>
            ) : (
              <li key={g._id}>
                <Tag className={styles.tag} />
                <span>
                  <b>{g.name}</b>
                  {countOf(g._id) !== null && <small>{inWords(countOf(g._id) || 0)}</small>}
                </span>
                <RowButton
                  Icon={Pencil}
                  disabled={!!busy}
                  label={`Rename ${g.name}`}
                  onClick={() => {
                    setError(null);
                    setEditing({id: g._id, name: g.name});
                  }}
                  tip="Rename"
                />
                <RowButton Icon={Trash2} danger disabled={!!busy} label={`Delete ${g.name}`} onClick={() => void remove(g._id, g.name)} tip="Delete. Its tasks stay." />
              </li>
            ),
          )}
        </ul>
      )}
      <Problem>{error}</Problem>
      <form className={styles.add} onSubmit={add}>
        <div>
          <input aria-label="New group name" className={ui.field} maxLength={80} onChange={e => setName(e.target.value)} placeholder="New group, e.g. Urgent" value={name} />
          <button className={`${ui.btn} ${ui.primary}`} disabled={!name.trim() || busy === 'add'} type="submit">
            <Plus />
            Add
          </button>
        </div>
      </form>
    </div>
  );
}

export function CategoryListWindow({onClose}: {onClose: () => void}) {
  return (
    <Window Icon={Layers} label="Categories" onClose={onClose} subtitle="The tabs above your tasks. New tasks go in the first one." title="Categories" width="480px">
      <CategoryListEditor />
    </Window>
  );
}
export function GroupListWindow({onClose, onPicked}: {onClose: () => void; onPicked?: (id: string) => void}) {
  return (
    <Window Icon={Tag} label="My groups" onClose={onClose} subtitle="Your own headings, for tasks that aren’t linked to a project or vendor." title="My groups" width="480px">
      <GroupListEditor onPicked={onPicked} />
    </Window>
  );
}
