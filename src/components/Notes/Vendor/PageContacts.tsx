'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, drawn again when they change */
import {Copy, Mail, MoreHorizontal, NotebookPen, Phone, Plus, UserMinus, UserPlus} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';

import {copyToClipboard} from '../../Tasks/TaskExtras';
import ContactFormWindow from '../Contacts/ContactFormWindow';
import {Face} from '../Contacts/parts';
import type {ContactDraft} from '../Contacts/people';
import {saveContact} from '../Contacts/useContacts';
import {notify} from '../shell/feedback';
import {unsavedAt} from '../shell/inPlace';
import {MenuEntry, useMenu} from '../shell/Menu';
import Picker, {Choice} from '../shell/Picker';
import ui from '../shell/ui.module.css';
import InlineNote from './InlineNote';
import styles from './page.module.css';
import {InlineField, ListBar, notSaved, useFold} from './parts';
import type {ProfileStore} from './useProfile';
import {VendorContact, VendorKeyContact, VendorProfile} from './vendorApi';

/** People at the vendor, people on your side, or everyone involved in a project. */
type Side = 'internal' | 'project' | 'vendor';

const COPY: Record<Side, {empty: (name: string) => string; field: 'internalContacts' | 'keyContacts'; formTitle: (name: string) => string; make: (name: string) => string; near?: (name: string) => string; title: string}> = {
  internal: {
    empty: name => `Add the people on your side who work with ${name}, like the contract owner, technical lead, or approver.`,
    field: 'internalContacts',
    formTitle: () => 'New internal contact',
    make: () => 'Create a new internal contact',
    near: () => 'On your side',
    title: 'Internal contacts',
  },
  project: {
    empty: name => `Add the people involved in ${name}. They stay linked to your Contacts.`,
    field: 'keyContacts',
    formTitle: name => `New contact for ${name}`,
    make: () => 'Create a new contact',
    title: 'Project contacts',
  },
  vendor: {
    empty: name => `Add the people you work with at ${name}. They stay linked to your Contacts.`,
    field: 'keyContacts',
    formTitle: name => `New contact at ${name}`,
    make: name => `Create a new contact at ${name}`,
    near: name => `At ${name}`,
    title: 'Key contacts',
  },
};

/** "Acme" matches contacts at "Acme Cloud Inc." and the other way round. */
function worksAt(contact: VendorContact, name: string) {
  const a = contact.company?.trim().toLowerCase();
  const b = name.trim().toLowerCase();
  return !!a && !!b && (a.includes(b) || b.includes(a));
}

interface ListProps {
  /** Everyone in Contacts; null while they are on their way */
  all: VendorContact[] | null;
  canFold: boolean;
  name: string;
  onMade: (contact: VendorContact) => void;
  people: VendorKeyContact[];
  sectionId: string;
  side: Side;
  store: ProfileStore;
}

function PeopleList({all, canFold, name, onMade, people, sectionId, side, store}: ListProps) {
  const {empty, field, formTitle, make, near, title} = COPY[side];
  const fold = useFold(`VENDOR_CARD_COLLAPSED_${side}`);
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [isMaking, setIsMaking] = useState(false);
  const noteOn = (id: string) => `${field} ${sectionId} ${id}`;
  // Notes about several people can be open at once
  const [writing, setWriting] = useState(() => people.map(kc => kc.contactId._id).filter(id => unsavedAt(noteOn(id))));
  const write = (id: string, is: boolean) => setWriting(now => [...now.filter(each => each !== id), ...(is ? [id] : [])]);
  const {menu, open} = useMenu();

  const {choices, nearby} = useMemo(() => {
    const here = new Set(people.map(kc => kc.contactId._id));
    const left = (all || []).filter(c => !here.has(c._id));
    // Who most likely belongs here comes first
    const isNear = (c: VendorContact) => (side === 'vendor' ? worksAt(c, name) : side === 'internal' && c.type === 'Internal');
    const group = (list: VendorContact[], label?: string): Choice[] =>
      list.map(c => ({detail: [c.position, c.company].filter(Boolean).join(' · '), face: <Face contact={{name: c.name}} size={26} />, group: label, id: c._id, label: c.name, words: `${c.email || ''} ${c.department || ''}`}));
    const first = left.filter(isNear);
    return {choices: all && [...group(first, near?.(name)), ...group(left.filter(c => !isNear(c)), first.length ? 'Everyone else' : undefined)], nearby: first.length};
  }, [all, name, near, people, side]);

  const change = (id: string, fields: {note?: string; role?: string}) => store.change(field, id, fields);
  const add = (contact: VendorContact) => store.add(field, {contactId: contact, note: '', role: ''}).catch(notSaved);
  /** Someone new goes to Contacts and to this page. */
  const create = async (draft: Partial<ContactDraft>) => {
    const contact = (await saveContact(null, draft)) as VendorContact;
    onMade(contact);
    setIsMaking(false);
    await add(contact);
  };
  // Someone new on your side most likely works where the others do
  const start = useMemo(() => {
    if (side !== 'internal') return {company: side === 'vendor' ? name : '', type: 'External' as const};
    const tally = new Map<string, number>();
    for (const c of all || []) if (c.type === 'Internal' && c.company) tally.set(c.company, (tally.get(c.company) || 0) + 1);
    return {company: [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] || '', type: 'Internal' as const};
  }, [all, name, side]);

  const copy = (text: string, what: string) => void copyToClipboard(text).then(() => notify(`${what} copied`));
  const more = (kc: VendorKeyContact): MenuEntry[] => {
    const {_id, email, name: who, phone} = kc.contactId;
    return [
      {Icon: NotebookPen, label: kc.note ? 'Edit note' : 'Add a note', onSelect: () => write(_id, true)},
      !!email && {Icon: Copy, label: 'Copy email address', onSelect: () => copy(email, 'Email address')},
      !!phone && {Icon: Copy, label: 'Copy phone number', onSelect: () => copy(phone, 'Phone number')},
      {kind: 'separator'},
      {danger: true, Icon: UserMinus, label: `Remove from this ${side === 'project' ? 'project' : 'vendor'}`, onSelect: () => store.takeOut(field, kc, `${who} removed from here, but still in Contacts`)},
    ];
  };

  return (
    <section aria-label={title} className={styles.part}>
      <ListBar count={people.length} fold={canFold ? fold : undefined} title={title}>
        <button aria-expanded={!!picker} aria-haspopup="dialog" className={`${ui.btn} ${ui.outline}`} onClick={e => setPicker(picker ? null : e.currentTarget)} type="button">
          <Plus /> Add from Contacts
        </button>
      </ListBar>
      {!(canFold && fold.isFolded) && (
        <>
          {!people.length ? (
            <p className={styles.empty}>{empty(name)}</p>
          ) : (
            <ul className={styles.items}>
              {people.map(kc => {
                const {_id, department, email, name: who, phone, position} = kc.contactId;
                return (
                  <li className={styles.item} id={`contact-${_id}`} key={_id} onContextMenu={e => open(e, more(kc), `More for ${who}`)}>
                    <div className={styles.line}>
                      <Face contact={{name: who}} size={26} />
                      <div className={styles.title}>
                        <strong>{who}</strong>
                        <InlineField className={styles.duty} label={`Role of ${who}`} maxLength={60} onSave={role => change(_id, {role}).catch(notSaved)} placeholder={position || 'Add a role'} value={kc.role || ''} />
                        {side === 'internal' && department && <small className={styles.wide}>{department}</small>}
                      </div>
                      <div className={styles.reachBy}>
                        {email && (
                          <a aria-label={`Email ${who}: ${email}`} href={`mailto:${email}`}>
                            <Mail />
                            <span>{email}</span>
                          </a>
                        )}
                        {phone && (
                          <a aria-label={`Call ${who}: ${phone}`} href={`tel:${phone.replace(/[^\d+#*,]/g, '')}`}>
                            <Phone />
                            <span>{phone}</span>
                          </a>
                        )}
                        {!email && !phone && <span className={styles.wide}>No email or phone in Contacts yet</span>}
                      </div>
                      <div className={styles.tools}>
                        <button aria-haspopup="menu" aria-label={`More for ${who}`} className={ui.iconBtn} onClick={e => open(e, more(kc), `More for ${who}`, 'end')} type="button">
                          <MoreHorizontal />
                        </button>
                      </div>
                    </div>
                    {(kc.note || writing.includes(_id)) && (
                      <div className={styles.under} data-wide="true">
                        <InlineNote
                          id={noteOn(_id)}
                          isWriting={writing.includes(_id)}
                          label={`Note about ${who}`}
                          maxLength={2000}
                          onSave={note => change(_id, {note})}
                          onWriting={is => write(_id, is)}
                          placeholder={side === 'project' ? `What ${who.split(' ')[0]} does on this project, decisions, follow-ups…` : `Notes about ${who.split(' ')[0]}…`}
                          value={kc.note || ''}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {side === 'vendor' && nearby > 0 && (
            <p className={styles.offer}>
              {nearby} {nearby === 1 ? 'person' : 'people'} in your Contacts {nearby === 1 ? 'works' : 'work'} at {name}
              <button aria-expanded={!!picker} aria-haspopup="dialog" className={styles.link} onClick={e => setPicker(picker ? null : e.currentTarget)} type="button">
                Review
              </button>
            </p>
          )}
        </>
      )}
      {menu}
      {picker && (
        <Picker
          align="end"
          anchor={picker}
          choices={choices}
          empty="All your contacts are already added."
          footer={
            <button
              onClick={() => {
                setPicker(null);
                setIsMaking(true);
              }}
              type="button">
              <UserPlus /> {make(name)}
            </button>
          }
          label="Add from Contacts"
          onClose={() => setPicker(null)}
          onPick={id => {
            const contact = all?.find(c => c._id === id);
            if (contact) void add(contact);
          }}
          placeholder="Search by name, company, or email"
          staysOpen
        />
      )}
      {isMaking && (
        <ContactFormWindow
          companies={[...new Set((all || []).map(c => c.company).filter(Boolean))].sort((a, b) => a.localeCompare(b))}
          onClose={() => setIsMaking(false)}
          onSave={create}
          start={start}
          title={formTitle(name)}
        />
      )}
    </section>
  );
}

/** Who you work with here. Names, email and phone come from Contacts; the role and the note belong to this page. */
export default function PageContacts({isVendor, name, profile, sectionId, store}: {isVendor: boolean; name: string; profile: VendorProfile; sectionId: string; store: ProfileStore}) {
  const [all, setAll] = useState<VendorContact[] | null>(null);
  useEffect(() => {
    let isGone = false;
    fetch('/api/contacts?lite=1')
      .then(res => res.json())
      .then(json => !isGone && setAll(Array.isArray(json.data) ? json.data : []))
      .catch(() => !isGone && setAll([]));
    return () => {
      isGone = true;
    };
  }, []);
  const shared = {all, canFold: isVendor, name, onMade: (c: VendorContact) => setAll(now => [...(now || []), c]), sectionId, store};
  return isVendor ? (
    <>
      <PeopleList {...shared} people={profile.keyContacts} side="vendor" />
      <PeopleList {...shared} people={profile.internalContacts || []} side="internal" />
    </>
  ) : (
    <PeopleList {...shared} people={profile.keyContacts} side="project" />
  );
}
