/* eslint-disable react-memo/require-memo, react-memo/require-usememo */
'use client';

import React, {useEffect, useLayoutEffect, useRef} from 'react';

type Props = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Line breaks pasted in become spaces: a checklist item is one line of text, shown wrapped. */
export const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, ' ');

/**
 * A text box for one line of text that wraps long text onto as many lines as it needs and grows to fit,
 * so the whole item stays readable. Enter never adds a line break (it still reaches onKeyDown).
 */
export default function AutoGrowText({className = '', onInput, onKeyDown, ...rest}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };
  useLayoutEffect(fit, [rest.value, rest.defaultValue]);
  // Re-fit when the box gets wider or narrower (window resized, panel opened)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <textarea
      rows={1}
      {...rest}
      className={`resize-none overflow-hidden break-words ${className}`}
      onInput={e => {
        fit();
        onInput?.(e);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault();
        onKeyDown?.(e);
      }}
      ref={ref}
    />
  );
}
