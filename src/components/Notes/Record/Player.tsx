'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one player */
import {Pause, Play, Volume2, VolumeX} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import {useMedia} from '../useMedia';
import {useSpace} from './parts';
import {clock} from './save';
import styles from './Take.module.css';
import Wave from './Wave';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

/** Listening to a recording before it is saved: its line is also where to jump to. */
export default function Player({blob, levels, seconds}: {blob: Blob; levels: number[]; seconds: number}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string>();
  const [at, setAt] = useState(0);
  const [isOn, setIsOn] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const isTouch = useMedia('(pointer: coarse)');

  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  useEffect(() => {
    if (!audio.current) return;
    audio.current.muted = isMuted;
    audio.current.playbackRate = speed;
    audio.current.volume = volume;
  }, [isMuted, speed, url, volume]);

  const toggle = () => {
    if (!audio.current) return;
    if (audio.current.paused) audio.current.play().catch(() => setIsOn(false));
    else audio.current.pause();
  };
  useSpace(toggle);
  const jump = (to: number) => {
    if (!audio.current) return;
    const next = Math.min(seconds, Math.max(0, to));
    audio.current.currentTime = next;
    setAt(next);
  };
  const readLevels = useCallback(() => levels, [levels]);
  // Asked while it plays, and again whenever it moved
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const played = useCallback(() => (audio.current?.currentTime ?? 0) / seconds, [at, seconds]);

  return (
    <div className={styles.player}>
      {url && <audio onEnded={() => jump(0)} onPause={() => setIsOn(false)} onPlay={() => setIsOn(true)} onTimeUpdate={e => setAt(Math.min(seconds, e.currentTarget.currentTime))} preload="auto" ref={audio} src={url} />}
      <button aria-label={isOn ? 'Pause' : 'Play'} className={styles.play} data-tip={isOn ? 'Pause' : 'Play'} data-tip-keys="Space" onClick={toggle} type="button">
        {isOn ? <Pause /> : <Play />}
      </button>
      <div className={styles.track}>
        <Wave className={styles.bars} isMoving={isOn} levels={readLevels} played={played} />
        <input
          aria-label="Position"
          aria-valuetext={`${clock(at)} of ${clock(seconds)}`}
          max={seconds}
          min={0}
          onChange={e => jump(Number(e.target.value))}
          onKeyDown={e => {
            const by = {ArrowDown: -1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1}[e.key];
            if (!by) return;
            e.preventDefault();
            jump(at + by * (seconds > 60 ? 5 : 1));
          }}
          step="any"
          type="range"
          value={at}
        />
      </div>
      <div className={styles.sound}>
        <span>{clock(at)}</span>
        <button aria-label={`Speed ${speed}×`} data-tip="Speed" onClick={() => setSpeed(now => SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length])} type="button">
          {speed}×
        </button>
        <button aria-label={isMuted ? 'Sound on' : 'Mute'} data-tip={isMuted ? 'Sound on' : 'Mute'} onClick={() => setIsMuted(now => !now)} type="button">
          {isMuted || !volume ? <VolumeX /> : <Volume2 />}
        </button>
        {/* A phone has buttons for it */}
        {!isTouch && (
          <input
            aria-label="Volume"
            max={1}
            min={0}
            onChange={e => {
              setVolume(Number(e.target.value));
              setIsMuted(false);
            }}
            step={0.05}
            type="range"
            value={isMuted ? 0 : volume}
          />
        )}
      </div>
    </div>
  );
}
