'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small form in a window of its own */
import {ClipboardPaste, Paperclip, Sparkles, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import ui from '../Notes/shell/ui.module.css';
import Window from '../Notes/shell/Window';
import {shrinkImage} from '../Notes/Vendor/vendorApi';
import {api} from './api';
import styles from './CaptureModal.module.css';
import {fileToEmailText, isSupportedEmailFile} from './emailParse';
import {Task} from './types';

/** What the window starts with when it opens (a drop, something pasted on the page, or nothing). */
export interface CaptureSeed {
  /** An image, a .msg/.eml/.txt, or any file: the window works out what it is. */
  file?: File | null;
  text?: string;
}
interface Picture {
  dataUrl: string;
  mimeType: string;
  name: string;
}
interface Source {
  file?: File | null;
  picture?: Picture | null;
  text?: string;
}

const isPicture = (file: File) => file.type.startsWith('image/');
// A request may hold 4.5 MB, and a picture grows by a third on its way
const MAX_PICTURE = 3 * 1024 * 1024;

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
async function readPicture(file: File): Promise<Picture> {
  const small = await shrinkImage(file, MAX_PICTURE);
  return {dataUrl: await readAsDataUrl(small), mimeType: small.type || 'image/png', name: file.name || 'Picture'};
}

/** What the AI gets to read. */
async function toRequest({file, picture, text = ''}: Source) {
  const words = text.trim();
  if (file) {
    const email = await fileToEmailText(file);
    if (!email.trim()) throw new Error('That file looks empty.');
    return {text: words ? `${words}\n\n${email}` : email};
  }
  if (picture) return {image: {data: picture.dataUrl.slice(picture.dataUrl.indexOf(',') + 1), mimeType: picture.mimeType}, ...(words ? {text: words} : {})};
  if (words) return {text: words};
  throw new Error('Paste an email, a screenshot or some text first.');
}

interface Drafted {
  category: string;
  dueDate: string | null;
  emailSubject?: string;
  notes: string;
  priority: Task['priority'];
  subtasks: string[];
  title: string;
}

interface Props {
  /** Fields every task made here starts with, e.g. the open category or the current note */
  defaults?: Record<string, unknown>;
  onClose: () => void;
  onCreated: (task: Task) => void;
  seed?: CaptureSeed | null;
}

/** Paste an email chain, a screenshot or some notes, and the AI writes the task. */
export default function CaptureModal({defaults, onClose, onCreated, seed}: Props) {
  const [text, setText] = useState(seed?.text || '');
  const [picture, setPicture] = useState<Picture | null>(null);
  const [file, setFile] = useState<File | null>(() => (seed?.file && !isPicture(seed.file) ? seed.file : null));
  const [isOver, setIsOver] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const hasStarted = useRef(false);

  const run = async (source: Source) => {
    setIsBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/gemini/task-capture', {body: JSON.stringify(await toRequest(source)), headers: {'Content-Type': 'application/json'}, method: 'POST'});
      const answer = await res.json().catch(() => null);
      if (!res.ok || !answer?.success) throw new Error(answer?.error || `The AI didn’t answer (${res.status}). Try again.`);
      const {category, dueDate, emailSubject, notes, priority, subtasks, title} = answer.data as Drafted;
      const task = await api.create({
        ...defaults,
        aiGenerated: true,
        notes: notes || undefined,
        priority: priority || 'None',
        status: 'todo',
        subtasks: (subtasks || []).slice(0, 4).map(name => ({isCompleted: false, title: name})),
        title,
        ...(category ? {category} : {}),
        ...(emailSubject ? {emailSubject} : {}),
        ...(dueDate ? {dueDate: new Date(`${dueDate}T17:00:00`).toISOString()} : {}),
      });
      onCreated(task);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The task wasn’t made. Try again.');
      setIsBusy(false);
    }
  };

  const take = useCallback(async (picked: File) => {
    setError(null);
    if (isPicture(picked)) {
      try {
        const next = await readPicture(picked);
        setPicture(next);
        setFile(null);
        return next;
      } catch {
        setError('That picture couldn’t be read. Try another one.');
      }
    } else if (isSupportedEmailFile(picked)) {
      setFile(picked);
      setPicture(null);
    } else setError('That kind of file can’t be read here. Use a picture, or a .msg, .eml or .txt file.');
    return null;
  }, []);

  // Opened with something in hand: start right away
  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    const given = seed?.file;
    if (given && isPicture(given)) void take(given).then(next => next && run({picture: next}));
    else if (given) void run({file: given});
    else if (seed?.text?.trim()) void run({text: seed.text});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasSomething = !!(text.trim() || picture || file);
  const submit = () => {
    if (hasSomething && !isBusy) void run({file, picture, text});
  };
  const dropzone = {
    onDragLeave: () => setIsOver(false),
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setIsOver(true);
    },
    onDrop: (e: React.DragEvent) => {
      const dropped = e.dataTransfer.files?.[0];
      setIsOver(false);
      if (!dropped) return;
      e.preventDefault();
      void take(dropped);
    },
  };

  return (
    <Window
      Icon={ClipboardPaste}
      isBusy={isBusy}
      label="Create task with AI"
      onClose={onClose}
      subtitle="Gemini turns what you paste into a task. What you asked of others becomes a follow-up."
      title="Create task with AI"
      width="560px">
      {isBusy ? (
        <div className={styles.reading} role="status">
          <p>
            <Sparkles />
            Reading {file ? file.name : picture ? 'your picture' : 'what you pasted'} and writing the task…
          </p>
          <i />
          <i />
          <i />
        </div>
      ) : (
        <>
          <div
            className={styles.body}
            onPaste={e => {
              const pasted = Array.from(e.clipboardData.files).find(isPicture);
              // Copied cells come as text and as a picture of them: the text reads better
              if (!pasted || e.clipboardData.getData('text/plain').trim()) return;
              e.preventDefault();
              void take(pasted);
            }}>
            <div className={styles.box} data-over={isOver} {...dropzone}>
              <textarea
                aria-label="What to turn into a task"
                autoFocus
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
                  e.preventDefault();
                  submit();
                }}
                placeholder={picture || file ? 'Anything to add? (optional)' : 'Paste an email chain, a screenshot or your notes'}
                value={text}
              />
              {picture && (
                <div className={styles.picture}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- it only exists in this window */}
                  <img alt="The picture to read" src={picture.dataUrl} />
                  <button aria-label="Remove the picture" className={ui.iconBtn} data-tip="Remove" onClick={() => setPicture(null)} type="button">
                    <X />
                  </button>
                </div>
              )}
              {file && (
                <div className={styles.file}>
                  <Paperclip />
                  <span>{file.name}</span>
                  <button aria-label="Remove the file" className={ui.iconBtn} data-tip="Remove" onClick={() => setFile(null)} type="button">
                    <X />
                  </button>
                </div>
              )}
              {!picture && !file && (
                <div className={styles.add}>
                  <button className={ui.btn} onClick={() => input.current?.click()} type="button">
                    <Paperclip />
                    Add a picture or email
                  </button>
                  <span>or drop it here</span>
                </div>
              )}
              <input
                accept=".msg,.eml,.txt,image/*"
                hidden
                onChange={e => {
                  const picked = e.target.files?.[0];
                  if (picked) void take(picked);
                  e.target.value = '';
                }}
                ref={input}
                type="file"
              />
            </div>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className={styles.foot}>
            <button className={ui.btn} onClick={onClose} type="button">
              Cancel
            </button>
            <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={!hasSomething} onClick={submit} type="button">
              <Sparkles />
              Create task
            </button>
          </footer>
        </>
      )}
    </Window>
  );
}
