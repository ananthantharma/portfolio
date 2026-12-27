'use client';
import React, {useCallback, useRef, useState} from 'react';

import styles from './Resizer.module.css';

interface Props {
  /** Which edge of the resized part it is on */
  edge: 'left' | 'right';
  label: string;
  max: number;
  min: number;
  /** The CSS variable with the width, set on `target` */
  name: string;
  /** null: back to the usual width */
  onChange: (width: number | null) => void;
  target: React.RefObject<HTMLElement>;
  width: number;
}

/** The edge of a column: drag it, nudge it with the arrow keys, double-click for the usual width. */
const Resizer = React.memo(function Resizer({edge, label, max, min, name, onChange, target, width}: Props) {
  const drag = useRef<{column: HTMLElement; from: number; now: number; x: number} | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const wider = edge === 'right' ? 1 : -1;
  const start = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const column = e.currentTarget.parentElement;
    if (e.button !== 0 || !column) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // As wide as it really is: there may be less room than was asked for
    drag.current = {column, from: column.offsetWidth, now: column.offsetWidth, x: e.clientX};
    setIsDragging(true);
  }, []);
  const move = useCallback(
    (e: React.PointerEvent) => {
      if (!drag.current) return;
      drag.current.now = Math.min(max, Math.max(min, drag.current.from + (e.clientX - drag.current.x) * wider));
      // Straight to the page while dragging; React hears about it at the end
      target.current?.style.setProperty(name, `${drag.current.now}px`);
    },
    [max, min, name, target, wider],
  );
  const stop = useCallback(() => {
    if (!drag.current) return;
    const {column, from, now} = drag.current;
    drag.current = null;
    setIsDragging(false);
    if (now !== from) onChange(Math.round(Math.min(now, column.offsetWidth)));
  }, [onChange]);
  const nudge = useCallback(
    (e: React.KeyboardEvent) => {
      const by = e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0;
      if (!by) return;
      e.preventDefault();
      onChange(Math.min(max, Math.max(min, width + by * wider)));
    },
    [max, min, onChange, wider, width],
  );
  const reset = useCallback(() => onChange(null), [onChange]);
  return (
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={width}
      className={styles.resizer}
      data-edge={edge}
      data-on={isDragging}
      onDoubleClick={reset}
      onKeyDown={nudge}
      onPointerCancel={stop}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      role="separator"
      tabIndex={0}
    />
  );
});

export default Resizer;
