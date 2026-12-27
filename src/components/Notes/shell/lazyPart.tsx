'use client';
/* eslint-disable react-memo/require-memo -- made once per part, each of which is memoized itself */
import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';

import {notify} from './feedback';
import styles from './lazyPart.module.css';
import ui from './ui.module.css';

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * A part of the page that is downloaded when it is first needed (or earlier, with `preload`).
 *
 * next/dynamic does the same, with two costs: React keeps its placeholder on screen for at least 300 ms, even when
 * the part is already there, and a part that can't be downloaded (offline, or a page left open while a new version
 * of the site went live) takes the whole page down with it.
 *
 * With `Waiting` the part has a place on the page: that is drawn until it arrives, and a failure is said there.
 * Without it, it's a window: a failure is said in a notice, and the window counts as closed.
 */
export default function lazyPart<P extends object>(load: () => Promise<React.ComponentType<P> | {default: React.ComponentType<P>}>, Waiting?: React.ComponentType) {
  let Part: React.ComponentType<P> | null = null;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  const start = () => {
    loading =
      loading ||
      load()
        // Once more by itself: often it's only a connection that was gone for a moment
        .catch(() => pause(700).then(load))
        .then(
          loaded => {
            Part = 'default' in loaded ? loaded.default : loaded;
            listeners.forEach(listener => listener());
          },
          error => {
            loading = null;
            throw error;
          },
        );
    return loading;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  function LazyPart(props: P) {
    const isLoaded = useSyncExternalStore(
      subscribe,
      () => !!Part,
      () => false,
    );
    const [hasFailed, setHasFailed] = useState(false);
    const latest = useRef(props as P & {isOpen?: boolean; onClose?: () => void});
    latest.current = props;
    const isWanted = latest.current.isOpen !== false;

    useEffect(() => {
      if (isLoaded || hasFailed || !isWanted) return undefined;
      let isHere = true;
      start().catch(() => {
        if (!isHere) return;
        if (Waiting) {
          setHasFailed(true);
          return;
        }
        notify('This couldn’t be opened. Check your connection, or reload the page if it has been open for a long time.', {
          action: {label: 'Reload', run: () => window.location.reload()},
          tone: 'error',
        });
        latest.current.onClose?.();
      });
      return () => {
        isHere = false;
      };
    }, [hasFailed, isLoaded, isWanted]);

    if (Part) return <Part {...props} />;
    if (!isWanted) return null;
    if (!Waiting)
      return (
        <div className={styles.opening} role="status">
          Opening…
        </div>
      );
    if (!hasFailed) return <Waiting />;
    return (
      <div className={styles.failed} role="alert">
        <p>This part of the page couldn’t be loaded. Check your connection, or reload the page if it has been open for a long time.</p>
        <span>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => setHasFailed(false)} type="button">
            Try again
          </button>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => window.location.reload()} type="button">
            Reload
          </button>
        </span>
      </div>
    );
  }
  /** Starts the download, so the part is there by the time it's asked for. */
  LazyPart.preload = () => void start().catch(() => undefined);
  return LazyPart;
}
