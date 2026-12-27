'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- one small form; the pictures in it are on this computer */
import {FileText, Paperclip, X} from 'lucide-react';
import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';

import {REMEMBER_MAX_FILES} from '@/lib/remember';

import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './Remember.module.css';
import {tooBig, tooBigText} from './store';

/** What is in the box: it outlives the window being closed. */
export interface Draft {
  files: File[];
  words: string;
}
export interface ComposerHandle {
  add: (files: File[]) => void;
  put: (draft: Draft) => void;
}

/** The box things are parked from. Enter parks, and the box is free for the next thing at once. */
const Composer = forwardRef<ComposerHandle, {draft: React.MutableRefObject<Draft>; onError: (message: string | null) => void; onPark: (draft: Draft) => void}>(function Composer({draft, onError, onPark}, ref) {
  const [words, setWords] = useState(draft.current.words);
  const [files, setFiles] = useState(draft.current.files);
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const isTouch = useMedia('(pointer: coarse)');
  draft.current = {files, words};

  // Small pictures of what is waiting
  const [previews, setPreviews] = useState<(string | null)[]>([]);
  useEffect(() => {
    const urls = files.map(file => (file.type.startsWith('image/') ? URL.createObjectURL(file) : null));
    setPreviews(urls);
    return () => urls.forEach(url => url && URL.revokeObjectURL(url));
  }, [files]);

  const add = (more: File[]) => {
    const big = more.find(tooBig);
    onError(big ? tooBigText(big) : files.length + more.length > REMEMBER_MAX_FILES ? `One thing can hold ${REMEMBER_MAX_FILES} files.` : null);
    setFiles(now => [...now, ...more.filter(file => !tooBig(file))].slice(0, REMEMBER_MAX_FILES));
    if (!isTouch) box.current?.focus();
  };
  useImperativeHandle(ref, () => ({
    add,
    put: next => {
      setWords(next.words);
      setFiles(next.files);
      box.current?.focus();
    },
  }));

  const hasSomething = !!words.trim() || files.length > 0;
  const park = () => {
    if (!hasSomething) return;
    onPark({files, words: words.trim()});
    setWords('');
    setFiles([]);
    box.current?.focus();
  };
  return (
    <form
      className={styles.composer}
      onSubmit={e => {
        e.preventDefault();
        park();
      }}>
      <div className={styles.line}>
        <button aria-label="Add files" className={ui.iconBtn} data-tip="Add pictures or files" onClick={() => input.current?.click()} type="button">
          <Paperclip />
        </button>
        <div className={styles.grow} data-text={words}>
          <textarea
            aria-label="Something to remember"
            autoFocus
            onChange={e => setWords(e.target.value)}
            onKeyDown={e => {
              // On a phone, Enter is a new line and the button parks
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || (isTouch && !e.ctrlKey && !e.metaKey)) return;
              e.preventDefault();
              park();
            }}
            placeholder={isTouch ? 'Park something' : 'Park a thought, a link or a picture, then press Enter'}
            ref={box}
            rows={1}
            value={words}
          />
        </div>
        <button className={`${ui.btn} ${ui.primary}`} data-tip-keys={isTouch ? undefined : 'Enter'} disabled={!hasSomething} type="submit">
          Park it
        </button>
      </div>
      {files.length > 0 && (
        <ul className={styles.waiting}>
          {files.map((file, i) => (
            <li key={`${file.name}${file.size}${i}`}>
              {previews[i] ? <img alt="" src={previews[i] as string} /> : <FileText />}
              <span>{file.name || 'Picture'}</span>
              <button aria-label={`Leave out ${file.name || 'the picture'}`} onClick={() => setFiles(files.filter((_, at) => at !== i))} type="button">
                <X />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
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
  );
});

export default Composer;
