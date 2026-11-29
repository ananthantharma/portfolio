/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {ArrowDown, ArrowUp, Check, Layers, Loader2, Pencil, Plus, Tag, Trash2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';

import {categoriesApi, CATEGORY_PALETTE, taskGroupsApi, useTaskCategories, useTaskGroups} from './TaskExtras';
import {useOptionalTaskCollection} from './TaskProvider';
import {bucketOf, TaskCategory} from './types';

export const listField =
  'min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-[#8fb08a] focus:ring-2 focus:ring-[#dfead9]';
const primaryBtn = 'flex items-center justify-center gap-1.5 rounded-lg bg-[#46674d] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#385840] disabled:opacity-40';
const ghostBtn = 'rounded-lg px-2.5 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-100';
const iconBtn = 'rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent';
const dangerBtn = 'rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent';

/** A small window over everything for editing one of the task lists (Assigned to, Category, My group). */
export function ListWindow({title, subtitle, icon, onClose, children}: {title: string; subtitle: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape inside a field cancels that edit first
      if (/input|textarea|select/i.test((e.target as HTMLElement)?.tagName || '')) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[320] flex items-center justify-center bg-slate-900/30 p-3 backdrop-blur-[2px]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div
        aria-label={title}
        aria-modal
        className="flex max-h-[86vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)]"
        role="dialog"
        style={{fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'}}>
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef3e8] text-[#46674d]">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
            <p className="text-[12px] text-slate-500">{subtitle}</p>
          </div>
          <button aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose} title="Close (Esc)" type="button">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function Swatches({value, onChange}: {value: string; onChange: (c: string) => void}) {
  return (
    <div aria-label="Colour" className="flex flex-wrap gap-1.5" role="radiogroup">
      {CATEGORY_PALETTE.map(c => (
        <button
          aria-checked={value === c}
          aria-label={`Colour ${c}`}
          className={`h-5 w-5 rounded-full transition hover:scale-110 ${value === c ? 'ring-2 ring-slate-700 ring-offset-2' : ''}`}
          key={c}
          onClick={() => onChange(c)}
          role="radio"
          style={{background: c}}
          type="button"
        />
      ))}
    </div>
  );
}

function useAttempt() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  };
  return {busy, error, setError, attempt};
}

const ErrorLine = ({error}: {error: string | null}) =>
  error ? (
    <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700" role="alert">
      {error}
    </p>
  ) : null;

/**
 * Your task categories (the tabs across the task list): add, rename, recolour, reorder and delete.
 * The first one is where new tasks go. Deleting one moves its tasks to a category you choose.
 */
export function CategoryListEditor() {
  const categories = useTaskCategories();
  const tasks = useOptionalTaskCollection()?.tasks;
  const {busy, error, setError, attempt} = useAttempt();
  const [editing, setEditing] = useState<{key: string; label: string; color: string} | null>(null);
  const [removing, setRemoving] = useState<{key: string; moveTo: string} | null>(null);
  const [adding, setAdding] = useState({label: '', color: CATEGORY_PALETTE[4]});

  const countOf = (key: string) => (tasks ? tasks.filter(t => !t.isTemplate && bucketOf(t) === key).length : null);
  const cancel = () => {
    setEditing(null);
    setRemoving(null);
    setError(null);
  };
  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.label.trim()) return setError('Give the category a name.');
    if (await attempt(editing.key, () => categoriesApi.update(editing.key, {label: editing.label, color: editing.color}))) setEditing(null);
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding.label.trim() || busy) return;
    if (await attempt('add', () => categoriesApi.add(adding.label, adding.color))) setAdding({label: '', color: CATEGORY_PALETTE[(CATEGORY_PALETTE.indexOf(adding.color) + 1) % CATEGORY_PALETTE.length]});
  };
  const confirmRemove = async () => {
    if (!removing) return;
    if (await attempt(removing.key, () => categoriesApi.remove(removing.key, removing.moveTo))) setRemoving(null);
  };

  const row = (c: TaskCategory, i: number) => {
    if (editing?.key === c.key) {
      return (
        <li className="space-y-2.5 bg-[#f7faf4] px-3 py-2.5" key={c.key}>
          <input
            aria-label="Category name"
            autoFocus
            className={`${listField} w-full`}
            maxLength={40}
            onChange={e => setEditing({...editing, label: e.target.value})}
            onKeyDown={e => {
              if (e.key === 'Enter') void saveEdit();
              if (e.key === 'Escape') cancel();
            }}
            value={editing.label}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Swatches onChange={color => setEditing({...editing, color})} value={editing.color} />
            <span className="ml-auto flex gap-2">
              <button className={ghostBtn} onClick={cancel} type="button">
                Cancel
              </button>
              <button className={primaryBtn} disabled={busy === c.key || !editing.label.trim()} onClick={() => void saveEdit()} type="button">
                {busy === c.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
              </button>
            </span>
          </div>
        </li>
      );
    }
    if (removing?.key === c.key) {
      const n = countOf(c.key);
      return (
        <li className="space-y-2 bg-rose-50/60 px-3 py-2.5" key={c.key}>
          <p className="text-[12.5px] text-slate-700">
            Delete <b>{c.label}</b>?{' '}
            {n === 0 ? 'It has no tasks.' : `Its ${n === null ? '' : `${n} `}task${n === 1 ? '' : 's'} will move to:`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Move its tasks to" className={listField} onChange={e => setRemoving({...removing, moveTo: e.target.value})} value={removing.moveTo}>
              {categories
                .filter(x => x.key !== c.key)
                .map(x => (
                  <option key={x.key} value={x.key}>
                    {x.label}
                  </option>
                ))}
            </select>
            <span className="ml-auto flex gap-2">
              <button className={ghostBtn} onClick={cancel} type="button">
                Cancel
              </button>
              <button className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-rose-700 disabled:opacity-40" disabled={busy === c.key} onClick={() => void confirmRemove()} type="button">
                {busy === c.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
              </button>
            </span>
          </div>
        </li>
      );
    }
    const n = countOf(c.key);
    return (
      <li className="flex items-center gap-2.5 px-3 py-2" key={c.key}>
        <span className="h-3 w-3 shrink-0 rounded-full" style={{background: c.color}} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-slate-800">{c.label}</span>
          <span className="block text-[11.5px] text-slate-500">
            {n === null ? '' : `${n} task${n === 1 ? '' : 's'}`}
            {i === 0 && <>{n === null ? '' : ' · '}New tasks go here</>}
          </span>
        </span>
        <button aria-label={`Move ${c.label} up`} className={iconBtn} disabled={!!busy || i === 0} onClick={() => void attempt(c.key, () => categoriesApi.move(c.key, -1))} title="Move up" type="button">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button aria-label={`Move ${c.label} down`} className={iconBtn} disabled={!!busy || i === categories.length - 1} onClick={() => void attempt(c.key, () => categoriesApi.move(c.key, 1))} title="Move down" type="button">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button aria-label={`Edit ${c.label}`} className={iconBtn} disabled={!!busy} onClick={() => (cancel(), setEditing({key: c.key, label: c.label, color: c.color}))} title="Rename or change colour" type="button">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          aria-label={`Delete ${c.label}`}
          className={dangerBtn}
          disabled={!!busy || categories.length < 2}
          onClick={() => (cancel(), setRemoving({key: c.key, moveTo: categories.find(x => x.key !== c.key)!.key}))}
          title={categories.length < 2 ? 'Keep at least one category' : 'Delete'}
          type="button">
          {busy === c.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{categories.map(row)}</ul>
      {categories.length < 12 && (
        <form className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5" onSubmit={add}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Add a category</p>
          <div className="flex gap-1.5">
            <input aria-label="New category name" className={`${listField} flex-1`} maxLength={40} onChange={e => setAdding({...adding, label: e.target.value})} placeholder="Name, e.g. Side projects" value={adding.label} />
            <button className={primaryBtn} disabled={!adding.label.trim() || busy === 'add'} type="submit">
              {busy === 'add' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add
            </button>
          </div>
          <Swatches onChange={color => setAdding({...adding, color})} value={adding.color} />
        </form>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

/** Your own groups for tasks that aren't linked to a project or vendor: add, rename, delete. */
export function GroupListEditor({onPicked}: {onPicked?: (id: string) => void}) {
  const groups = useTaskGroups();
  const tasks = useOptionalTaskCollection()?.tasks;
  const {busy, error, setError, attempt} = useAttempt();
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
    if (
      await attempt('add', async () => {
        id = (await taskGroupsApi.create(name.trim()))._id;
      })
    ) {
      setName('');
      onPicked?.(id);
    }
  };
  const remove = (id: string, label: string) => {
    const n = countOf(id);
    const what = n ? `Its ${n} task${n === 1 ? '' : 's'} stay${n === 1 ? 's' : ''} and become${n === 1 ? 's' : ''} ungrouped.` : 'It has no tasks.';
    if (window.confirm(`Delete the group “${label}”?\n\n${what}`)) void attempt(id, () => taskGroupsApi.remove(id));
  };

  return (
    <div className="space-y-3">
      {groups === null ? (
        <p className="flex items-center gap-2 px-1 py-3 text-[12.5px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
        </p>
      ) : !groups.length ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[12.5px] text-slate-500">No groups yet. Add one below.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {groups.map(g =>
            editing?.id === g._id ? (
              <li className="flex flex-wrap items-center gap-2 bg-[#f7faf4] px-3 py-2.5" key={g._id}>
                <input
                  aria-label="Group name"
                  autoFocus
                  className={`${listField} min-w-[180px] flex-1`}
                  maxLength={80}
                  onChange={e => setEditing({...editing, name: e.target.value})}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void saveEdit();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                  value={editing.name}
                />
                <button className={ghostBtn} onClick={() => setEditing(null)} type="button">
                  Cancel
                </button>
                <button className={primaryBtn} disabled={busy === g._id || !editing.name.trim()} onClick={() => void saveEdit()} type="button">
                  {busy === g._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
                </button>
              </li>
            ) : (
              <li className="flex items-center gap-2.5 px-3 py-2" key={g._id}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#c4882a] text-white">
                  <Tag className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-800">{g.name}</span>
                  {countOf(g._id) !== null && <span className="block text-[11.5px] text-slate-500">{`${countOf(g._id)} task${countOf(g._id) === 1 ? '' : 's'}`}</span>}
                </span>
                <button aria-label={`Rename ${g.name}`} className={iconBtn} disabled={!!busy} onClick={() => (setError(null), setEditing({id: g._id, name: g.name}))} title="Rename" type="button">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button aria-label={`Delete ${g.name}`} className={dangerBtn} disabled={!!busy} onClick={() => remove(g._id, g.name)} title="Delete (its tasks stay, ungrouped)" type="button">
                  {busy === g._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      <form className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5" onSubmit={add}>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Add a group</p>
        <div className="flex gap-1.5">
          <input aria-label="New group name" className={`${listField} flex-1`} maxLength={80} onChange={e => setName(e.target.value)} placeholder="Name, e.g. Urgent" value={name} />
          <button className={primaryBtn} disabled={!name.trim() || busy === 'add'} type="submit">
            {busy === 'add' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add
          </button>
        </div>
      </form>
      <ErrorLine error={error} />
    </div>
  );
}

export const CategoryListWindow = ({onClose}: {onClose: () => void}) => (
  <ListWindow icon={<Layers className="h-4 w-4" />} onClose={onClose} subtitle="The tabs across your task list. The first one is where new tasks go." title="Categories">
    <CategoryListEditor />
  </ListWindow>
);
export const GroupListWindow = ({onClose, onPicked}: {onClose: () => void; onPicked?: (id: string) => void}) => (
  <ListWindow icon={<Tag className="h-4 w-4" />} onClose={onClose} subtitle="Your own headings for tasks that aren't linked to a project or vendor." title="My groups">
    <GroupListEditor onPicked={onPicked} />
  </ListWindow>
);
