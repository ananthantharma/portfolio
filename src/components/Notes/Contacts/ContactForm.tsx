'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {Camera, Trash2, X} from 'lucide-react';
import React, {forwardRef, useEffect, useId, useImperativeHandle, useRef, useState} from 'react';

import {CONTACT_DEPARTMENTS, CONTACT_POSITIONS} from '@/lib/contact-constants';

import {askFirst} from '../shell/feedback';
import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './Contacts.module.css';
import {Face, Logo} from './parts';
import {type ContactDraft, toHeadshot} from './people';

const TYPES = [
  {id: 'Internal' as const, label: 'Internal'},
  {id: 'External' as const, label: 'External'},
];

export interface FormHandle {
  /** Asks first when something would be lost */
  leave: () => Promise<boolean>;
  /** A pasted or dropped picture becomes the headshot */
  takePicture: (file: File) => void;
}
interface Props {
  className?: string;
  /** Offered while typing the company */
  companies: string[];
  heading: string;
  /** It was filled in by something else: worth saving, and worth a look first */
  isFilled?: boolean;
  isNew: boolean;
  onClose: () => void;
  onDelete?: () => void;
  /** Of someone who is saved already, only what was changed. Throws with what went wrong; the form stays open then */
  onSave: (fields: Partial<ContactDraft>) => Promise<unknown>;
  start: ContactDraft;
}

/** The form for a new contact, or to change one. */
const ContactForm = forwardRef<FormHandle, Props>(function ContactForm({className = '', companies, heading, isFilled = false, isNew, onClose, onDelete, onSave, start}, ref) {
  const [draft, setDraft] = useState(start);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isTold, setIsTold] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const listId = useId();
  const isTouch = useMedia('(pointer: coarse)');
  const name = useRef<HTMLInputElement>(null);
  const company = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const change = (with_: Partial<ContactDraft>) => setDraft(d => ({...d, ...with_}));

  useEffect(() => {
    if (!isTouch) name.current?.focus({preventScroll: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  const leave = async () => {
    if (isSaving) return false;
    const isChanged = isFilled || JSON.stringify(draft) !== JSON.stringify(start);
    const isSure = !isChanged || (await askFirst({body: isNew ? 'It isn’t saved yet.' : 'What you changed here isn’t saved.', confirmLabel: isNew ? 'Discard it' : 'Discard the changes', danger: true, title: isNew ? 'Leave the new contact?' : 'Leave without saving?'}));
    if (isSure) onClose();
    return isSure;
  };
  const takePicture = async (file?: File) => {
    if (!file) return;
    try {
      change({photo: await toHeadshot(file)});
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That picture can’t be read.');
    }
  };
  useImperativeHandle(ref, () => ({leave, takePicture: file => void takePicture(file)}));

  const missing = {company: !draft.company.trim(), name: !draft.name.trim()};
  const submit = async () => {
    if (isSaving) return;
    if (missing.name || missing.company) {
      setIsTold(true);
      return (missing.name ? name : company).current?.focus();
    }
    setIsSaving(true);
    setError(null);
    try {
      const {company: at, email, image, name: called, phone} = draft;
      const ready = {...draft, company: at.trim(), email: email.trim(), image: image.trim().replace(/^https?:\/\/(www\.)?([^/]+)\/?$/i, '$2'), name: called.trim(), phone: phone.trim()};
      // The rest may have been changed somewhere else since
      const changed = Object.entries(ready).filter(([key]) => isNew || draft[key as keyof ContactDraft] !== start[key as keyof ContactDraft]);
      if (!changed.length) return onClose();
      await onSave(Object.fromEntries(changed));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.');
      setIsSaving(false);
    }
  };
  const label = (text: string, isMissing = false) => (
    <span>
      {text}
      {isTold && isMissing && <small className={styles.needed}>Needed</small>}
    </span>
  );
  const hasPicture = draft.image.startsWith('data:');

  return (
    <form
      aria-label={heading}
      className={`${lib.pane} ${className}`}
      data-over={isOver}
      noValidate
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setIsOver(true);
      }}
      onDrop={e => {
        setIsOver(false);
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        e.stopPropagation();
        void takePicture(file);
      }}
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        void submit();
      }}
      onSubmit={e => {
        e.preventDefault();
        e.stopPropagation();
        void submit();
      }}>
      <header>
        <h3>{heading}</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" onClick={() => void leave()} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        {isFilled && <p className={styles.hint}>AI filled this in. Check it before you save.</p>}
        <div className={styles.picture}>
          <button aria-label={draft.photo ? 'Choose another picture' : 'Choose a picture'} className={styles.pick} data-tip="Choose a picture" onClick={() => picker.current?.click()} type="button">
            <Face contact={draft} size={56} />
            <i>
              <Camera />
            </i>
          </button>
          <p>{isTouch ? 'A picture makes them easier to find.' : 'Paste or drop a picture here, or click to choose one.'}</p>
          {draft.photo && (
            <button className={ui.btn} onClick={() => change({photo: null})} type="button">
              Remove the picture
            </button>
          )}
          <input
            accept="image/*"
            hidden
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void takePicture(file);
            }}
            ref={picker}
            type="file"
          />
        </div>
        {error && (
          <p className={styles.wrong} role="alert">
            {error}
          </p>
        )}
        <label>
          {label('Name', missing.name)}
          <input aria-invalid={isTold && missing.name} autoComplete="off" className={ui.field} onChange={e => change({name: e.target.value})} ref={name} type="text" value={draft.name} />
        </label>
        <label>
          {label('Company', missing.company)}
          <input aria-invalid={isTold && missing.company} autoComplete="off" className={ui.field} list={listId} onChange={e => change({company: e.target.value})} ref={company} type="text" value={draft.company} />
          <datalist id={listId}>
            {companies.map(each => (
              <option key={each} value={each} />
            ))}
          </datalist>
        </label>
        <div className={lib.two}>
          <label>
            <span>Email</span>
            <input autoComplete="off" className={ui.field} inputMode="email" onChange={e => change({email: e.target.value})} type="email" value={draft.email} />
          </label>
          <label>
            <span>Phone</span>
            <input autoComplete="off" className={ui.field} onChange={e => change({phone: e.target.value})} type="tel" value={draft.phone} />
          </label>
        </div>
        <div className={lib.two}>
          <label>
            <span>Title</span>
            <select className={ui.field} onChange={e => change({position: e.target.value})} value={draft.position}>
              <option value="">Not set</option>
              {CONTACT_POSITIONS.map(each => (
                <option key={each}>{each}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Department</span>
            <select className={ui.field} onChange={e => change({department: e.target.value})} value={draft.department}>
              <option value="">Not set</option>
              {CONTACT_DEPARTMENTS.map(each => (
                <option key={each}>{each}</option>
              ))}
            </select>
          </label>
        </div>
        <div className={lib.labelled}>
          <span>Type</span>
          <Segments className={styles.wide} label="Type" onChange={type => change({type})} options={TYPES} value={draft.type} />
        </div>
        <label>
          <span>Notes</span>
          <textarea className={ui.field} onChange={e => change({notes: e.target.value})} placeholder="Anything worth remembering. The search looks here too." rows={3} value={draft.notes} />
        </label>
        <div className={lib.labelled}>
          <span>Company logo</span>
          <div className={styles.site}>
            <Logo image={draft.image.trim()} name={draft.company || '?'} size={32} />
            {hasPicture ? (
              <button className={ui.btn} onClick={() => change({image: ''})} type="button">
                Remove the saved logo
              </button>
            ) : (
              <input aria-label="Website of the company" autoComplete="off" className={ui.field} inputMode="url" onChange={e => change({image: e.target.value})} placeholder="Its website, like acme.com" type="text" value={draft.image} />
            )}
          </div>
        </div>
      </div>
      <footer>
        {onDelete && (
          <button aria-label="Delete" className={ui.iconBtn} data-tip="Delete" onClick={onDelete} type="button">
            <Trash2 />
          </button>
        )}
        <span />
        <button className={ui.btn} onClick={() => void leave()} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={isSaving} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </footer>
    </form>
  );
});

export default ContactForm;
