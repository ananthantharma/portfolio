'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small pieces that draw themselves again */
import {X} from 'lucide-react';
import React, {useEffect, useReducer, useRef} from 'react';

import ui from '../shell/ui.module.css';
import {useIsOnTop} from '../shell/Window';
import styles from './Record.module.css';
import type {Remark} from './useRecorder';

/** Something read a few times a second, without drawing the window again. */
export function Ticking({isOn, read}: {isOn: boolean; read: () => React.ReactNode}) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!isOn) return;
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [isOn]);
  return <>{read()}</>;
}

/** What went wrong, or is worth knowing, beside the button it is about. */
export function RemarkLine({children, onClose, remark}: {children?: React.ReactNode; onClose?: () => void; remark: Remark}) {
  return (
    <div className={styles.remark} data-error={remark.isError} role={remark.isError ? 'alert' : 'note'}>
      <p>{remark.text}</p>
      {children}
      {onClose && (
        <button aria-label="Hide this" className={`${ui.iconBtn} ${ui.small}`} onClick={onClose} type="button">
          <X />
        </button>
      )}
    </div>
  );
}

/** The space bar in a window, unless a button or a field has the keyboard. */
export function useSpace(onPress: () => void) {
  const isOnTop = useIsOnTop();
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat || e.defaultPrevented || !isOnTop()) return;
      if (e.target instanceof Element && e.target.closest('button, a, input:not([type="range"]), textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOnTop]);
}
