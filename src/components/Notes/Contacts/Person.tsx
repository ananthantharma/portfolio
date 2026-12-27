'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the row itself is memoized */
import {Mail, Pencil, Phone} from 'lucide-react';
import React, {memo} from 'react';

import {timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './Contacts.module.css';
import {callTo} from './Details';
import {Face, Logo, Marked} from './parts';
import type {Contact} from './people';

export interface PersonActions {
  edit: (id: string) => void;
  show: (id: string) => void;
}
interface Props {
  contact: Contact;
  isOn: boolean;
  /** Shown in front of the first name with that letter */
  letter?: string;
  logo?: string;
  on: PersonActions;
  query: string;
  /** Says when it was changed in place of the phone number */
  showsWhen: boolean;
  /** Several companies are listed: say which one it is */
  showsCompany: boolean;
}

/** One line of the list. */
const Person = memo(function Person({contact: c, isOn, letter, logo, on, query, showsCompany, showsWhen}: Props) {
  return (
    <li data-id={c._id} data-letter={letter} data-on={isOn}>
      <Face contact={c} />
      <span className={styles.name}>
        <button aria-pressed={isOn} data-main data-name onClick={() => on.show(c._id)} type="button">
          <Marked query={query} text={c.name} />
        </button>
        {showsCompany && c.type === 'Internal' && <i data-tip="Internal" />}
      </span>
      <span className={styles.about}>{[c.position, c.department].filter(Boolean).join(' · ')}</span>
      {showsCompany && (
        <span className={styles.company}>
          <Logo image={logo || c.image} name={c.company} size={16} />
          <span>
            <Marked query={query} text={c.company} />
          </span>
        </span>
      )}
      <span className={styles.email}>
        <Marked query={query} text={c.email || ''} />
      </span>
      <span className={styles.phone}>{showsWhen ? timeAgo(c.updatedAt) : <Marked query={query} text={c.phone || ''} />}</span>
      <span className={styles.acts}>
        {c.email && (
          <a aria-label={`Email ${c.name}`} className={ui.iconBtn} data-tip={c.email} href={`mailto:${c.email}`}>
            <Mail />
          </a>
        )}
        {c.phone && (
          <a aria-label={`Call ${c.name}`} className={ui.iconBtn} data-tip={c.phone} href={callTo(c.phone)}>
            <Phone />
          </a>
        )}
        <button aria-label={`Edit ${c.name}`} className={ui.iconBtn} data-tip="Edit" onClick={() => on.edit(c._id)} type="button">
          <Pencil />
        </button>
      </span>
    </li>
  );
});

export default Person;
