'use client';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import ui from './ui.module.css';
import {useOnlyOne} from './useOnlyOne';

type Tip = {el: HTMLElement; keys?: string; text: string};

/**
 * One tooltip for the whole page: any element with `data-tip` shows it (and `data-tip-keys`
 * its shortcut). The first waits a moment, the next ones follow at once. Never on touch.
 */
const Tooltips = React.memo(function Tooltips() {
  return useOnlyOne('tooltips') ? <TheTooltip /> : null;
});

const TheTooltip = React.memo(function TheTooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [style, setStyle] = useState<React.CSSProperties>({visibility: 'hidden'});
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const lastShown = useRef(0);

  useEffect(() => {
    const find = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null);
    const show = (el: HTMLElement, wait: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (!el.isConnected || !el.dataset.tip) return;
        lastShown.current = Date.now();
        setTip({el, keys: el.dataset.tipKeys, text: el.dataset.tip});
      }, wait);
    };
    const hide = () => {
      clearTimeout(timer.current);
      setTip(prev => {
        if (prev) lastShown.current = Date.now();
        return null;
      });
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = find(e.target);
      if (!el) return hide();
      show(el, Date.now() - lastShown.current < 400 ? 0 : 450);
    };
    const onFocus = (e: FocusEvent) => {
      const el = find(e.target);
      // On a phone there is no keyboard to move with: a tap would leave its hint behind
      if (el?.matches(':focus-visible') && window.matchMedia('(hover: hover)').matches) show(el, 200);
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('scroll', hide, true);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !box.current) return;
    const at = tip.el.getBoundingClientRect();
    const {offsetHeight: h, offsetWidth: w} = box.current;
    if (tip.el.dataset.tipSide === 'right') {
      setStyle({left: at.right + 8, top: at.top + at.height / 2 - h / 2});
      return;
    }
    const left = Math.max(8, Math.min(at.left + at.width / 2 - w / 2, window.innerWidth - w - 8));
    const top = at.bottom + 7 + h > window.innerHeight ? at.top - h - 7 : at.bottom + 7;
    setStyle({left, top});
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div aria-hidden className={ui.tip} ref={box} style={style}>
      {tip.text}
      {tip.keys && <kbd>{tip.keys}</kbd>}
    </div>,
    document.body,
  );
});

export default Tooltips;
