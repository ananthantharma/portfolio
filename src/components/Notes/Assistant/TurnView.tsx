'use client';
/* eslint-disable react-memo/require-usememo, @next/next/no-img-element -- drawn once per change of the turn; its pictures only exist on this page */
import {FileText, MoreHorizontal, Paperclip, RotateCw} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {CopyButton} from '../ai/parts';
import {whenText} from '../Remember/store';
import ui from '../shell/ui.module.css';
import {formatBytes} from '../Vendor/vendorApi';
import Answer from './Answer';
import {type Attached, useFiles} from './attach';
import {lostFiles, type Turn} from './chat';
import styles from './TurnView.module.css';

export interface TurnActions {
  /** Asks a question once more */
  again: (id: string) => void;
  /** Puts a question that has no answer back into the box */
  change: (id: string) => void;
  menu: (e: React.MouseEvent, turn: Turn) => void;
  show: (pictures: Attached[], at: number) => void;
}

/** A question and its answer. Only a change of its own draws it again. */
const TurnView = React.memo(function TurnView({on, turn}: {on: TurnActions; turn: Turn}) {
  const {answer, files, id, problem, question, since, state, step} = turn;
  // Its files were not kept, and without them it is no question
  const canAsk = !!question && (files.length > 0 || !lostFiles(question.text));
  const change = (
    <button className={ui.btn} onClick={() => on.change(id)} type="button">
      Change it
    </button>
  );
  return (
    <article className={styles.turn} data-state={state} data-turn={id}>
      {question && <Question files={files} onShow={on.show} text={question.text} />}
      {answer && (
        <>
          <Answer text={answer.text} />
          <footer className={styles.tools}>
            <CopyButton isMarkdown name="Copy the answer" text={answer.text} />
            {canAsk && (
              <button className={`${ui.btn} ${styles.again}`} onClick={() => on.again(id)} type="button">
                <RotateCw />
                Ask again
              </button>
            )}
            {question && (
              <button aria-haspopup="menu" aria-label="More for this question" className={ui.iconBtn} onClick={e => on.menu(e, turn)} type="button">
                <MoreHorizontal />
              </button>
            )}
            <small>{[answer.by, !!answer.at && whenText(new Date(answer.at).toISOString())].filter(Boolean).join(', ')}</small>
          </footer>
        </>
      )}
      {state === 'busy' && <Busy since={since} step={step} />}
      {state === 'failed' && (
        <div className={styles.failed} role="alert">
          <p>
            {answer && 'There is no new answer. '}
            {problem}
          </p>
          {canAsk && (
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => on.again(id)} type="button">
              Try again
            </button>
          )}
          {!answer && change}
        </div>
      )}
      {state === 'stopped' && (
        <div className={styles.stopped}>
          <span>Stopped</span>
          <button className={ui.btn} onClick={() => on.again(id)} type="button">
            Ask again
          </button>
          {change}
        </div>
      )}
    </article>
  );
});
export default TurnView;

const LONG = {letters: 1100, lines: 14};

const Question = React.memo(function Question({files, onShow, text}: {files: Attached[]; onShow: TurnActions['show']; text: string}) {
  const [isOpen, setIsOpen] = useState(false);
  const lost = files.length ? 0 : lostFiles(text);
  const isLong = text.length > LONG.letters || text.split('\n').length > LONG.lines;
  return (
    <div aria-label="Question" className={styles.question} role="group">
      {files.length > 0 && <Files files={files} onShow={onShow} />}
      {lost > 0 && (
        <p className={styles.lost}>
          <Paperclip />
          {lost === 1 ? 'A file that isn’t kept' : `${lost} files that aren’t kept`}
        </p>
      )}
      {!!text && !lost && (
        <div className={styles.bubble}>
          <p data-cut={isLong && !isOpen}>{text}</p>
          {isLong && (
            <button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} type="button">
              {isOpen ? 'Show less' : 'Show all'}
            </button>
          )}
        </div>
      )}
    </div>
  );
});

const Files = React.memo(function Files({files, onShow}: {files: Attached[]; onShow: TurnActions['show']}) {
  useFiles(files);
  const pictures = files.filter(file => file.kind === 'image');
  return (
    <div className={styles.files}>
      {pictures.map((file, i) => {
        const src = file.get().made?.content;
        return (
          <button aria-label={`Open ${file.name}`} className={styles.picture} key={file.id} onClick={() => onShow(pictures, i)} type="button">
            {src && <img alt="" src={src} />}
          </button>
        );
      })}
      {files
        .filter(file => file.kind !== 'image')
        .map(file => (
          <span className={styles.file} key={file.id}>
            <FileText />
            <span>{file.name}</span>
            <small>{formatBytes(file.size)}</small>
          </span>
        ))}
    </div>
  );
});

/** While it is being answered: what it is doing, and after a while for how long. */
const Busy = React.memo(function Busy({since, step}: {since?: number; step?: string}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = step || !since ? 0 : Math.floor((now - since) / 1000);
  return (
    <GreyLines>
      <p role="status">
        <span>{step || 'Thinking'}…</span>
        {seconds > 2 && <small aria-hidden>{seconds} s</small>}
      </p>
    </GreyLines>
  );
});

/** Where words will be. */
export function GreyLines({children}: {children?: React.ReactNode}) {
  return (
    <div className={styles.busy}>
      {children}
      <i />
      <i />
      <i />
    </div>
  );
}
