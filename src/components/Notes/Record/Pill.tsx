'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small bar */
import {Maximize2, Pause, Play, Square} from 'lucide-react';
import React, {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';

import ui from '../shell/ui.module.css';
import {recordKeys} from './keys';
import {Ticking} from './parts';
import styles from './Pill.module.css';
import look from './Record.module.css';
import {clock} from './save';
import type {useRecorder} from './useRecorder';
import type {Take} from './useTakes';
import Wave from './Wave';

interface Props {
  onOpen: () => void;
  onSave: (take: Take) => void;
  onStop: () => void;
  recorder: ReturnType<typeof useRecorder>;
  unsaved: Take[];
}

/** The recorder while its window is closed: small, at the bottom, and out of the way of the notices. */
export default function Pill({onOpen, onSave, onStop, recorder: {now, pause, phase}, unsaved}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const isPaused = phase === 'paused';
  const isRunning = isPaused || phase === 'recording';

  useEffect(() => {
    const notices = document.getElementsByClassName(ui.toasts)[0];
    if (!notices) return;
    const watch = new ResizeObserver(([{contentRect}]) => box.current?.style.setProperty('--lift', `${contentRect.height && contentRect.height + 8}px`));
    watch.observe(notices);
    return () => watch.disconnect();
  }, []);

  return createPortal(
    <div aria-label="Recorder" className={styles.pill} ref={box} role="region">
      {isRunning ? (
        <>
          <span className={`${look.state} ${styles.state}`} data-is={phase}>
            <i />
            <b role="timer">
              <Ticking isOn={!isPaused} read={() => clock(now.seconds())} />
            </b>
          </span>
          <Ticking isOn={!isPaused} read={() => (now.isSilent() ? <span className={styles.hush}>No sound</span> : <Wave className={styles.mini} isLive isMoving={!isPaused} levels={now.levels} />)} />
          <button aria-label={isPaused ? 'Resume' : 'Pause'} className={ui.iconBtn} data-tip={isPaused ? 'Resume' : 'Pause'} onClick={pause} type="button">
            {isPaused ? <Play /> : <Pause />}
          </button>
          <button aria-label="Stop" className={ui.iconBtn} data-tip="Stop" data-tip-keys={recordKeys()} onClick={onStop} type="button">
            <Square className={look.stop} />
          </button>
        </>
      ) : (
        <>
          <span className={`${look.state} ${styles.state}`} data-is="done">
            <i />
            {unsaved.length > 1 ? `${unsaved.length} recordings not saved yet` : `Recording not saved yet, ${clock(unsaved[0].seconds)}`}
          </span>
          {unsaved.length === 1 && (
            <button className={`${ui.btn} ${ui.primary}`} onClick={() => onSave(unsaved[0])} type="button">
              Save
            </button>
          )}
        </>
      )}
      <button aria-label="Open the recorder" className={ui.iconBtn} data-tip="Open the recorder" onClick={onOpen} type="button">
        <Maximize2 />
      </button>
    </div>,
    document.body,
  );
}
