'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a frame; what is in it decides when to draw */
import {Maximize2, Minimize2, X} from 'lucide-react';
import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {useMedia} from '../useMedia';
import {pressEsc, useLayer} from './backCloses';
import {Feedback} from './feedback';
import type {IconType} from './Menu';
import Tooltips from './Tooltips';
import ui from './ui.module.css';
import styles from './Window.module.css';

/** The windows that are open, the top one last. Keys belong to the top one. */
const stack: symbol[] = [];
const TopContext = createContext<() => boolean>(() => !stack.length);
/** Whether nothing lies over the window (or page) this is part of: only then do its shortcuts work. */
export const useIsOnTop = () => useContext(TopContext);

/** The windows that lie beside the page, the one used last in front (all of them behind those that ask for an answer). */
const loose: HTMLElement[] = [];
function toFront(el: HTMLElement) {
  if (loose[loose.length - 1] === el) return;
  if (loose.includes(el)) loose.splice(loose.indexOf(el), 1);
  loose.push(el);
  loose.forEach((each, i) => (each.style.zIndex = `calc(var(--z-dialog) - ${loose.length - i})`));
}

/**
 * For what is in a window: every paste while it is the one in front, wherever the keyboard is. (When
 * what had the keyboard goes away, a paste reaches the page itself; it is still meant for this window.)
 */
export function usePasteAnywhere(onPaste: (e: Pasted) => void) {
  const isOnTop = useIsOnTop();
  const latest = useRef(onPaste);
  latest.current = onPaste;
  useEffect(() => {
    const listen = (e: ClipboardEvent) => {
      if (!e.defaultPrevented && isOnTop()) latest.current(e);
    };
    document.addEventListener('paste', listen);
    return () => document.removeEventListener('paste', listen);
  }, [isOnTop]);
}

type Guard = () => Promise<boolean>;
const GuardContext = createContext<React.MutableRefObject<Guard | null> | null>(null);
/** For what is in a window: asked before the window closes, whichever way. `false` keeps it open. */
export function useBeforeClose(guard: Guard) {
  const held = useContext(GuardContext);
  const latest = useRef(guard);
  latest.current = guard;
  useEffect(() => {
    if (!held) return;
    held.current = () => latest.current();
    return () => {
      held.current = null;
    };
  }, [held]);
}

const FIELDS = 'input, textarea, select, [contenteditable="true"]';
const REACHABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
const hasText = (field: Element) => ('value' in field ? !!(field as HTMLInputElement).value : !!field.textContent?.trim());

function readMax(key?: string) {
  try {
    return !!key && localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

/** What a paste brings, whether it came through React or straight from the browser. */
export type Pasted = Pick<ClipboardEvent, 'clipboardData' | 'preventDefault' | 'target'>;

export interface FrameControls {
  /** Whether it closed: something half written may keep it open */
  close: () => Promise<boolean>;
  isMax: boolean;
  toggleMax: () => void;
}

/** Moving a window by its heading. The heading always stays within reach. */
function useMoving(box: React.RefObject<HTMLElement>, isMax: boolean) {
  const at = useRef({x: 0, y: 0});
  const from = useRef<{home: {left: number; top: number}; width: number; x: number; y: number} | null>(null);
  const stop = () => {
    from.current = null;
  };
  return {
    onPointerCancel: stop,
    onPointerDown(e: React.PointerEvent) {
      if (isMax || e.button !== 0 || !box.current || (e.target instanceof Element && e.target.closest('button, a, input'))) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const {left, top, width} = box.current.getBoundingClientRect();
      from.current = {home: {left: left - at.current.x, top: top - at.current.y}, width, x: e.clientX - at.current.x, y: e.clientY - at.current.y};
    },
    onPointerMove(e: React.PointerEvent) {
      const start = from.current;
      if (!start || !box.current) return;
      const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
      at.current = {
        x: within(e.clientX - start.x, 120 - start.width - start.home.left, window.innerWidth - 120 - start.home.left),
        y: within(e.clientY - start.y, -start.home.top, window.innerHeight - 48 - start.home.top),
      };
      box.current.style.translate = `${at.current.x}px ${at.current.y}px`;
    },
    onPointerUp: stop,
  };
}

interface Props {
  /** Buttons beside the title */
  actions?: React.ReactNode;
  children: React.ReactNode | ((frame: FrameControls) => React.ReactNode);
  className?: string;
  /** Any CSS length; left out, the window is as high as what is in it */
  height?: string;
  Icon?: IconType;
  /** Lies beside the page instead of in front of it: move it by its heading, and go on using the page */
  isFree?: boolean;
  /** While something is running, Esc and a click beside the window don't close it */
  isBusy?: boolean;
  label: string;
  /** Offers full size, and remembers it under this name */
  maxKey?: string;
  onClose: () => void;
  /** Something pasted anywhere in the window */
  onPaste?: (e: Pasted) => void;
  subtitle?: React.ReactNode;
  /** Left out: what is in the window draws its own heading */
  title?: React.ReactNode;
  width?: string;
}

/**
 * The frame of every pop-up window: a heading with its buttons, and the content. Esc closes the
 * top one (in a field with text in it, Esc first leaves the field). It fills the screen on a phone.
 */
export default function Window({actions, children, className = '', height, Icon, isBusy = false, isFree = false, label, maxKey, onClose, onPaste, subtitle, title, width = '560px'}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [me] = useState(() => Symbol(label));
  // Asked for while it is first drawn: by the time it is there, a field in it may have the keyboard
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const inside = useRef<HTMLElement | null>(null);
  const [isMax, setIsMax] = useState(() => readMax(maxKey));
  const isOnTop = useCallback(() => (isFree ? !stack.length : stack[stack.length - 1] === me), [isFree, me]);
  const latest = useRef({isBusy, onClose, onPaste});
  latest.current = {isBusy, onClose, onPaste};
  const guard = useRef<Guard | null>(null);
  const close = useCallback(async () => {
    if (latest.current.isBusy || (guard.current && !(await guard.current()))) return false;
    latest.current.onClose();
    return true;
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!isFree) stack.push(me);
    if (!el?.contains(document.activeElement)) (inside.current?.isConnected ? inside.current : el)?.focus({preventScroll: true});
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !isOnTop()) return;
      const from = e.target instanceof Element ? e.target : null;
      if (isFree && !el?.contains(from)) return;
      // A question in front of this window has its own Esc
      if (from?.closest('dialog')) return;
      // Or the same key would also answer the question that closing may ask
      e.preventDefault();
      const field = from?.closest<HTMLElement>(FIELDS);
      if (field && hasText(field)) return el?.focus({preventScroll: true});
      void close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (!isFree) stack.splice(stack.indexOf(me), 1);
      inside.current = el?.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      // The keyboard goes back to where it was, unless something else took it
      if (opener?.isConnected && (document.activeElement === document.body || el?.contains(document.activeElement))) opener.focus({preventScroll: true});
    };
  }, [close, isFree, isOnTop, me, opener]);

  // On a phone it covers the page, so Back means this window there
  const isAlone = useMedia('(max-width: 600px)');
  useLayer(() => pressEsc(box.current), !isFree || isAlone);

  const toggleMax = useCallback(() => {
    setIsMax(now => {
      try {
        if (maxKey) localStorage.setItem(maxKey, String(!now));
      } catch {
        // storage unavailable
      }
      return !now;
    });
  }, [maxKey]);

  useEffect(() => {
    const el = box.current?.parentElement;
    if (!isFree || !el) return;
    const raise = () => toFront(el);
    raise();
    el.addEventListener('pointerdown', raise);
    return () => {
      el.removeEventListener('pointerdown', raise);
      loose.splice(loose.indexOf(el), 1);
    };
  }, [isFree]);

  useEffect(() => {
    // When what had the keyboard goes away, a paste reaches the page itself; it is still meant for the window in front
    const onLost = (e: ClipboardEvent) => {
      if (e.target !== document.body || !isOnTop() || (isFree && loose[loose.length - 1] !== box.current?.parentElement)) return;
      latest.current.onPaste?.(e);
    };
    document.addEventListener('paste', onLost);
    return () => document.removeEventListener('paste', onLost);
  }, [isFree, isOnTop]);

  const moving = useMoving(box, isMax);
  // Tab stays inside the window
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || e.defaultPrevented || !(e.target instanceof Node) || !box.current?.contains(e.target)) return;
    const all = Array.from(box.current.querySelectorAll<HTMLElement>(REACHABLE)).filter(el => el.getClientRects().length);
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (!edge || (document.activeElement !== edge && document.activeElement !== box.current)) return;
    if (document.activeElement === box.current && !e.shiftKey) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0]).focus();
  };

  return createPortal(
    <TopContext.Provider value={isOnTop}>
      <div
        className={styles.shade}
        data-free={isFree}
        onMouseDown={e => {
          if (e.target === e.currentTarget) void close();
        }}>
        <div
          aria-label={label}
          aria-modal={!isFree}
          className={`${styles.window} ${className}`}
          data-fit={!height}
          data-max={isMax}
          onKeyDown={isFree ? undefined : onKeyDown}
          onPaste={onPaste}
          ref={box}
          role="dialog"
          style={{['--w' as string]: width, ['--h' as string]: height || 'auto'}}
          tabIndex={-1}>
          {title !== undefined && (
            <header className={styles.head} onDoubleClick={isFree && maxKey ? e => !(e.target as Element).closest('button') && toggleMax() : undefined} {...(isFree ? moving : {})}>
              {Icon && <Icon className={styles.icon} />}
              <div>
                <h2>{title}</h2>
                {subtitle && <p>{subtitle}</p>}
              </div>
              {actions}
              {maxKey && <MaxButton isMax={isMax} onToggle={toggleMax} />}
              <CloseButton onClose={() => void close()} />
            </header>
          )}
          <GuardContext.Provider value={guard}>{typeof children === 'function' ? children({close, isMax, toggleMax}) : children}</GuardContext.Provider>
        </div>
      </div>
      <Tooltips />
      <Feedback />
    </TopContext.Provider>,
    document.body,
  );
}

export function MaxButton({isMax, onToggle}: {isMax: boolean; onToggle: () => void}) {
  const label = isMax ? 'Smaller window' : 'Full size';
  return (
    <button aria-label={label} className={`${ui.iconBtn} ${styles.max}`} data-tip={label} onClick={onToggle} type="button">
      {isMax ? <Minimize2 /> : <Maximize2 />}
    </button>
  );
}

export function CloseButton({onClose}: {onClose: () => void}) {
  return (
    <button aria-label="Close" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
      <X />
    </button>
  );
}
