'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {Mp3} from './mp3';

/** The computer's sound and the microphone, or one of them */
export type Source = 'both' | 'mic' | 'system';
export type Phase = 'asking' | 'idle' | 'paused' | 'recording';

/** What the recorder has to say: something went wrong, or is worth knowing while it goes on. */
export interface Remark {
  /** The microphone alone would work */
  canUseMic?: boolean;
  isError: boolean;
  text: string;
}
export interface Recorded {
  blob: Blob;
  levels: number[];
  seconds: number;
  startedAt: Date;
}
interface Running {
  context: AudioContext;
  mp3: Mp3;
  processor: ScriptProcessorNode;
  /** What is really being recorded: without a microphone, only the computer */
  source: Source;
  /** Held on to, so that the browser doesn't clear them away while they are in use */
  sources: MediaStreamAudioSourceNode[];
  startedAt: Date;
  streams: MediaStream[];
}

const NO_LEVELS: number[] = [];
const SILENCE = 0.003;

/** Phones can't share the sound they play. */
export const canShareSound = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** Something the person can do something about */
class Refusal extends Error {
  constructor(
    text: string,
    readonly canUseMic = false,
  ) {
    super(text);
  }
}
const NO_SOUND = 'No computer sound was shared. Start again, pick Entire screen and switch on “Also share system audio”.';

async function shareSound(isBoth: boolean) {
  let screen: MediaStream;
  try {
    // Chrome only shares sound together with a picture
    screen = await navigator.mediaDevices.getDisplayMedia({audio: {autoGainControl: false, echoCancellation: false, noiseSuppression: false}, video: true});
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') throw new Refusal('Nothing was shared, so nothing is being recorded. Start again and pick what to share.', isBoth);
    throw cause;
  }
  const sound = screen.getAudioTracks()[0];
  screen.getTracks().forEach(track => track !== sound && track.stop());
  if (!sound) throw new Refusal(NO_SOUND, isBoth);
  return new MediaStream([sound]);
}

async function openMicrophone() {
  try {
    return await navigator.mediaDevices.getUserMedia({audio: {autoGainControl: true, echoCancellation: true, noiseSuppression: true}});
  } catch (cause) {
    const name = cause instanceof DOMException ? cause.name : '';
    if (name === 'NotAllowedError') throw new Refusal('The microphone is blocked. Allow it for this site in the browser’s address bar, then try again.');
    if (name === 'NotFoundError') throw new Refusal('No microphone was found. Plug one in, then try again.');
    if (name === 'NotReadableError') throw new Refusal('Another program is using the microphone. Close it there, then try again.');
    throw cause;
  }
}

/**
 * Records the microphone, the computer's sound or both into one MP3. The window can be closed
 * meanwhile. `onEnd` is told when a recording ends by itself: sharing was stopped, the microphone is gone.
 */
export function useRecorder({onDone, onEnd}: {onDone: (recorded: Recorded) => void; onEnd: () => void}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [remark, setRemark] = useState<Remark | null>(null);
  const running = useRef<Running | null>(null);
  const isAsking = useRef(false);
  const isPaused = useRef(false);
  const isHere = useRef(true);
  const latest = useRef({onDone, onEnd});
  latest.current = {onDone, onEnd};

  /** Ends it, gives everything back, and returns what was recorded. */
  const finish = useCallback((): Recorded | null => {
    const now = running.current;
    if (!now) return null;
    running.current = null;
    now.processor.onaudioprocess = null;
    now.processor.disconnect();
    now.streams.forEach(stream => stream.getTracks().forEach(track => track.stop()));
    now.context.close().catch(() => undefined);
    const {levels, seconds} = now.mp3;
    return seconds ? {blob: now.mp3.finish(), levels, seconds, startedAt: now.startedAt} : null;
  }, []);

  const stop = useCallback(() => {
    if (!running.current) return;
    const recorded = finish();
    setPhase('idle');
    setRemark(recorded ? null : {isError: true, text: 'That was too short to keep.'});
    if (recorded) latest.current.onDone(recorded);
  }, [finish]);

  /** Whether it really began. */
  const start = useCallback(
    async (source: Source) => {
      if (running.current || isAsking.current) return false;
      isAsking.current = true;
      setPhase('asking');
      setRemark(null);
      const streams: MediaStream[] = [];
      const giveBack = () => streams.forEach(stream => stream.getTracks().forEach(track => track.stop()));
      let context: AudioContext | null = null;
      let isRunning = false;
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Refusal('This browser can’t record sound. Try it in a current Chrome, Edge or Safari.');
        const encoder = import('./mp3');
        encoder.catch(() => undefined);
        let note: Remark | null = null;
        let recorded = source;
        if (source !== 'mic') {
          streams.push(await shareSound(source === 'both'));
          const [track] = streams[0].getTracks();
          track.addEventListener('ended', () => {
            if (!running.current?.streams.includes(streams[0])) return;
            stop();
            setRemark(now => now || {isError: false, text: 'Sharing was stopped, so the recording ended here.'});
            latest.current.onEnd();
          });
        }
        if (source !== 'system' && isHere.current) {
          try {
            const microphone = await openMicrophone();
            streams.push(microphone);
            microphone.getTracks()[0]?.addEventListener('ended', () => {
              if (!running.current?.streams.includes(microphone)) return;
              if (source === 'both') {
                running.current.source = 'system';
                return setRemark({isError: false, text: 'The microphone stopped. The computer’s sound is still being recorded.'});
              }
              stop();
              setRemark(now => now || {isError: false, text: 'The microphone stopped, so the recording ended here.'});
              latest.current.onEnd();
            });
          } catch (cause) {
            if (source === 'mic') throw cause;
            recorded = 'system';
            note = {isError: false, text: 'Recording the computer’s sound only: the microphone is blocked, missing or in use.'};
          }
        }
        const {Mp3, SAMPLE_RATE} = await encoder;
        // The page was left while the browser was still asking
        if (!isHere.current) return false;
        if (source !== 'mic' && streams[0].getTracks()[0].readyState === 'ended') throw new Refusal('Sharing was stopped before the recording began. Start again.', source === 'both');

        context = new AudioContext({sampleRate: SAMPLE_RATE});
        if (context.state !== 'running') context.resume().catch(() => undefined);
        const processor = context.createScriptProcessor(4096, 1, 1);
        const mp3 = new Mp3();
        processor.onaudioprocess = e => {
          if (!isPaused.current) mp3.add(e.inputBuffer.getChannelData(0));
        };
        const sources = streams.map(stream => (context as AudioContext).createMediaStreamSource(stream));
        // Connected to the same place, they are mixed
        sources.forEach(each => each.connect(processor));
        // It only runs when it leads somewhere; what comes out of it is silence
        processor.connect(context.destination);
        isPaused.current = false;
        running.current = {context, mp3, processor, source: recorded, sources, startedAt: new Date(), streams};
        isRunning = true;
        setRemark(note);
        setPhase('recording');
      } catch (cause) {
        const text = cause instanceof Refusal ? cause.message : `It couldn’t start: ${cause instanceof Error && cause.message ? cause.message : 'the browser didn’t say why'}. Try again.`;
        setRemark({canUseMic: cause instanceof Refusal && cause.canUseMic, isError: true, text});
        setPhase('idle');
      } finally {
        isAsking.current = false;
        if (!isRunning) {
          giveBack();
          context?.close().catch(() => undefined);
        }
      }
      return isRunning;
    },
    [stop],
  );

  const pause = useCallback(() => {
    if (!running.current) return;
    isPaused.current = !isPaused.current;
    setPhase(isPaused.current ? 'paused' : 'recording');
  }, []);

  // The page is left for another one of this site: whoever uses this takes the recording first
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  // A screen that goes to sleep takes the recording with it, on a phone within a minute
  const isRecording = phase === 'recording';
  useEffect(() => {
    if (!isRecording || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let isOver = false;
    const hold = async () => {
      if (document.visibilityState !== 'visible') return;
      running.current?.context.resume().catch(() => undefined);
      const next = await navigator.wakeLock.request('screen').catch(() => null);
      if (isOver) void next?.release();
      else lock = next;
    };
    void hold();
    // The browser lets go of it whenever another tab is in front
    document.addEventListener('visibilitychange', hold);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [isRecording]);

  /** What changes all the time: read by what draws it, so the window isn't redrawn with it. */
  const now = useMemo(
    () => ({
      bytes: () => running.current?.mp3.bytes ?? 0,
      isSilent: () => !!running.current && running.current.mp3.seconds > 5 && running.current.mp3.loudest < SILENCE,
      levels: () => running.current?.mp3.levels ?? NO_LEVELS,
      seconds: () => running.current?.mp3.seconds ?? 0,
      source: (): Source => running.current?.source ?? 'both',
    }),
    [],
  );
  return {finish, now, pause, phase, remark, say: setRemark, start, stop};
}
