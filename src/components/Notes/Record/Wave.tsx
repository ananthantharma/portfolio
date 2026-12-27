'use client';
import React, {useEffect, useRef} from 'react';

import styles from './Record.module.css';

/** From one bar to the next, and how wide a bar is */
const EVERY = 4;
const WIDE = 2.5;

interface Props {
  className?: string;
  /** The newest sound comes in from the right. Otherwise the whole recording is shown at once. */
  isLive?: boolean;
  /** Draws it again and again: while recording, or playing */
  isMoving?: boolean;
  /** How loud it was, step by step, 0 to 1 */
  levels: () => number[];
  /** How far it has been played, 0 to 1. A new function draws it again. */
  played?: () => number;
}

/** The sound as a line of bars. It draws itself, so nothing around it has to be drawn again. */
const Wave = React.memo(function Wave({className = '', isLive = false, isMoving = false, levels, played}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const look = getComputedStyle(el);
    const [ink, empty] = [look.color, look.getPropertyValue('--n-line-strong')];
    // Follows the newest step softly, instead of jumping ten times a second
    let newest = levels().length;
    let frame = 0;

    const draw = () => {
      const [w, h, scale] = [el.clientWidth, el.clientHeight, window.devicePixelRatio || 1];
      const [across, down] = [Math.round(w * scale), Math.round(h * scale)];
      if (el.width !== across || el.height !== down) [el.width, el.height] = [across, down];
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.clearRect(0, 0, w, h);
      pen.lineCap = 'round';
      pen.lineWidth = WIDE;
      const bar = (x: number, level: number) => {
        // Speech is quiet beside the loudest there can be: the curve lifts it
        const tall = Math.max(0.01, level ** 0.6 * (h - WIDE));
        pen.beginPath();
        pen.moveTo(x, (h - tall) / 2);
        pen.lineTo(x, (h + tall) / 2);
        pen.stroke();
      };
      const all = levels();
      const count = Math.floor(w / EVERY);
      if (isLive) {
        newest = isCalm || newest > all.length ? all.length : newest + (all.length - newest) * 0.2;
        for (let i = Math.ceil(newest), least = i - count - 1; i >= least; i -= 1) {
          const isThere = i >= 0 && i < all.length;
          pen.strokeStyle = isThere ? ink : empty;
          bar(w - WIDE / 2 - (newest - i) * EVERY, isThere ? all[i] : 0);
        }
        return;
      }
      const done = (played?.() ?? 0) * w;
      pen.strokeStyle = all.length ? ink : empty;
      for (let i = 0; i < count; i += 1) {
        const from = Math.floor((i * all.length) / count);
        const to = Math.max(from + 1, Math.floor(((i + 1) * all.length) / count));
        let level = 0;
        for (let k = from; k < to && k < all.length; k += 1) level = Math.max(level, all[k]);
        pen.globalAlpha = !played || i * EVERY < done ? 1 : 0.38;
        bar(i * EVERY + WIDE / 2, level);
      }
      pen.globalAlpha = 1;
    };
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    if (isMoving) loop();
    else draw();
    const size = new ResizeObserver(draw);
    size.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
    };
  }, [isLive, isMoving, levels, played]);

  return <canvas aria-hidden className={`${styles.wave} ${className}`} ref={canvas} />;
});

export default Wave;
