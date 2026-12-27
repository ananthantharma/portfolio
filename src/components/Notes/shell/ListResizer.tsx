'use client';
import React, {useCallback, useRef, useState} from 'react';

import styles from './frame.module.css';
import {LIST_WIDTH} from './useFrame';

/** The edge of the pages list: drag it, nudge it with the arrow keys, double-click for the usual width. */
const ListResizer = React.memo(function ListResizer({frame, onChange, width}: {frame: React.RefObject<HTMLElement>; onChange: (width: number | null) => void; width: number}) {
  const drag = useRef<{from: number; now: number; x: number} | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const start = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = {from: width, now: width, x: e.clientX};
      setIsDragging(true);
    },
    [width],
  );
  const move = useCallback(
    (e: React.PointerEvent) => {
      if (!drag.current) return;
      drag.current.now = Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, drag.current.from + e.clientX - drag.current.x));
      // Straight to the page while dragging; React hears about it at the end
      frame.current?.style.setProperty('--list', `${drag.current.now}px`);
    },
    [frame],
  );
  const stop = useCallback(() => {
    if (!drag.current) return;
    const {from, now} = drag.current;
    drag.current = null;
    setIsDragging(false);
    if (now !== from) onChange(now);
  }, [onChange]);
  const nudge = useCallback(
    (e: React.KeyboardEvent) => {
      const by = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0;
      if (!by) return;
      e.preventDefault();
      onChange(width + by);
    },
    [onChange, width],
  );
  const reset = useCallback(() => onChange(null), [onChange]);
  return (
    <div
      aria-label="Width of the pages list"
      aria-orientation="vertical"
      aria-valuemax={LIST_WIDTH.max}
      aria-valuemin={LIST_WIDTH.min}
      aria-valuenow={width}
      className={styles.resizer}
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

export default ListResizer;
