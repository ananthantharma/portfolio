'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one header on the page */
import {Cake, Camera, ImageOff, ImagePlus, Linkedin, Mail, MessagesSquare, Phone} from 'lucide-react';
import React, {useRef} from 'react';

import {useMenu} from '../shell/Menu';
import styles from './page.module.css';
import {ChipMenu, InlineField, PageSearch} from './parts';
import {initials, PersonInfo, RELATIONSHIPS} from './vendorApi';

/** Days until the next birthday (0 = today). Only the month and the day matter. */
export function daysToBirthday(value?: string | null) {
  if (!value) return null;
  const born = new Date(value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const next = new Date(today.getFullYear(), born.getUTCMonth(), born.getUTCDate());
  if (next < today) next.setFullYear(next.getFullYear() + 1);
  return Math.round((next.getTime() - today.getTime()) / 86400000);
}

interface Props {
  /** It is time to talk again */
  isDue: boolean;
  name: string;
  onDue: () => void;
  onEnter: () => void;
  onPhoto: (file: File) => void;
  onQuery: (q: string) => void;
  onSave: (fields: Partial<PersonInfo>) => void;
  person: PersonInfo;
  query: string;
}

/** Who someone is, and the ways to reach them. */
export default function PersonHeader({isDue, name, onDue, onEnter, onPhoto, onQuery, onSave, person, query}: Props) {
  const file = useRef<HTMLInputElement>(null);
  const {menu, open} = useMenu();
  const birthday = daysToBirthday(person.birthday);
  const choose = () => file.current?.click();
  return (
    <header className={styles.head}>
      <button
        aria-haspopup={person.photo ? 'menu' : undefined}
        aria-label={person.photo ? `Change ${name}’s photo` : `Add a photo of ${name}`}
        className={styles.photo}
        data-tip={person.photo ? 'Change the photo' : 'Choose a photo, or paste one on this page'}
        onClick={e =>
          person.photo
            ? open(
                e,
                [
                  {Icon: ImagePlus, label: 'Choose another photo', onSelect: choose},
                  {danger: true, Icon: ImageOff, label: 'Remove the photo', onSelect: () => onSave({photo: ''})},
                ],
                'Photo',
              )
            : choose()
        }
        type="button">
        {person.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="" src={person.photo} />
        ) : (
          initials(name)
        )}
        <span>
          <Camera />
        </span>
      </button>
      <input
        accept="image/*"
        hidden
        onChange={e => {
          const chosen = e.target.files?.[0];
          if (chosen) onPhoto(chosen);
          e.target.value = '';
        }}
        ref={file}
        type="file"
      />
      <div className={styles.who}>
        <div className={styles.names}>
          <h1>{name}</h1>
          <ChipMenu
            empty="How you know them"
            label="Relationship"
            onChange={relationship => onSave({relationship: relationship === 'None' ? '' : relationship})}
            options={person.relationship ? [...RELATIONSHIPS, 'None'] : RELATIONSHIPS}
            value={person.relationship as (typeof RELATIONSHIPS)[number]}
          />
        </div>
        <div className={styles.role}>
          <InlineField label="Role" maxLength={120} onSave={title => onSave({title})} placeholder="Add role" value={person.title} />
          <span aria-hidden="true">·</span>
          <InlineField label="Company or team" maxLength={120} onSave={company => onSave({company})} placeholder="Add company or team" value={person.company} />
        </div>
        <div className={styles.reach}>
          {person.email && (
            <a className={styles.link} data-tip={person.email} href={`mailto:${person.email}`}>
              <Mail /> Email
            </a>
          )}
          {person.phone && (
            <a className={styles.link} data-tip={person.phone} href={`tel:${person.phone.replace(/[^\d+]/g, '')}`}>
              <Phone /> Call
            </a>
          )}
          {person.linkedin && (
            <a className={styles.link} href={person.linkedin} rel="noopener noreferrer" target="_blank">
              <Linkedin /> LinkedIn
            </a>
          )}
          {isDue && (
            <button className={styles.chip} data-look="warn" onClick={onDue} type="button">
              <MessagesSquare /> Time to check in
            </button>
          )}
          {birthday !== null && birthday <= 14 && (
            <span className={styles.chip} data-look="info">
              <Cake /> {birthday === 0 ? 'Birthday today' : `Birthday in ${birthday} day${birthday === 1 ? '' : 's'}`}
            </span>
          )}
        </div>
      </div>
      <PageSearch hint="Notes, tasks, documents and more" label="Search this page" onEnter={onEnter} onQuery={onQuery} query={query} />
      {menu}
    </header>
  );
}
