'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, open one at a time */
import {Eye, EyeOff, Pencil, Plus, Trash2, Users} from 'lucide-react';
import React, {useState} from 'react';

import {askFirst} from '../Notes/shell/feedback';
import ui from '../Notes/shell/ui.module.css';
import Window from '../Notes/shell/Window';
import {Decide, editKeys, ListBones, Problem, RowButton, useAttempt} from './ListEditors';
import styles from './ListEditors.module.css';
import {initialsOf, staffApi, StaffMember, useStaffList} from './TaskExtras';

type Draft = {email: string; name: string; role: string};
const EMPTY: Draft = {email: '', name: '', role: ''};
const clean = ({email, name, role}: Draft) => ({email: email.trim(), name: name.trim(), role: role.trim()});
const KEEPS = 'Tasks already assigned to them keep their name.';

/** Name, email and role, side by side. */
function PersonFields({autoFocus, draft, labels, onChange, onKeyDown}: {autoFocus?: boolean; draft: Draft; labels: Draft; onChange: (draft: Draft) => void; onKeyDown?: (e: React.KeyboardEvent) => void}) {
  return (
    <>
      <input aria-label={labels.name} autoComplete="off" autoFocus={autoFocus} className={ui.field} maxLength={120} onChange={e => onChange({...draft, name: e.target.value})} onKeyDown={onKeyDown} placeholder="Name" value={draft.name} />
      <input aria-label={labels.email} autoComplete="off" className={ui.field} maxLength={200} onChange={e => onChange({...draft, email: e.target.value})} onKeyDown={onKeyDown} placeholder="Email (optional)" type="email" value={draft.email} />
      <input aria-label={labels.role} autoComplete="off" className={ui.field} maxLength={120} onChange={e => onChange({...draft, role: e.target.value})} onKeyDown={onKeyDown} placeholder="Role (optional)" value={draft.role} />
    </>
  );
}

/**
 * The people you hand work to: add them, change their name, email and role, and remove them. People
 * with a page in a People notebook stay in step with it (renaming them here renames the page), and
 * removing them hides them, since their page would add them straight back.
 */
export function StaffListEditor({onPicked}: {onPicked?: (id: string) => void}) {
  const staff = useStaffList();
  const {attempt, busy, error, setError} = useAttempt();
  const [adding, setAdding] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<({id: string} & Draft) | null>(null);
  const [isHiddenShown, setIsHiddenShown] = useState(false);

  const shown = (staff || []).filter(p => !p.hidden);
  const hidden = (staff || []).filter(p => p.hidden);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding.name.trim() || busy) return;
    let id = '';
    const isAdded = await attempt('add', async () => {
      id = (await staffApi.add(clean(adding)))._id;
    });
    if (!isAdded) return;
    setAdding(EMPTY);
    onPicked?.(id);
  };
  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return setError('Add a name.');
    if (await attempt(editing.id, () => staffApi.update(editing.id, clean(editing)))) setEditing(null);
  };
  const remove = async (p: StaffMember, isForGood = false) => {
    const question = isForGood
      ? {body: KEEPS, confirmLabel: 'Delete', title: `Delete ${p.name} for good?`}
      : p.sectionId
        ? {body: 'Their page in your People notebook stays. You can show them again from “Show hidden” under this list.', confirmLabel: 'Remove', title: `Remove ${p.name} from the list?`}
        : {body: KEEPS, confirmLabel: 'Delete', title: `Delete ${p.name} from the list?`};
    if (await askFirst({...question, danger: true})) void attempt(p._id, () => staffApi.remove(p._id));
  };

  return (
    <div className={styles.editor}>
      {staff === null ? (
        <ListBones />
      ) : !shown.length ? (
        <p className={styles.empty}>No one yet. Add the people you hand work to below.</p>
      ) : (
        <ul className={styles.list}>
          {shown.map(p =>
            editing?.id === p._id ? (
              <li className={styles.edit} key={p._id}>
                <div className={styles.fields}>
                  <PersonFields
                    autoFocus
                    draft={editing}
                    labels={{email: 'Email', name: 'Name', role: 'Role'}}
                    onChange={draft => setEditing({...editing, ...draft})}
                    onKeyDown={editKeys(
                      () => void saveEdit(),
                      () => setEditing(null),
                    )}
                  />
                </div>
                <small>{p.sectionId ? 'Also updates their person page, and tasks already assigned to them.' : 'Tasks already assigned to them get the new name.'}</small>
                <Decide disabled={busy === p._id || !editing.name.trim()} onCancel={() => setEditing(null)} onConfirm={() => void saveEdit()} />
              </li>
            ) : (
              <li key={p._id}>
                <i aria-hidden className={styles.face}>
                  {initialsOf(p.name)}
                </i>
                <span>
                  <b>{p.name}</b>
                  {(p.role || p.email) && <small>{[p.role, p.email].filter(Boolean).join(' · ')}</small>}
                </span>
                {p.sectionId && (
                  <em className={styles.badge} data-tip="Has a page in your People notebook">
                    Person page
                  </em>
                )}
                <RowButton
                  Icon={Pencil}
                  disabled={!!busy}
                  label={`Edit ${p.name}`}
                  onClick={() => {
                    setError(null);
                    setEditing({email: p.email || '', id: p._id, name: p.name, role: p.role || ''});
                  }}
                  tip="Edit name, email or role"
                />
                <RowButton Icon={Trash2} danger disabled={!!busy} label={`Remove ${p.name}`} onClick={() => void remove(p)} tip={p.sectionId ? 'Remove from the list. Their page stays.' : 'Delete from the list'} />
              </li>
            ),
          )}
          {isHiddenShown &&
            hidden.map(p => (
              <li className={styles.isHidden} key={p._id}>
                <i aria-hidden className={styles.face}>
                  {initialsOf(p.name)}
                </i>
                <span>
                  <b>{p.name}</b>
                </span>
                <button className={ui.btn} disabled={!!busy} onClick={() => void attempt(p._id, () => staffApi.update(p._id, {hidden: false}))} type="button">
                  <Eye />
                  Show again
                </button>
                {!p.sectionId && <RowButton Icon={Trash2} danger disabled={!!busy} label={`Delete ${p.name} for good`} onClick={() => void remove(p, true)} tip="Delete for good" />}
              </li>
            ))}
        </ul>
      )}
      {hidden.length > 0 && (
        <button className={`${ui.btn} ${styles.more}`} onClick={() => setIsHiddenShown(now => !now)} type="button">
          {isHiddenShown ? <EyeOff /> : <Eye />}
          {isHiddenShown ? 'Hide' : 'Show'} hidden ({hidden.length})
        </button>
      )}
      <Problem>{error}</Problem>
      <form className={styles.add} onSubmit={add}>
        <div className={styles.people}>
          <PersonFields draft={adding} labels={{email: 'New person’s email', name: 'New person’s name', role: 'New person’s role'}} onChange={setAdding} />
          <button className={`${ui.btn} ${ui.primary}`} disabled={!adding.name.trim() || busy === 'add'} type="submit">
            <Plus />
            Add
          </button>
        </div>
      </form>
    </div>
  );
}

/** The list in a window of its own (opened from "Assigned to" in a task). */
export function StaffListWindow({onClose, onPicked}: {onClose: () => void; onPicked?: (id: string) => void}) {
  return (
    <Window Icon={Users} label="Assigned to list" onClose={onClose} subtitle="The people you can hand tasks to. Changes apply everywhere." title="People" width="560px">
      <StaffListEditor onPicked={onPicked} />
    </Window>
  );
}
