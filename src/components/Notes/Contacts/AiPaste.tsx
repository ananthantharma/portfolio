'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {ImagePlus, Loader2, Sparkles, X} from 'lucide-react';
import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';

import {askAI, DEFAULT_MODEL, readJson, useRun} from '../ai/ask';
import {IMAGES, isPicture, type Picture, readPicture} from '../ai/picture';
import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import styles from './Contacts.module.css';
import {type Contact, contactPrompt, readFound} from './people';

export interface PasteHandle {
  add: (what: {file?: File; text?: string}) => void;
}
/** What was put in here. It stays until it is a contact, or until it is thrown away with Cancel. */
export interface PasteDraft {
  picture: Picture | null;
  text: string;
}
export const EMPTY_PASTE: PasteDraft = {picture: null, text: ''};
interface Props {
  /** Whose company is meant when the text doesn't say */
  company?: string;
  file?: File;
  held: React.MutableRefObject<PasteDraft>;
  /** Puts this away */
  onClose: () => void;
  onFound: (found: Partial<Contact>) => void;
}

/** A signature, a message or a screenshot becomes a contact to check and save. */
const AiPaste = forwardRef<PasteHandle, Props>(function AiPaste({company, file, held, onClose, onFound}, ref) {
  const [text, setText] = useState(held.current.text);
  const [picture, setPicture] = useState(held.current.picture);
  const [wrong, setWrong] = useState<string | null>(null);
  const {error, isBusy, start, stop} = useRun();
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const addPicture = async (next?: File) => {
    if (!next) return;
    if (!isPicture(next)) return setWrong('Only pictures can be read here. Paste the text of a document instead.');
    try {
      setPicture(await readPicture(next));
      setWrong(null);
    } catch {
      setWrong('That picture can’t be read. Try a screenshot of it.');
    }
  };
  useImperativeHandle(ref, () => ({
    add: ({file: next, text: more}) => {
      if (next) void addPicture(next);
      if (more) setText(now => (now.trim() ? `${now.trim()}\n${more}` : more));
    },
  }));
  useEffect(() => {
    field.current?.focus({preventScroll: true});
    void addPicture(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, with what it was opened with
  }, []);

  useEffect(() => {
    held.current = {picture, text};
  }, [held, picture, text]);
  const cancel = () => {
    held.current = EMPTY_PASTE;
    onClose();
  };

  const read = () => {
    if (isBusy || (!text.trim() && !picture)) return;
    setWrong(null);
    void start('Reading…', async signal => {
      const attachments = picture ? [{content: picture.dataUrl.slice(picture.dataUrl.indexOf(',') + 1), mimeType: picture.mimeType, type: 'image' as const}] : undefined;
      const answer = await askAI({attachments, model: DEFAULT_MODEL, prompt: contactPrompt(text.trim(), !!picture), signal});
      const found = answer.includes('{') ? readFound(readJson<Record<string, unknown>>(answer)) : {};
      if (!found.name && !found.email && !found.phone) throw new Error('No contact details were found. Try a bit more, like a whole signature.');
      if (!signal.aborted) onFound(found);
    });
  };
  const problem = wrong || error;
  return (
    <form
      aria-label="AI paste"
      className={lib.pane}
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        read();
      }}
      onSubmit={e => {
        e.preventDefault();
        read();
      }}>
      <header>
        <h3>AI paste</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        <p className={styles.hint}>
          Paste a signature, a message or a screenshot. AI fills in the contact, and you check it before it is saved.
          {company && ` If it names no company, it goes to ${company}.`}
        </p>
        <label>
          <span>Text</span>
          <textarea className={ui.field} onChange={e => setText(e.target.value)} placeholder={'Jane Doe\nSenior Manager, Acme Corp\njane@acme.com, (555) 123-4567'} ref={field} rows={9} value={text} />
        </label>
        {picture ? (
          <div className={styles.shot}>
            {/* eslint-disable-next-line @next/next/no-img-element -- it only exists in this window */}
            <img alt="The picture to read" src={picture.dataUrl} />
            <button aria-label={`Remove ${picture.name}`} className={ui.iconBtn} data-tip="Remove" onClick={() => setPicture(null)} type="button">
              <X />
            </button>
          </div>
        ) : (
          <button className={`${ui.btn} ${ui.outline} ${styles.start}`} onClick={() => picker.current?.click()} type="button">
            <ImagePlus /> Add a picture
          </button>
        )}
        <input
          accept={IMAGES}
          hidden
          onChange={e => {
            const next = e.target.files?.[0];
            e.target.value = '';
            void addPicture(next);
          }}
          ref={picker}
          type="file"
        />
        {problem && (
          <p className={styles.wrong} role="alert">
            {problem}
          </p>
        )}
      </div>
      <footer>
        <span />
        <button className={ui.btn} onClick={isBusy ? stop : cancel} type="button">
          {isBusy ? 'Stop' : 'Cancel'}
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={isBusy || (!text.trim() && !picture)} type="submit">
          {isBusy ? <Loader2 className={styles.spin} /> : <Sparkles />}
          {isBusy ? 'Reading…' : 'Fill in the contact'}
        </button>
      </footer>
    </form>
  );
});

export default AiPaste;
