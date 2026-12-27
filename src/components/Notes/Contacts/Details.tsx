'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one person */
import {Copy, Mail, Pencil, Phone, Trash2, X} from 'lucide-react';
import React from 'react';

import {notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './Contacts.module.css';
import {Face, Logo} from './parts';
import {companyKey,type Contact} from './people';

const SOME = 8;
export const callTo = (phone: string) => `tel:${phone.replace(/[^\d+*#,;]/g, '')}`;

interface Props {
  contact: Contact;
  /** Everyone else at the same company */
  colleagues: Contact[];
  logo?: string;
  onClose: () => void;
  onCompany: (key: string) => void;
  onDelete: () => void;
  onEdit: () => void;
  onShow: (id: string) => void;
}

/** One person: how to reach them, what was noted, who works with them. */
export default function Details({colleagues, contact, logo, onClose, onCompany, onDelete, onEdit, onShow}: Props) {
  const copy = (text: string, what: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => notify(`${what} copied`))
      .catch(() => notify('It couldn’t be copied.', {tone: 'error'}));
  return (
    <aside aria-label="Contact details" className={lib.pane}>
      <header>
        <span className={lib.gap} />
        <button className={ui.btn} data-tip-keys="E" onClick={onEdit} type="button">
          <Pencil /> Edit
        </button>
        <button aria-label="Delete" className={ui.iconBtn} data-tip="Delete" onClick={onDelete} type="button">
          <Trash2 />
        </button>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={styles.details}>
        <div className={styles.who}>
          <Face contact={contact} size={64} />
          <div>
            <h4>{contact.name}</h4>
            {contact.position && <p>{contact.position}</p>}
            <button data-tip="Show everyone there" onClick={() => onCompany(companyKey(contact.company))} type="button">
              <Logo image={logo || contact.image} name={contact.company} size={18} />
              <span>{contact.company}</span>
            </button>
          </div>
        </div>
        {(contact.email || contact.phone) && (
          <div className={styles.reach}>
            {contact.email && (
              <a className={`${ui.btn} ${ui.outline}`} href={`mailto:${contact.email}`}>
                <Mail /> Email
              </a>
            )}
            {contact.phone && (
              <a className={`${ui.btn} ${ui.outline}`} href={callTo(contact.phone)}>
                <Phone /> Call
              </a>
            )}
          </div>
        )}
        <dl>
          {contact.email && (
            <div>
              <dt>Email</dt>
              <dd>{contact.email}</dd>
              <button aria-label="Copy email" className={ui.iconBtn} data-tip="Copy" onClick={() => void copy(contact.email || '', 'Email')} type="button">
                <Copy />
              </button>
            </div>
          )}
          {contact.phone && (
            <div>
              <dt>Phone</dt>
              <dd>{contact.phone}</dd>
              <button aria-label="Copy phone" className={ui.iconBtn} data-tip="Copy" onClick={() => void copy(contact.phone || '', 'Phone number')} type="button">
                <Copy />
              </button>
            </div>
          )}
          {contact.department && (
            <div>
              <dt>Department</dt>
              <dd>{contact.department}</dd>
            </div>
          )}
          <div>
            <dt>Type</dt>
            <dd>{contact.type === 'Internal' ? 'Internal' : 'External'}</dd>
          </div>
        </dl>
        {contact.notes ? (
          <section>
            <h5>Notes</h5>
            <p className={styles.notes}>{contact.notes}</p>
          </section>
        ) : (
          <button className={`${ui.btn} ${styles.start}`} onClick={onEdit} type="button">
            <Pencil /> Add {!contact.email && !contact.phone ? 'an email, a phone number or a note' : 'a note'}
          </button>
        )}
        {colleagues.length > 0 && (
          <section>
            <h5>Also at {contact.company}</h5>
            {colleagues.slice(0, SOME).map(c => (
              <button className={styles.mate} key={c._id} onClick={() => onShow(c._id)} type="button">
                <Face contact={c} size={24} />
                <span>{c.name}</span>
                {c.position && <small>{c.position}</small>}
              </button>
            ))}
            {colleagues.length > SOME && (
              <button className={styles.mate} onClick={() => onCompany(companyKey(contact.company))} type="button">
                <span>{colleagues.length - SOME} more</span>
              </button>
            )}
          </section>
        )}
        {contact.updatedAt && <p className={styles.changed}>Changed {shortDate(contact.updatedAt)}</p>}
      </div>
    </aside>
  );
}
