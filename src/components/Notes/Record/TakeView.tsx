'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one recording */
import {Check, Trash2, X} from 'lucide-react';
import React, {useEffect, useRef} from 'react';

import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import Player from './Player';
import look from './Record.module.css';
import {clock, sizeText} from './save';
import styles from './Take.module.css';
import type {Take} from './useTakes';

export interface TakeActions {
  discard: (take: Take) => void;
  rename: (take: Take, name: string) => void;
  save: (take: Take) => void;
}

/** A finished recording: listen, name it, save it. */
export default function TakeView({on, take}: {on: TakeActions; take: Take}) {
  const name = useRef<HTMLInputElement>(null);
  const isTouch = useMedia('(pointer: coarse)');
  const isSaved = !!take.savedAs;

  // Ready to be named: type, press Enter, saved
  useEffect(() => {
    if (!isTouch && !isSaved) name.current?.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it appears
  }, []);

  return (
    <section aria-label={take.name}>
      <div className={look.line}>
        <p className={look.state} data-is={isSaved ? 'saved' : 'done'} role="status">
          {isSaved ? <Check /> : <i />}
          <span>{isSaved ? `Saved as ${take.savedAs}` : 'Not saved yet'}</span>
        </p>
        <small>{sizeText(take.blob.size)}</small>
      </div>
      <b className={look.time} role="timer">
        {clock(take.seconds)}
      </b>
      <Player blob={take.blob} levels={take.levels} seconds={take.seconds} />
      <form
        className={styles.save}
        onSubmit={e => {
          e.preventDefault();
          on.save(take);
        }}>
        <label className={styles.name}>
          <input aria-label="Name" autoComplete="off" className={ui.field} enterKeyHint="done" onChange={e => on.rename(take, e.target.value)} ref={name} spellCheck={false} value={take.name} />
          <span>.mp3</span>
        </label>
        <button className={`${ui.btn} ${isSaved ? ui.outline : ui.primary}`} type="submit">
          {isSaved ? 'Save again' : 'Save MP3'}
        </button>
        <button aria-label={isSaved ? 'Clear' : 'Discard'} className={ui.iconBtn} data-tip={isSaved ? 'Clear' : 'Discard'} onClick={() => on.discard(take)} type="button">
          {isSaved ? <X /> : <Trash2 />}
        </button>
      </form>
    </section>
  );
}

/** The recordings that wait to be saved, beside the one that is shown. */
export function OtherTakes({onShow, takes, title}: {onShow: (id: string) => void; takes: Take[]; title: string}) {
  return (
    <section className={styles.others}>
      <h3>{title}</h3>
      <ul>
        {takes.map(take => (
          <li key={take.id}>
            <button onClick={() => onShow(take.id)} type="button">
              <span>{take.name}</span>
              <small>{clock(take.seconds)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
