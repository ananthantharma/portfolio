'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one line, and a short list in a window */
import {UserPlus} from 'lucide-react';
import React, {useState} from 'react';

import {server} from '@/lib/notes/server';
import {INoteSection} from '@/models/NoteSection';

import {reloadStaffList, StaffMember, useStaffList} from '../../Tasks/TaskExtras';
import {Face} from '../Contacts/parts';
import ui from '../shell/ui.module.css';
import FormWindow from './FormWindow';
import styles from './page.module.css';

const HIDDEN = 'PEOPLE_IMPORT_HIDDEN';
const hiddenIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN) || '[]');
  } catch {
    return [];
  }
};
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

interface Props {
  categoryId: string;
  existingNames: string[];
  onAdded: (sections: INoteSection[]) => void;
}

function Choose({categoryId, onAdded, onClose, who}: Omit<Props, 'existingNames'> & {onClose: () => void; who: StaffMember[]}) {
  const [left, setLeft] = useState<Set<string>>(new Set());
  const chosen = who.filter(person => !left.has(person._id));
  const submit = async () => {
    const added: INoteSection[] = [];
    try {
      for (const person of chosen) added.push(await server.post<INoteSection>('/api/notes/sections', {categoryId, name: person.name.slice(0, 60)}));
    } catch {
      throw new Error(added.length ? 'Some of them couldn’t be added. Try again.' : 'They couldn’t be added. Try again.');
    } finally {
      // The list of people links each new page to its person by name, so their tasks follow
      if (added.length) {
        onAdded(added);
        await reloadStaffList();
      }
    }
  };
  return (
    <FormWindow isChanged={false} isDisabled={!chosen.length} onClose={onClose} onSubmit={submit} submitLabel={`Add ${people(chosen.length)}`} subtitle="Each gets a page. Tasks assigned to them show there." title="Add people" what="people" width="400px">
      <ul className={styles.choices}>
        {who.map(person => (
          <li key={person._id}>
            <label>
              <input
                checked={!left.has(person._id)}
                onChange={e => {
                  const next = new Set(left);
                  if (e.target.checked) next.delete(person._id);
                  else next.add(person._id);
                  setLeft(next);
                }}
                type="checkbox"
              />
              <Face contact={{name: person.name}} size={26} />
              <span>{person.name}</span>
              {person.role && <small>{person.role}</small>}
            </label>
          </li>
        ))}
      </ul>
    </FormWindow>
  );
}

/** On a People notebook: gives the people you assign work to a page of their own, in one go. */
export default function PeopleImport({categoryId, existingNames, onAdded}: Props) {
  const staff = useStaffList();
  const [hidden, setHidden] = useState(hiddenIds);
  const [isOpen, setIsOpen] = useState(false);
  const taken = new Set(existingNames.map(name => name.trim().toLowerCase()));
  const who = (staff || []).filter(person => !person.sectionId && !hidden.includes(person._id) && !taken.has(person.name.trim().toLowerCase()));
  if (!who.length) return null;
  const hide = () => {
    const next = [...hidden, ...who.map(person => person._id)];
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN, JSON.stringify(next));
    } catch {
      // storage unavailable: it is back the next time
    }
  };
  return (
    <section aria-label="People without a page" className={styles.invite}>
      <UserPlus />
      <p>{who.length === 1 ? '1 person you assign work to doesn’t have a page yet' : `${who.length} people you assign work to don’t have a page yet`}</p>
      <button className={ui.btn} onClick={hide} type="button">
        Not now
      </button>
      <button className={`${ui.btn} ${ui.outline}`} onClick={() => setIsOpen(true)} type="button">
        Choose people
      </button>
      {isOpen && <Choose categoryId={categoryId} onAdded={onAdded} onClose={() => setIsOpen(false)} who={who} />}
    </section>
  );
}
