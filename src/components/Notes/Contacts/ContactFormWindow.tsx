'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import React, {useRef} from 'react';

import {readPaste} from '@/lib/pasted';

import {isPicture} from '../ai/picture';
import Window, {type Pasted} from '../shell/Window';
import ContactForm, {type FormHandle} from './ContactForm';
import styles from './Contacts.module.css';
import {type Contact, type ContactDraft, draftOf} from './people';

interface Props {
  companies?: string[];
  onClose: () => void;
  /** Throws with what went wrong; what was typed stays then */
  onSave: (fields: Partial<ContactDraft>) => Promise<unknown>;
  start?: Partial<Contact>;
  title: string;
}

/** The contact form on its own, for a page that adds someone new. */
export default function ContactFormWindow({companies = [], onClose, onSave, start, title}: Props) {
  const form = useRef<FormHandle>(null);
  const onPaste = (e: Pasted) => {
    const picture = readPaste(e.clipboardData).files.find(isPicture);
    if (!picture) return;
    e.preventDefault();
    form.current?.takePicture(picture);
  };
  return (
    <Window label={title} onClose={() => void form.current?.leave()} onPaste={onPaste} width="440px">
      <ContactForm className={styles.alone} companies={companies} heading={title} isNew onClose={onClose} onSave={onSave} ref={form} start={draftOf(start)} />
    </Window>
  );
}
