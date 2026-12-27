'use client';
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

const LEAST = 0.4;
/** On a phone it opens large enough to read; Fit shows all of it */
const READABLE = 0.75;
const MOST = 1.6;
const within = (zoom: number) => Math.min(MOST, Math.max(LEAST, zoom));

/** The size of the chart and which part of it is seen: buttons, Ctrl and the wheel, two fingers, or dragging it along. */
export function useCanvas(opening: number) {
  const canvas = useRef<HTMLDivElement>(null);
  /** What is on it, as large as it is on the screen */
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const now = useRef(1);
  const held = useRef<{left: number; top: number; x: number; y: number} | null>(null);

  /** What is at this point (or else in the middle) stays there. */
  const zoomTo = useCallback((next: number, x?: number, y?: number) => {
    const box = canvas.current?.getBoundingClientRect();
    const all = stage.current?.getBoundingClientRect();
    const to = within(next);
    if (!box || !all || to === now.current) return;
    const at = {x: x ?? box.left + box.width / 2, y: y ?? box.top + box.height / 2};
    held.current = {...at, left: (at.x - all.left) / now.current, top: (at.y - all.top) / now.current};
    now.current = to;
    setZoom(to);
  }, []);
  useLayoutEffect(() => {
    const at = held.current;
    const all = stage.current?.getBoundingClientRect();
    held.current = null;
    if (!at || !all || !canvas.current) return;
    canvas.current.scrollLeft += all.left + at.left * zoom - at.x;
    canvas.current.scrollTop += all.top + at.top * zoom - at.y;
  }, [zoom]);
  const step = useCallback((by: number) => zoomTo(Math.round((now.current + by) * 10) / 10), [zoomTo]);

  /** As large as fits across, but never larger than normal. */
  const fit = useCallback((least = LEAST) => {
    const box = canvas.current;
    const all = stage.current;
    if (!box || !all) return;
    const width = all.offsetWidth / now.current;
    now.current = Math.min(1, Math.max(least, Math.floor(((box.clientWidth - 16) / width) * 20) / 20));
    setZoom(now.current);
    requestAnimationFrame(() => box.scrollTo((box.scrollWidth - box.clientWidth) / 2, 0));
  }, []);
  useLayoutEffect(() => fit(window.innerWidth <= 760 ? READABLE : LEAST), [fit, opening]);

  useEffect(() => {
    const box = canvas.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(now.current * Math.exp(Math.min(24, Math.max(-24, -e.deltaY)) / 100), e.clientX, e.clientY);
    };
    let from: {gap: number; zoom: number} | null = null;
    const gapOf = ([a, b]: Touch[]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const onTouchStart = (e: TouchEvent) => {
      from = e.touches.length === 2 ? {gap: gapOf(Array.from(e.touches)), zoom: now.current} : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const fingers = Array.from(e.touches);
      if (!from || fingers.length !== 2) return;
      e.preventDefault();
      zoomTo((from.zoom * gapOf(fingers)) / from.gap, (fingers[0].clientX + fingers[1].clientX) / 2, (fingers[0].clientY + fingers[1].clientY) / 2);
    };
    box.addEventListener('wheel', onWheel, {passive: false});
    box.addEventListener('touchstart', onTouchStart, {passive: true});
    box.addEventListener('touchmove', onTouchMove, {passive: false});
    return () => {
      box.removeEventListener('wheel', onWheel);
      box.removeEventListener('touchstart', onTouchStart);
      box.removeEventListener('touchmove', onTouchMove);
    };
  }, [zoomTo]);

  // Holding the empty part (while only looking, any part) moves the chart along with the mouse
  const grab = useMemo(() => {
    let from: {left: number; top: number; x: number; y: number} | null = null;
    let isMoved = false;
    const stop = (e: React.PointerEvent<HTMLElement>) => {
      from = null;
      e.currentTarget.removeAttribute('data-held');
    };
    return {
      // It was moved, not clicked
      onClickCapture(e: React.MouseEvent) {
        if (!isMoved) return;
        isMoved = false;
        e.preventDefault();
        e.stopPropagation();
      },
      onPointerCancel: stop,
      onPointerDown(e: React.PointerEvent<HTMLElement>) {
        isMoved = false;
        const box = e.currentTarget;
        const isOnBar = e.target === box && (e.nativeEvent.offsetX > box.clientWidth || e.nativeEvent.offsetY > box.clientHeight);
        if (e.pointerType !== 'mouse' || e.button !== 0 || isOnBar || (e.target as Element).closest('[draggable="true"]')) return;
        from = {left: box.scrollLeft, top: box.scrollTop, x: e.clientX, y: e.clientY};
      },
      onPointerMove(e: React.PointerEvent<HTMLElement>) {
        if (!from) return;
        if (!(e.buttons & 1)) return stop(e);
        const box = e.currentTarget;
        const by = {x: e.clientX - from.x, y: e.clientY - from.y};
        if (!isMoved) {
          if (Math.hypot(by.x, by.y) < 4) return;
          isMoved = true;
          box.setPointerCapture(e.pointerId);
          box.setAttribute('data-held', '');
        }
        box.scrollLeft = from.left - by.x;
        box.scrollTop = from.top - by.y;
      },
      onPointerUp(e: React.PointerEvent<HTMLElement>) {
        stop(e);
        // The click that belongs to it comes right away; a later one is meant
        setTimeout(() => {
          isMoved = false;
        });
      },
    };
  }, []);
  return {canvas, fit, grab, stage, step, zoom, zoomTo};
}
export type Canvas = ReturnType<typeof useCanvas>;
