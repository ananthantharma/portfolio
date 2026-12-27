'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small, short-lived pieces of UI */
import {Check} from 'lucide-react';
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {useLayer} from './backCloses';
import {isTyping} from './keys';
import ui from './ui.module.css';

export type IconType = React.ComponentType<{className?: string}>;

export type MenuEntry =
  | {
      kind?: 'item';
      label: string;
      onSelect: () => void;
      Icon?: IconType;
      /** Small text on the right (a shortcut, a count) */
      hint?: string;
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      /** A small round mark in this colour, in front */
      dot?: string;
      /** How the label itself looks (a heading's size, a font) */
      look?: React.CSSProperties;
      /** One of several that can be ticked: the menu stays open */
      stays?: boolean;
    }
  | {kind: 'separator'}
  | {kind: 'heading'; label: string}
  | false
  | null
  | undefined;

/** Where a menu hangs from: a button, or a point (right-click). */
export type Anchor = HTMLElement | {x: number; y: number};

const GAP = 6;
const EDGE = 8;

function rectOf(anchor: Anchor) {
  if (anchor instanceof HTMLElement) return anchor.getBoundingClientRect();
  return {left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0};
}

/**
 * A small panel that hangs from a button or a point, kept inside the window. It is drawn at
 * the end of <body>, so no scrolling list can cut it off. On phones it's a sheet at the bottom.
 */
export function Popover({
  align = 'start',
  anchor,
  children,
  className,
  label,
  onClose,
  role = 'dialog',
  sheet = true,
  width,
}: {
  align?: 'start' | 'end';
  anchor: Anchor;
  children: React.ReactNode;
  className?: string;
  label: string;
  onClose: () => void;
  role?: 'dialog' | 'menu';
  sheet?: boolean;
  width?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Not `visibility`: a field in here couldn't take the keyboard as it appears
  const [style, setStyle] = useState<React.CSSProperties>({opacity: 0, width});
  const close = useRef(onClose);
  close.current = onClose;
  useLayer(onClose);
  // Where the keyboard was before a field in here took it
  const [opener] = useState(() => (anchor instanceof HTMLElement ? anchor : (document.activeElement as HTMLElement | null)));

  // Its button says that it is open, unless it does so by itself
  useEffect(() => {
    if (!(anchor instanceof HTMLButtonElement) || anchor.hasAttribute('aria-expanded')) return undefined;
    anchor.setAttribute('aria-expanded', 'true');
    return () => anchor.removeAttribute('aria-expanded');
  }, [anchor]);

  const place = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const at = rectOf(anchor);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = align === 'end' ? at.right - w : at.left;
    left = Math.max(EDGE, Math.min(left, window.innerWidth - w - EDGE));
    const below = window.innerHeight - at.bottom - GAP - EDGE;
    const above = at.top - GAP - EDGE;
    const up = h > below && above > below;
    const top = up ? Math.max(EDGE, at.top - GAP - h) : Math.min(at.bottom + GAP, Math.max(EDGE, window.innerHeight - h - EDGE));
    setStyle({left, top, width, ['--from' as string]: `${up ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`});
  }, [align, anchor, width]);

  useLayoutEffect(place, [place]);

  // Content that loads or grows (icons, a longer list) can't push the panel off the screen
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [place]);

  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (box.current?.contains(target) || (target instanceof Element && !!target.closest('[data-n-pop]')));
    const onDown = (e: PointerEvent) => {
      if (inside(e.target)) return;
      // The button that opened it closes it again through its own click
      if (anchor instanceof HTMLElement && e.target instanceof Node && anchor.contains(e.target)) return;
      close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      close.current();
    };
    // Only when what it belongs to moves away: another list may scroll, and a scroll from just before is still on its way
    const from = rectOf(anchor);
    const onScroll = (e: Event) => {
      if (inside(e.target)) return;
      const at = rectOf(anchor);
      if (!(anchor instanceof Element) || Math.abs(at.top - from.top) > 1 || Math.abs(at.left - from.left) > 1) close.current();
    };
    const onResize = () => close.current();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    const el = box.current;
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      // Gone from the page: the keyboard goes back to where it was, unless the choice moved it somewhere else
      if (!el?.isConnected && opener?.isConnected && document.activeElement === document.body) opener.focus({preventScroll: true});
    };
  }, [anchor, opener]);

  return createPortal(
    <>
      {sheet && <div className={ui.shade} onClick={onClose} />}
      <div
        aria-label={label}
        className={`${ui.pop} ${className || ''}`}
        data-n-pop
        data-sheet={sheet}
        onContextMenu={e => e.preventDefault()}
        ref={box}
        role={role}
        style={style}
        tabIndex={-1}>
        {children}
      </div>
    </>,
    document.body,
  );
}

/** Pressing the mouse here doesn't take the keyboard away from where it is. */
export const stay = (e: React.MouseEvent) => {
  if (!(e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) e.preventDefault();
};

/** A menu with arrow keys, first-letter jumps and Esc. */
export function Menu({
  align,
  anchor,
  entries,
  focusFirst = false,
  isQuiet = false,
  label,
  onClose,
  width,
}: {
  align?: 'start' | 'end';
  anchor: Anchor;
  entries: MenuEntry[];
  /** Opened with the keyboard: start on the first choice */
  focusFirst?: boolean;
  /** Leaves the keyboard where it is (in the text being written), and stays by its button on phones */
  isQuiet?: boolean;
  label: string;
  onClose: () => void;
  /** Without it the menu is as wide as its longest choice, within reason */
  width?: number;
}) {
  const list = useRef<HTMLDivElement>(null);
  const items = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);

  useEffect(() => {
    const panel = list.current?.parentElement;
    if (focusFirst) (list.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]') || items()[0])?.focus();
    else if (!isQuiet) panel?.focus({preventScroll: true});
  }, [focusFirst, isQuiet]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => {
      e.preventDefault();
      all[(i + all.length) % all.length]?.focus();
    };
    e.stopPropagation();
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at < 0 ? all.length - 1 : at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Tab') {
      e.preventDefault();
      onClose();
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const letter = e.key.toLowerCase();
      const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find(b => b.textContent?.trim().toLowerCase().startsWith(letter));
      next?.focus();
    }
  };

  return (
    <Popover align={align} anchor={anchor} label={label} onClose={onClose} role="menu" sheet={!isQuiet} width={width}>
      <div className={ui.menu} data-fits={width === undefined || undefined} onKeyDown={onKeyDown} onMouseDown={isQuiet ? stay : undefined} ref={list}>
        {entries.map((entry, i) => {
          if (!entry) return null;
          if (entry.kind === 'separator') return <hr key={`s${i}`} />;
          if (entry.kind === 'heading')
            return (
              <div className={ui.menuHeading} key={`h${i}`} role="presentation">
                {entry.label}
              </div>
            );
          const {Icon, checked, danger, disabled, dot, hint, label: text, look, onSelect, stays} = entry;
          return (
            <button
              aria-checked={checked}
              data-danger={danger || undefined}
              disabled={disabled}
              key={text + i}
              onClick={() => {
                if (!stays) onClose();
                onSelect();
              }}
              role={checked === undefined ? 'menuitem' : stays ? 'menuitemcheckbox' : 'menuitemradio'}
              tabIndex={-1}
              type="button">
              {Icon && <Icon />}
              {dot && <i style={{background: dot}} />}
              <span style={look}>{text}</span>
              {hint && <small>{hint}</small>}
              {checked && <Check data-check />}
            </button>
          );
        })}
      </div>
    </Popover>
  );
}

/**
 * One menu for a whole list: rows call `open(event, entries, label)` from their "…" button,
 * a right-click or the keyboard, and render `menu` once.
 */
export function useMenu() {
  const [state, setState] = useState<{align?: 'start' | 'end'; anchor: Anchor; at: number; entries: MenuEntry[]; focusFirst: boolean; label: string} | null>(null);
  const count = useRef(0);
  const close = useCallback(() => setState(null), []);
  const open = useCallback((e: React.MouseEvent | React.KeyboardEvent, entries: MenuEntry[], label: string, align: 'start' | 'end' = 'start') => {
    // In a field, a right-click is for the browser's own menu: spelling, paste
    if (e.type === 'contextmenu' && isTyping(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    // A real right-click hangs from the pointer; the Menu key and buttons hang from the element
    const byPointer = e.type === 'contextmenu' && 'clientX' in e && (e.clientX !== 0 || e.clientY !== 0) && e.button === 2;
    const anchor: Anchor = byPointer ? {x: (e as React.MouseEvent).clientX, y: (e as React.MouseEvent).clientY} : target;
    const byKeyboard = e.type.startsWith('key') || (e.type === 'click' && (e as React.MouseEvent).detail === 0) || (e.type === 'contextmenu' && !byPointer);
    count.current += 1;
    const at = count.current;
    setState(prev => (prev && prev.anchor === target ? null : {align, anchor, at, entries, focusFirst: byKeyboard, label}));
  }, []);
  /** A second menu in the place of the first: call it from one of its choices. */
  const next = useCallback((anchor: Anchor, entries: MenuEntry[], label: string, align: 'start' | 'end' = 'start') => {
    count.current += 1;
    setState({align, anchor, at: count.current, entries, focusFirst: true, label});
  }, []);
  const menu = state ? <Menu {...state} key={state.at} onClose={close} /> : null;
  return {anchor: state?.anchor ?? null, close, menu, next, open};
}
