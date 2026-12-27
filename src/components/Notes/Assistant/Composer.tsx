'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- one small form, drawn while you type in it; its pictures only exist on this page */
import {ArrowUp, ChevronDown, FileText, Paperclip, Square, X} from 'lucide-react';
import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';

import {DEFAULT_MODEL, MODEL_OPTIONS, type ModelOption, type Provider} from '../ai/ask';
import {notify} from '../shell/feedback';
import {type MenuEntry, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import {ACCEPT, attach, type Attached, refusal, useFiles} from './attach';
import styles from './Composer.module.css';

/** What is in the box. Every chat has its own, and it outlives the window being closed. */
export interface Draft {
  files: Attached[];
  text: string;
}
export interface ComposerHandle {
  add: (files: File[]) => void;
  /** Puts words after what is there */
  insert: (text: string) => void;
  /** Puts a question before what is there */
  put: (draft: Draft) => void;
}
interface Props {
  allowed: Record<Provider, boolean>;
  /** False until the chat was read */
  canAsk: boolean;
  chatKey: string;
  drafts: Map<string, Draft>;
  isBusy: boolean;
  isForEmail: boolean;
  model: ModelOption;
  /** Something about the chat itself that needs an answer */
  note?: React.ReactNode;
  onAsk: (text: string, files: Attached[]) => boolean;
  onModel: (model: ModelOption) => void;
  onStop: () => void;
}

const NAMES: Record<Provider, string> = {gemini: 'Google', openai: 'OpenAI'};
/** What still fits beside the buttons, on one line */
const SHORT = 52;
/** What the Enter key of a phone says; the types don't know it for this kind of field */
const ENTER_SENDS = {enterKeyHint: 'send'};

/** Something that needs attention, right above the box. */
export function Note({action, children, onClose, tone = 'danger'}: {action?: {label: string; run: () => void}; children: React.ReactNode; onClose?: () => void; tone?: 'danger' | 'warn'}) {
  return (
    <div className={styles.note} data-tone={tone} role="alert">
      <p>{children}</p>
      {action && (
        <button className={`${ui.btn} ${ui.outline}`} onClick={action.run} type="button">
          {action.label}
        </button>
      )}
      {onClose && (
        <button aria-label="Hide this" className={`${ui.iconBtn} ${ui.small}`} onClick={onClose} type="button">
          <X />
        </button>
      )}
    </div>
  );
}

/** The box a question is written in: Enter asks, Shift Enter starts a new line. */
const Composer = forwardRef<ComposerHandle, Props>(function Composer({allowed, canAsk, chatKey, drafts, isBusy, isForEmail, model, note, onAsk, onModel, onStop}, ref) {
  const [text, setText] = useState(() => drafts.get(chatKey)?.text || '');
  const [files, setFiles] = useState<Attached[]>(() => drafts.get(chatKey)?.files || []);
  const [refused, setRefused] = useState<string[]>([]);
  const isTouch = useMedia('(pointer: coarse)');
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const {anchor, menu, open} = useMenu();
  drafts.set(chatKey, {files, text});

  const focus = () => {
    if (!isTouch) box.current?.focus();
  };
  const add = (more: File[]) => {
    const no = more.map(refusal);
    // Outside of the change below, which may run twice: each file is read or uploaded once
    const taken = more.filter((_, i) => !no[i]).map(attach);
    setRefused(no.flatMap(reason => reason || []));
    setFiles(now => [...now, ...taken]);
    focus();
  };
  useImperativeHandle(ref, () => ({
    add,
    insert: more => {
      setText([text, more].filter(Boolean).join('\n'));
      focus();
    },
    put: draft => {
      setText([draft.text, text].filter(each => each.trim()).join('\n\n'));
      setFiles([...draft.files, ...files]);
      focus();
    },
  }));

  // A file that can't be read is taken out again, with the reason
  const progress = useFiles(files);
  useEffect(() => {
    const no = files.filter(file => file.get().isFinal);
    if (!no.length) return;
    setFiles(now => now.filter(file => !no.includes(file)));
    setRefused(now => [...new Set([...now, ...no.map(file => file.get().problem || '')])]);
  }, [files, progress]);
  // The button is another one now: the keyboard goes back to the box
  useEffect(() => {
    if (!isBusy && document.activeElement === go.current) box.current?.focus();
  }, [isBusy]);

  const isAllowed = allowed[model.provider];
  const other = MODEL_OPTIONS.find(m => m.provider !== model.provider && allowed[m.provider]);
  const google = allowed.gemini && DEFAULT_MODEL;
  const hasPdf = model.provider === 'openai' && files.some(file => file.kind === 'pdf');
  const canSend = canAsk && !isBusy && isAllowed && !hasPdf && (!!text.trim() || files.length > 0);
  const send = () => {
    if (isBusy) return notify('It is still answering. Press Stop to ask something else.');
    if (!canSend || !onAsk(text.trim(), files)) return;
    setText('');
    setFiles([]);
    setRefused([]);
    // The keyboard of a phone makes room for the answer
    if (isTouch) box.current?.blur();
    else box.current?.focus();
  };

  const pickModel = (e: React.MouseEvent) => {
    const of = (provider: Provider): MenuEntry[] => [
      {kind: 'heading', label: allowed[provider] ? NAMES[provider] : `${NAMES[provider]} (not turned on for you)`},
      ...MODEL_OPTIONS.filter(m => m.provider === provider).map(m => ({checked: m.id === model.id, disabled: !allowed[provider], hint: m.id === DEFAULT_MODEL.id ? 'Usual' : undefined, label: m.label, onSelect: () => onModel(m)})),
    ];
    open(e, [...of('gemini'), ...of('openai')], 'Model');
  };

  return (
    <div className={styles.foot}>
      <div className={styles.asking}>
        {note}
        {!isAllowed && (
          <Note action={other && {label: `Use ${(other.provider === 'gemini' ? DEFAULT_MODEL : other).label}`, run: () => onModel(other.provider === 'gemini' ? DEFAULT_MODEL : other)}} tone="warn">
            {other ? `${NAMES[model.provider]} isn’t turned on for your account.` : 'The AI isn’t turned on for your account. An administrator can turn it on.'}
          </Note>
        )}
        {hasPdf && isAllowed && (
          <Note action={google ? {label: `Use ${google.label}`, run: () => onModel(google)} : undefined} tone="warn">
            OpenAI can’t read a PDF here.
          </Note>
        )}
        {files
          .filter(file => file.get().status === 'failed' && !file.get().isFinal)
          .map(file => (
            <Note action={{label: 'Try again', run: () => void file.load().catch(() => undefined)}} key={file.id}>
              {file.get().problem}
            </Note>
          ))}
        {refused.map(reason => (
          <Note key={reason} onClose={() => setRefused(refused.filter(each => each !== reason))}>
            {reason}
          </Note>
        ))}
        <form
          className={styles.composer}
          onSubmit={e => {
            e.preventDefault();
            send();
          }}>
          {files.length > 0 && (
            <ul aria-label="Files for your question" className={styles.waiting}>
              {files.map(file => {
                const {made, status} = file.get();
                return (
                  <li data-status={status} key={file.id}>
                    {file.kind !== 'image' ? <FileText /> : made ? <img alt="" src={made.content} /> : <i />}
                    <span>{file.name}</span>
                    <button aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter(each => each !== file))} type="button">
                      <X />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className={styles.line} data-tall={text.length > SHORT || text.includes('\n')}>
            <button aria-label="Add pictures or files" className={ui.iconBtn} data-tip="Add pictures or files" onClick={() => input.current?.click()} type="button">
              <Paperclip />
            </button>
            <div className={styles.grow} data-text={text}>
              <textarea
                aria-label="Your question"
                autoFocus={!isTouch}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  // While a word is being composed (Chinese, Japanese), Enter only takes the word
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                  e.preventDefault();
                  send();
                }}
                placeholder={isForEmail ? 'Paste the text to make better' : 'Ask anything'}
                ref={box}
                rows={1}
                value={text}
                {...ENTER_SENDS}
              />
            </div>
            <button aria-expanded={!!anchor} aria-haspopup="menu" aria-label={`Model: ${model.label}`} className={`${ui.btn} ${styles.model}`} onClick={pickModel} type="button">
              <span>{model.label}</span>
              <ChevronDown />
            </button>
            {isBusy ? (
              <button
                className={`${ui.btn} ${ui.outline}`}
                key="go"
                onClick={e => {
                  // The second half of a double click on Send
                  if (e.detail > 1) return;
                  onStop();
                  focus();
                }}
                ref={go}
                type="button">
                <Square />
                Stop
              </button>
            ) : (
              <button className={`${ui.btn} ${ui.primary}`} data-tip={isTouch ? undefined : 'Shift Enter starts a new line'} disabled={!canSend} key="go" ref={go} type="submit">
                <ArrowUp />
                Send
              </button>
            )}
          </div>
          <input
            accept={ACCEPT}
            hidden
            multiple
            onChange={e => {
              const picked = Array.from(e.target.files || []);
              e.target.value = '';
              if (picked.length) add(picked);
            }}
            ref={input}
            type="file"
          />
        </form>
        {menu}
      </div>
    </div>
  );
});

export default Composer;
