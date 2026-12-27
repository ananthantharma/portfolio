'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- what the window shows before and during a recording */
import React from 'react';

import ui from '../shell/ui.module.css';
import {RemarkLine, Ticking, useSpace} from './parts';
import styles from './Record.module.css';
import {clock, sizeText} from './save';
import type {Source, useRecorder} from './useRecorder';
import Wave from './Wave';

const nothing = () => [];
const WORDS: Record<Source, string> = {
  both: 'Computer and microphone in one MP3.',
  mic: 'Your microphone, as an MP3.',
  system: 'What the computer plays, as an MP3.',
};
const SILENT: Record<Source, string> = {
  both: 'No sound so far. Check that the microphone isn’t muted, and that system audio was shared.',
  mic: 'No sound so far. Check that the microphone isn’t muted.',
  system: 'No sound so far. If something is playing, start again and switch on “Also share system audio”.',
};

/** `keys` start and stop it; there are none where there is no keyboard */
type Keys = string | null;

/** Nothing recorded yet. */
export function Ready({keys, source}: {keys: Keys; source: Source}) {
  return (
    <section aria-label="New recording">
      <div className={styles.line}>
        <p className={styles.state} role="status">
          <i />
          Ready
        </p>
      </div>
      <b className={styles.time} data-empty role="timer">
        0:00
      </b>
      <Wave levels={nothing} />
      <p className={styles.words}>
        {WORDS[source]}
        {source !== 'mic' && (
          <>
            {' '}
            When the browser asks, pick <b>Entire screen</b> and switch on <b>Also share system audio</b>.
          </>
        )}
      </p>
      {keys && (
        <p className={styles.words}>
          <kbd className={ui.kbd}>{keys}</kbd> starts and stops it from anywhere on this page.
        </p>
      )}
    </section>
  );
}

/** While it records, or is paused. */
export function Running({keys, recorder: {now, pause, phase}, waiting}: {keys: Keys; recorder: ReturnType<typeof useRecorder>; waiting: number}) {
  const isPaused = phase === 'paused';
  useSpace(pause);
  return (
    <section aria-label="Recording">
      <div className={styles.line}>
        <p className={styles.state} data-is={phase} role="status">
          <i />
          {isPaused ? 'Paused' : 'Recording'}
        </p>
        <small>
          <Ticking isOn={!isPaused} read={() => sizeText(now.bytes())} />
        </small>
      </div>
      <b className={styles.time} role="timer">
        <Ticking isOn={!isPaused} read={() => clock(now.seconds())} />
      </b>
      <div data-is={phase}>
        <Wave isLive isMoving={!isPaused} levels={now.levels} />
      </div>
      <Ticking isOn={!isPaused} read={() => now.isSilent() && <RemarkLine remark={{isError: false, text: SILENT[now.source()]}} />} />
      <p className={styles.words}>Close this window and it goes on in a small bar.</p>
      {keys && (
        <p className={styles.words}>
          <kbd className={ui.kbd}>Space</kbd> pauses it, <kbd className={ui.kbd}>{keys}</kbd> stops it from anywhere.
        </p>
      )}
      {waiting > 0 && <p className={styles.words}>{waiting === 1 ? 'The recording before this one is kept, but not saved yet.' : `${waiting} earlier recordings are kept, but not saved yet.`}</p>}
    </section>
  );
}
