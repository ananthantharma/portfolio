'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small window; what moves in it draws itself */
import {Mic, Minus, Pause, Play, Square} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window from '../shell/Window';
import {useMedia} from '../useMedia';
import {isStartAsked, recordKeys, useRecordKey} from './keys';
import {RemarkLine} from './parts';
import Pill from './Pill';
import styles from './Record.module.css';
import {download, fileName, nameFor} from './save';
import {Ready, Running} from './Stage';
import TakeView, {OtherTakes, type TakeActions} from './TakeView';
import {canShareSound, type Source, useRecorder} from './useRecorder';
import {useTakes} from './useTakes';

const SOURCE_KEY = 'RECORD_SOURCE_V1';
const SOURCES = [
  {id: 'both' as const, label: 'Everything'},
  {id: 'system' as const, label: 'Computer'},
  {id: 'mic' as const, label: 'Microphone'},
];
function readSource(): Source {
  try {
    const kept = localStorage.getItem(SOURCE_KEY);
    return kept === 'mic' || kept === 'system' ? kept : 'both';
  } catch {
    return 'both';
  }
}

/**
 * Records the microphone, the computer's sound or both as an MP3. Closing the window doesn't end
 * a recording: it goes on in a small bar. Nothing leaves this computer.
 */
export default function RecordWindow({isOpen, onClose, onOpen}: {isOpen: boolean; onClose: () => void; onOpen: () => void}) {
  const [wanted, setWanted] = useState(readSource);
  const takes = useTakes();
  const recorder = useRecorder({onDone: takes.add, onEnd: onOpen});
  const keys = useMedia('(pointer: coarse)') ? null : recordKeys();
  const {phase, remark, say} = recorder;
  const {shown, unsaved} = takes;
  const isRunning = phase === 'paused' || phase === 'recording';
  const isAsking = phase === 'asking';
  const source = canShareSound() ? wanted : 'mic';

  const on = useStable<TakeActions & {begin: (from: Source) => Promise<void>}>({
    begin: async (from: Source) => {
      if (await recorder.start(from)) takes.leave();
    },
    discard: takes.discard,
    rename: (take, name) => takes.change(take.id, {name}),
    save: async take => {
      try {
        const file = await takes.save(take);
        if (file && !isOpen) notify(`Saved as ${file}`);
      } catch (cause) {
        say({isError: true, text: `Not saved: ${cause instanceof Error ? cause.message : 'something went wrong'}. Try again.`});
        onOpen();
      }
    },
  });

  useRecordKey(() => {
    if (isRunning) recorder.stop();
    else void on.begin(source);
    onOpen();
  });
  useEffect(() => {
    if (isStartAsked()) void on.begin(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: the key was pressed before this was here
  }, []);

  // While the window is closed, what the recorder has to say would be seen by nobody
  useEffect(() => {
    if (remark && !isOpen) notify(remark.text, {tone: 'error'});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each thing it says
  }, [remark]);

  const hasSomething = isRunning || unsaved.length > 0;
  useEffect(() => {
    if (!hasSomething) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [hasSomething]);

  // Another page of this site is opened, which nothing can ask about: what there is becomes files
  const rescue = useRef(() => undefined as void);
  rescue.current = () => {
    const last = recorder.finish();
    const all = last ? [...unsaved, {...last, name: nameFor(last.startedAt)}] : unsaved;
    all.forEach(take => download(take.blob, fileName(take.name, take.startedAt)));
  };
  useEffect(() => () => rescue.current(), []);

  const stopAndShow = () => {
    recorder.stop();
    onOpen();
  };
  if (!isOpen) return hasSomething ? <Pill onOpen={onOpen} onSave={on.save} onStop={stopAndShow} recorder={recorder} unsaved={unsaved} /> : null;

  const others = unsaved.filter(take => take !== shown);
  const choose = (next: Source) => {
    setWanted(next);
    if (remark?.isError) say(null);
    try {
      localStorage.setItem(SOURCE_KEY, next);
    } catch {
      // It counts for now, then
    }
  };
  return (
    <Window
      Icon={Mic}
      actions={
        isRunning && (
          <button aria-label="Minimise" className={ui.iconBtn} data-tip="Go on in a small bar" onClick={onClose} type="button">
            <Minus />
          </button>
        )
      }
      label="Record audio"
      onClose={onClose}
      title="Record audio"
      width="460px">
      <div className={styles.body}>
        {isRunning ? <Running keys={keys} recorder={recorder} waiting={unsaved.length} /> : shown ? <TakeView key={shown.id} on={on} take={shown} /> : <Ready keys={keys} source={source} />}
        {remark && (
          <RemarkLine onClose={() => say(null)} remark={remark}>
            {remark.canUseMic && (
              <button className={`${ui.btn} ${ui.outline}`} onClick={() => void on.begin('mic')} type="button">
                Microphone only
              </button>
            )}
          </RemarkLine>
        )}
        {!isRunning && others.length > 0 && (
          <OtherTakes onShow={takes.show} takes={others} title={shown ? 'Also not saved yet' : 'Not saved yet'} />
        )}
      </div>
      <footer className={styles.foot}>
        {isRunning ? (
          <Controls isPaused={phase === 'paused'} onPause={recorder.pause} onStop={recorder.stop} />
        ) : (
          <>
            {canShareSound() && <Segments label="What to record" onChange={choose} options={SOURCES} value={source} />}
            <button
              aria-busy={isAsking}
              className={`${ui.btn} ${shown && !shown.savedAs ? ui.outline : ui.primary} ${styles.main}`}
              key="start"
              onClick={() => void on.begin(source)}
              type="button">
              <Mic />
              {isAsking ? 'Waiting for the browser…' : shown ? 'Record another' : 'Start recording'}
            </button>
          </>
        )}
      </footer>
    </Window>
  );
}

function Controls({isPaused, onPause, onStop}: {isPaused: boolean; onPause: () => void; onStop: () => void}) {
  const first = useRef<HTMLButtonElement>(null);
  // The button that was pressed to start is gone: the keyboard goes to the one that does no harm
  useEffect(() => {
    if (document.activeElement === document.body) first.current?.focus({preventScroll: true});
  }, []);
  return (
    <>
      <button className={`${ui.btn} ${ui.outline} ${styles.main}`} onClick={onPause} ref={first} type="button">
        {isPaused ? <Play /> : <Pause />}
        {isPaused ? 'Resume' : 'Pause'}
      </button>
      <button className={`${ui.btn} ${ui.primary} ${styles.main}`} key="stop" onClick={onStop} type="button">
        <Square className={styles.stop} />
        Stop
      </button>
    </>
  );
}
