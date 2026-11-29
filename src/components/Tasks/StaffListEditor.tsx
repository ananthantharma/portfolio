/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {Check, Eye, Loader2, Pencil, Trash2, UserPlus, Users} from 'lucide-react';
import React, {useState} from 'react';

import {listField as field,ListWindow} from './ListEditors';
import {initialsOf, staffApi, StaffMember, useStaffList} from './TaskExtras';

type Draft = {name: string; email: string; role: string};
const EMPTY: Draft = {name: '', email: '', role: ''};

/**
 * The "Assigned to" list: add people, edit their name, email and role, and remove them.
 * People with a page in a People notebook stay in step with it (renaming here renames the page), and
 * removing them hides them instead, since their page would add them straight back.
 */
export function StaffListEditor({onPicked}: {onPicked?: (id: string) => void}) {
  const staff = useStaffList();
  const [adding, setAdding] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<{id: string} & Draft>({id: '', ...EMPTY});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);

  const shown = (staff || []).filter(p => !p.hidden);
  const hidden = (staff || []).filter(p => p.hidden);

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

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding.name.trim() || busy) return;
    let id = '';
    const ok = await attempt('add', async () => {
      id = (await staffApi.add({name: adding.name.trim(), email: adding.email.trim(), role: adding.role.trim()}))._id;
    });
    if (ok) {
      setAdding(EMPTY);
      onPicked?.(id);
    }
  };
  const startEdit = (p: StaffMember) => {
    setError(null);
    setEditing({id: p._id, name: p.name, email: p.email || '', role: p.role || ''});
  };
  const saveEdit = async () => {
    if (!editing.name.trim()) return setError('Add a name.');
    const ok = await attempt(editing.id, () => staffApi.update(editing.id, {name: editing.name.trim(), email: editing.email.trim(), role: editing.role.trim()}));
    if (ok) setEditing({id: '', ...EMPTY});
  };
  const remove = (p: StaffMember) => {
    const text = p.sectionId
      ? `Remove ${p.name} from the Assigned to list?\n\nThey have a page in your People notebook, which stays. You can show them again from "Hidden" at the bottom of this list.`
      : `Delete ${p.name} from the Assigned to list?\n\nTasks already assigned to them keep their name.`;
    if (window.confirm(text)) void attempt(p._id, () => staffApi.remove(p._id));
  };
  const deleteHidden = (p: StaffMember) => {
    if (window.confirm(`Delete ${p.name} for good?\n\nTasks already assigned to them keep their name.`)) void attempt(p._id, () => staffApi.remove(p._id));
  };

  const avatar = (p: StaffMember, faded = false) => (
    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${faded ? 'bg-slate-300' : 'bg-[#1f8a7a]'}`}>{initialsOf(p.name)}</span>
  );

  return (
    <div className="space-y-3">
      {staff === null ? (
        <p className="flex items-center gap-2 px-1 py-3 text-[12.5px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
        </p>
      ) : !shown.length ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[12.5px] text-slate-500">No one yet. Add the people you hand work to below.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {shown.map(p =>
            editing.id === p._id ? (
              <li className="space-y-2 bg-[#f7faf4] px-3 py-2.5" key={p._id}>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <input
                    aria-label="Name"
                    autoFocus
                    className={field}
                    maxLength={120}
                    onChange={e => setEditing({...editing, name: e.target.value})}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void saveEdit();
                      if (e.key === 'Escape') setEditing({id: '', ...EMPTY});
                    }}
                    placeholder="Name"
                    value={editing.name}
                  />
                  <input
                    aria-label="Email"
                    className={field}
                    maxLength={200}
                    onChange={e => setEditing({...editing, email: e.target.value})}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void saveEdit();
                      if (e.key === 'Escape') setEditing({id: '', ...EMPTY});
                    }}
                    placeholder="Email (optional)"
                    type="email"
                    value={editing.email}
                  />
                  <input
                    aria-label="Role"
                    className={field}
                    maxLength={120}
                    onChange={e => setEditing({...editing, role: e.target.value})}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void saveEdit();
                      if (e.key === 'Escape') setEditing({id: '', ...EMPTY});
                    }}
                    placeholder="Role (optional)"
                    value={editing.role}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto text-[11.5px] text-slate-500">{p.sectionId ? 'Also updates their person page and tasks already assigned to them.' : 'Tasks already assigned to them get the new name.'}</p>
                  <button className="rounded-lg px-2.5 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-100" onClick={() => setEditing({id: '', ...EMPTY})} type="button">
                    Cancel
                  </button>
                  <button
                    className="flex items-center gap-1.5 rounded-lg bg-[#46674d] px-3 py-1 text-[12px] font-semibold text-white hover:bg-[#385840] disabled:opacity-50"
                    disabled={busy === p._id || !editing.name.trim()}
                    onClick={() => void saveEdit()}
                    type="button">
                    {busy === p._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
                  </button>
                </div>
              </li>
            ) : (
              <li className="group flex items-center gap-2.5 px-3 py-2" key={p._id}>
                {avatar(p)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-800">{p.name}</span>
                  {(p.role || p.email) && <span className="block truncate text-[11.5px] text-slate-500">{[p.role, p.email].filter(Boolean).join(' · ')}</span>}
                </span>
                {p.sectionId && (
                  <span className="shrink-0 rounded-md bg-[#e3f4f1] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#145c52]" title="Has a page in your People notebook">
                    Person page
                  </span>
                )}
                <button
                  aria-label={`Edit ${p.name}`}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  disabled={!!busy}
                  onClick={() => startEdit(p)}
                  title="Edit name, email or role"
                  type="button">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  aria-label={`Remove ${p.name}`}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  disabled={!!busy}
                  onClick={() => remove(p)}
                  title={p.sectionId ? 'Remove from the list (their person page stays)' : 'Delete from the list'}
                  type="button">
                  {busy === p._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      <form className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5" onSubmit={add}>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Add someone</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <input aria-label="New person's name" className={field} maxLength={120} onChange={e => setAdding({...adding, name: e.target.value})} placeholder="Name" value={adding.name} />
          <input aria-label="New person's email" className={field} maxLength={200} onChange={e => setAdding({...adding, email: e.target.value})} placeholder="Email (optional)" type="email" value={adding.email} />
          <input aria-label="New person's role" className={field} maxLength={120} onChange={e => setAdding({...adding, role: e.target.value})} placeholder="Role (optional)" value={adding.role} />
          <button
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[#46674d] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#385840] disabled:opacity-40"
            disabled={!adding.name.trim() || busy === 'add'}
            type="submit">
            {busy === 'add' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />} Add
          </button>
        </div>
      </form>

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700" role="alert">
          {error}
        </p>
      )}

      {hidden.length > 0 && (
        <div>
          <button className="text-[12px] font-semibold text-slate-500 hover:text-slate-800" onClick={() => setShowHidden(v => !v)} type="button">
            {showHidden ? 'Hide' : 'Show'} hidden ({hidden.length})
          </button>
          {showHidden && (
            <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {hidden.map(p => (
                <li className="flex items-center gap-2.5 px-3 py-2" key={p._id}>
                  {avatar(p, true)}
                  <span className="min-w-0 flex-1 truncate text-[13px] text-slate-500">{p.name}</span>
                  <button
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold text-[#46674d] hover:bg-[#eef4e7] disabled:opacity-40"
                    disabled={!!busy}
                    onClick={() => void attempt(p._id, () => staffApi.update(p._id, {hidden: false}))}
                    type="button">
                    <Eye className="h-3.5 w-3.5" /> Show again
                  </button>
                  {!p.sectionId && (
                    <button aria-label={`Delete ${p.name} for good`} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" disabled={!!busy} onClick={() => deleteHidden(p)} title="Delete for good" type="button">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** The list editor in its own small window (opened from "Assigned to" in a task). */
export const StaffListWindow = ({onClose, onPicked}: {onClose: () => void; onPicked?: (id: string) => void}) => (
  <ListWindow icon={<Users className="h-4 w-4" />} onClose={onClose} subtitle="The people you can hand tasks to. Changes apply everywhere." title="Assigned to list">
    <StaffListEditor onPicked={onPicked} />
  </ListWindow>
);
