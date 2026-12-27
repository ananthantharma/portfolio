'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small parts of one form, drawn while you type in it */
import {Check, ChevronRight, Copy, FileText, ImagePlus, Paperclip, X} from 'lucide-react';
import React, {useEffect, useId, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import ui from '../shell/ui.module.css';
import type {Pasted} from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './AiWindow.module.css';
import {IMAGES, isPicture, Picture, readPicture} from './picture';


/** The text to work on. It takes the keyboard when the window opens, except on phones. */
export function TextBox({isFirst = false, label, max, onChange, placeholder, value}: {isFirst?: boolean; label: string; max?: number; onChange: (value: string) => void; placeholder: string; value: string}) {
  const id = useId();
  const isTouch = useMedia('(pointer: coarse)');
  const over = max ? value.length - max : 0;
  return (
    <div className={styles.grow}>
      <div className={styles.label}>
        <label htmlFor={id}>{label}</label>
        {!!max && !!value && (
          <small aria-live={over > 0 ? 'polite' : undefined} data-over={over > 0}>
            {over > 0 ? `${over.toLocaleString()} characters too long` : `${value.length.toLocaleString()} / ${max.toLocaleString()}`}
          </small>
        )}
      </div>
      <textarea autoFocus={isFirst && !isTouch} className={ui.field} id={id} onChange={e => onChange(e.target.value)} placeholder={placeholder} value={value} />
    </div>
  );
}

/** One of a few choices, side by side. */
export function Choice<T extends string>({label, onChange, options, value}: {label: string; onChange: (value: T) => void; options: {id: T; label: string}[]; value: T}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const by = {ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1}[e.key];
    if (!by) return;
    e.preventDefault();
    const at = (options.findIndex(o => o.id === value) + by + options.length) % options.length;
    onChange(options[at].id);
    box.current?.querySelectorAll('button')[at]?.focus();
  };
  return (
    <div>
      <div className={styles.label} id={id}>
        {label}
      </div>
      <div aria-labelledby={id} className={styles.seg} onKeyDown={onKeyDown} ref={box} role="radiogroup">
        {options.map(o => (
          <button aria-checked={o.id === value} key={o.id} onClick={() => onChange(o.id)} role="radio" tabIndex={o.id === value ? 0 : -1} type="button">
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Settings that stay folded until you want them. */
export function More({children, className = '', isOpen = false, label}: {children: React.ReactNode; className?: string; isOpen?: boolean; label: string}) {
  return (
    <details className={`${styles.more} ${className}`} open={isOpen}>
      <summary>
        <ChevronRight />
        {label}
      </summary>
      {children}
    </details>
  );
}

/** Copies a text. Markdown also goes along as formatted text, so a table stays a table in Word or an email. */
export function CopyButton({isMarkdown = false, label = 'Copy', name, text}: {isMarkdown?: boolean; label?: string; name?: string; text: string}) {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = async () => {
    try {
      const board = navigator.clipboard;
      if (isMarkdown && typeof ClipboardItem !== 'undefined' && board.write) {
        const html = import('../AiMarkdown')
          .then(m => m.aiMarkdownHtml(text))
          .then(made => new Blob([made.replace(/<table/g, '<table border="1" cellpadding="6" style="border-collapse:collapse"')], {type: 'text/html'}));
        await board.write([new ClipboardItem({'text/html': html, 'text/plain': new Blob([text], {type: 'text/plain'})})]);
      } else await board.writeText(text);
      setIsCopied(true);
    } catch {
      notify('Could not copy. Select the text and copy it yourself.', {tone: 'error'});
    }
  };
  return (
    <button aria-label={isCopied ? 'Copied' : name} className={ui.btn} onClick={() => void copy()} type="button">
      {isCopied ? <Check /> : <Copy />}
      {isCopied ? 'Copied' : label}
    </button>
  );
}

let Markdown: typeof import('../AiMarkdown').default | undefined;
/** Fetches the part that draws Markdown, so it is there by the time the answer is. */
export const readyMarkdown = () =>
  import('../AiMarkdown').then(
    made => void (Markdown = made.default),
    () => undefined,
  );

/** An answer to read, written in Markdown. Until that can be drawn, the words are there as they came. */
export function Written({text}: {text: string}) {
  const [, setIsReady] = useState(!!Markdown);
  useEffect(() => {
    if (!Markdown) void readyMarkdown().then(() => setIsReady(true));
  }, []);
  return <div className={`${styles.sheet} ${styles.wide} lex-content`}>{Markdown ? <Markdown text={text} /> : <p className={styles.plain}>{text}</p>}</div>;
}

/** An answer you can change before you use it. */
export function Editable({isBusy = false, label, onChange, value}: {isBusy?: boolean; label: string; onChange: (value: string) => void; value: string}) {
  return (
    <div className={`${styles.sheet} ${styles.edit}`} data-text={value}>
      <textarea aria-label={label} onChange={e => onChange(e.target.value)} readOnly={isBusy} spellCheck value={value} />
    </div>
  );
}

/** Where a file is dropped, chosen, or (a picture) pasted. */
function Drop({accept, children, choose, hint, Icon, isFull, onFile, title}: {accept: string; children?: React.ReactNode; choose: string; hint: string; Icon: typeof FileText; isFull: boolean; onFile: (file: File) => void; title: string}) {
  const [isOver, setIsOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={styles.drop}
      data-full={isFull}
      data-over={isOver}
      onDragLeave={() => setIsOver(false)}
      onDragOver={e => {
        e.preventDefault();
        setIsOver(true);
      }}
      onDrop={e => {
        e.preventDefault();
        setIsOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      }}>
      {isFull ? (
        children
      ) : (
        <>
          <Icon />
          <b>{title}</b>
          <span>{hint}</span>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => input.current?.click()} type="button">
            <Paperclip />
            {choose}
          </button>
        </>
      )}
      <input
        accept={accept}
        hidden
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
        ref={input}
        type="file"
      />
    </div>
  );
}

/** A picture for the AI to read. Pasting is handled by the window it is in (see `usePicture`). */
export function PictureBox({onRemove, onFile, picture}: {onFile: (file: File) => void; onRemove: () => void; picture: Picture | null}) {
  const isTouch = useMedia('(pointer: coarse)');
  return (
    <Drop Icon={ImagePlus} accept={IMAGES} choose={isTouch ? 'Take or choose a picture' : 'Choose a picture'} hint={isTouch ? 'A photo or a screenshot' : 'Ctrl V works anywhere in this window'} isFull={!!picture} onFile={onFile} title={isTouch ? 'Add a picture' : 'Paste or drop a picture'}>
      {picture && (
        <>
          <div className={styles.shot}>
            {/* eslint-disable-next-line @next/next/no-img-element -- it only exists in this window */}
            <img alt="The picture to read" src={picture.dataUrl} />
          </div>
          <button aria-label="Remove the picture" className={`${ui.iconBtn} ${styles.remove}`} data-tip="Remove" onClick={onRemove} type="button">
            <X />
          </button>
        </>
      )}
    </Drop>
  );
}

/** The picture of a window: chosen, dropped or pasted, made small enough to send. */
export function usePicture(onError: (message: string) => void) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const take = async (file: File) => {
    if (!isPicture(file)) return onError('That isn’t a picture. Use a PNG, JPG or WebP file.');
    try {
      setPicture(await readPicture(file));
    } catch {
      onError('That picture couldn’t be read. Try another one.');
    }
  };
  const onPaste = (e: Pasted) => {
    const file = Array.from(e.clipboardData?.files || []).find(isPicture);
    // Copied cells come as text and as a picture of them: in a text box, the text is meant
    if (!file || (e.target instanceof HTMLTextAreaElement && e.clipboardData?.getData('text/plain').trim())) return;
    e.preventDefault();
    void take(file);
  };
  return {onPaste, picture, setPicture, take};
}

/** A document for the AI to read. */
export function FileBox({accept, file, hint, onFile, onRemove, title}: {accept: string; file: File | null; hint: string; onFile: (file: File) => void; onRemove: () => void; title: string}) {
  return (
    <Drop Icon={FileText} accept={accept} choose="Choose a file" hint={hint} isFull={!!file} onFile={onFile} title={title}>
      {file && (
        <>
          <FileText />
          <b>{file.name}</b>
          <span>{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}</span>
          <button aria-label="Remove the file" className={`${ui.iconBtn} ${styles.remove}`} data-tip="Remove" onClick={onRemove} type="button">
            <X />
          </button>
        </>
      )}
    </Drop>
  );
}
