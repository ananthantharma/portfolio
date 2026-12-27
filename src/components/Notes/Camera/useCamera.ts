'use client';
import type {MqttClient} from 'mqtt';
import {useCallback, useEffect, useRef, useState} from 'react';

/** `offline` is what the camera's server says about it; `stopped` is what can be seen: no new pictures. */
export type Phase = 'connecting' | 'error' | 'live' | 'offline' | 'stopped' | 'waiting';
interface Access {
  password: string;
  topicBase: string;
  url: string;
  username: string;
}

/** The camera sends pictures for a while after each time it is asked */
const ASK_EVERY = 10_000;
/** This long without a new picture, and it isn't live any more */
const STOPPED_AFTER = 3500;
/** This long without a first one, and something is probably wrong */
const LATE_AFTER = 12_000;

async function fetchAccess(): Promise<Access> {
  const res = await fetch('/api/notes/camera/mqtt-creds', {cache: 'no-store'});
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || `The server answered with ${res.status}.`);
  return body;
}

/**
 * The pictures of the camera, for as long as this is on the page. They come through a message
 * server, one JPEG at a time, and go straight into the <img> that `picture` is given to.
 */
export function useCamera() {
  const [phase, setPhase] = useState<Phase>('connecting');
  const [error, setError] = useState('');
  const [isLate, setIsLate] = useState(false);
  /** Pictures in the last second */
  const [pace, setPace] = useState(0);
  const [lastAt, setLastAt] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);
  const picture = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let isOver = false;
    let client: MqttClient | undefined;
    let asking: ReturnType<typeof setInterval> | undefined;
    let url = '';
    let command = '';
    let isOffline = false;
    /** When the pictures of the last second came, when the very last one did, and since when one is awaited */
    let times: number[] = [];
    let last = 0;
    let seenAt: Date | null = null;
    let since = performance.now();

    setPhase('connecting');
    setIsLate(false);
    setPace(0);
    setLastAt(null);
    const fail = (cause: unknown) => {
      if (isOver) return;
      setError(cause instanceof Error && cause.message ? cause.message : 'It didn’t say why.');
      setPhase('error');
    };
    const ask = () => {
      if (client?.connected && !isOver) client.publish(command, 'live', {qos: 0});
    };

    const connect = async () => {
      const access = await fetchAccess();
      // The ready-made browser build: the other one pulls in what only runs on a server
      const mqtt = (await import('mqtt/dist/mqtt.esm')).default;
      if (isOver) return;
      command = `${access.topicBase}/cmd`;
      const [frames, status] = [`${access.topicBase}/frame`, `${access.topicBase}/status`];
      client = mqtt.connect(access.url, {
        clean: true,
        clientId: `notes-web-${Math.random().toString(16).slice(2, 10)}`,
        connectTimeout: 10_000,
        password: access.password,
        protocolVersion: 4,
        reconnectPeriod: 3000,
        username: access.username,
      });
      client.on('connect', () => {
        if (isOver) return;
        // What it said before the interruption is told again
        isOffline = false;
        client?.subscribe([frames, status], {qos: 0});
        ask();
        // It connects again after every interruption
        clearInterval(asking);
        asking = setInterval(ask, ASK_EVERY);
        setPhase(now => (now === 'live' || now === 'stopped' ? now : 'waiting'));
      });
      client.on('reconnect', () => {
        if (!isOver) setPhase(now => (now === 'waiting' ? 'connecting' : now));
      });
      client.on('message', (topic: string, payload: Uint8Array) => {
        if (isOver) return;
        if (topic === status) {
          const wasOffline = isOffline;
          isOffline = new TextDecoder().decode(payload) !== 'online';
          if (isOffline === wasOffline) return;
          setPhase(isOffline ? 'offline' : 'waiting');
          setLastAt(seenAt);
          since = performance.now();
          // It is back: no need to wait for the next round
          if (!isOffline) ask();
        } else if (topic === frames) {
          isOffline = false;
          const next = URL.createObjectURL(new Blob([payload], {type: 'image/jpeg'}));
          if (picture.current) picture.current.src = next;
          URL.revokeObjectURL(url);
          url = next;
          seenAt = new Date();
          last = performance.now();
          times.push(last);
          setPhase('live');
        }
      });
      client.on('error', fail);
    };
    connect().catch(fail);

    const timer = setInterval(() => {
      const now = performance.now();
      times = times.filter(time => time > now - 1000);
      setPace(times.length);
      setIsLate(last < since && now - since > LATE_AFTER);
      if (!last || now - last < STOPPED_AFTER) return;
      setLastAt(seenAt);
      setPhase(is => (is === 'live' ? 'stopped' : is));
    }, 500);
    // A page in the background is slowed down, and asks too seldom to keep the pictures coming
    const onVisible = () => document.visibilityState === 'visible' && ask();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      isOver = true;
      clearInterval(asking);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      URL.revokeObjectURL(url);
      const old = client;
      if (!old?.connected) return void old?.end(true);
      // Closed at once, the connection would take the last word with it
      old.publish(command, 'stop', {qos: 0}, () => old.end());
      setTimeout(() => old.end(true), 1500);
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt(n => n + 1), []);
  return {error, isLate, lastAt, pace, phase, picture, retry};
}
