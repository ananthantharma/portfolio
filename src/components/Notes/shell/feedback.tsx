'use client';
/* eslint-disable react-memo/require-usememo -- shown rarely, never in a loop */
import {CheckCircleIcon, ExclamationTriangleIcon} from '@heroicons/react/24/outline';
import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {useLayer} from './backCloses';
import ui from './ui.module.css';
import {useOnlyOne} from './useOnlyOne';

// ─── Short notices ("Saved to Remember") ─────────────────────────────────────

type Notice = {action?: {label: string; run: () => void}; id: number; text: string; tone: 'ok' | 'error'};
type Question = {body?: string; confirmLabel: string; danger?: boolean; done: (yes: boolean) => void; title: string};

let nextId = 1;
let pushNotice: ((n: Notice) => void) | null = null;
let askQuestion: ((q: Question) => void) | null = null;

/** Tell the person something happened. Errors stay longer. */
export function notify(text: string, options: {action?: Notice['action']; tone?: Notice['tone']} = {}) {
  pushNotice?.({action: options.action, id: nextId++, text, tone: options.tone || 'ok'});
}

/** Ask before something that can't be undone. Resolves to true when they agree. */
export function askFirst(question: Omit<Question, 'done'>): Promise<boolean> {
  if (!askQuestion) return Promise.resolve(window.confirm([question.title, question.body].filter(Boolean).join('\n\n')));
  return new Promise(resolve => askQuestion?.({...question, done: resolve}));
}

/** Draws notices and questions. Mounted by the notes page, and by the editor for the pages that don't have it. */
export const Feedback = React.memo(function Feedback() {
  return useOnlyOne('feedback') ? <TheFeedback /> : null;
});

const TheFeedback = React.memo(function TheFeedback() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    pushNotice = notice => {
      setNotices(prev => [...prev.slice(-2), notice]);
      const timer = setTimeout(
        () => {
          pending.delete(timer);
          setNotices(prev => prev.filter(n => n.id !== notice.id));
        },
        notice.tone === 'error' || notice.action ? 7000 : 2600,
      );
      pending.add(timer);
    };
    askQuestion = setQuestion;
    return () => {
      pushNotice = null;
      askQuestion = null;
      pending.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    if (question && !dialog.current?.open) dialog.current?.showModal();
  }, [question]);

  const answer = (yes: boolean) => {
    const asked = question;
    setQuestion(null);
    asked?.done(yes);
  };
  useLayer(() => answer(false), !!question);

  return createPortal(
    <>
      <div aria-live="polite" className={ui.toasts} role="status">
        {notices.map(n => (
          <div className={ui.toast} data-tone={n.tone} key={n.id}>
            {n.tone === 'error' ? <ExclamationTriangleIcon /> : <CheckCircleIcon />}
            <span>{n.text}</span>
            {n.action && (
              <button
                onClick={() => {
                  setNotices(prev => prev.filter(x => x.id !== n.id));
                  n.action?.run();
                }}
                type="button">
                {n.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      {question && (
        <dialog
          aria-labelledby="notes-ask-title"
          className={ui.dialog}
          onCancel={e => {
            e.preventDefault();
            answer(false);
          }}
          onClick={e => {
            if (e.target === e.currentTarget) answer(false);
          }}
          ref={dialog}>
          <div className={ui.confirm}>
            <h2 id="notes-ask-title">{question.title}</h2>
            {question.body && <p>{question.body}</p>}
            <footer>
              <button className={`${ui.btn} ${ui.outline}`} onClick={() => answer(false)} type="button">
                Cancel
              </button>
              <button autoFocus className={`${ui.btn} ${question.danger ? ui.danger : ui.primary}`} onClick={() => answer(true)} type="button">
                {question.confirmLabel}
              </button>
            </footer>
          </div>
        </dialog>
      )}
    </>,
    document.body,
  );
});
