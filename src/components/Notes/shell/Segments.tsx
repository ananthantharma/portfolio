'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a handful of small buttons */
import React, {useRef} from 'react';

import type {IconType} from './Menu';
import ui from './ui.module.css';

interface Props<T extends string> {
  className?: string;
  label: string;
  onChange: (value: T) => void;
  /** With an icon, the label is shown as a tooltip */
  options: {count?: number; Icon?: IconType; id: T; label: string}[];
  value: T;
}

/** One of a few choices, side by side. The arrow keys move between them. */
export default function Segments<T extends string>({className = '', label, onChange, options, value}: Props<T>) {
  const box = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const by = {ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1}[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const at = (options.findIndex(o => o.id === value) + by + options.length) % options.length;
    onChange(options[at].id);
    box.current?.querySelectorAll('button')[at]?.focus();
  };
  return (
    <div aria-label={label} className={`${ui.segments} ${className}`} onKeyDown={onKeyDown} ref={box} role="radiogroup">
      {options.map(({count, Icon, id, label: text}) => (
        <button aria-checked={id === value} aria-label={Icon ? text : undefined} data-tip={Icon ? text : undefined} key={id} onClick={() => onChange(id)} role="radio" tabIndex={id === value ? 0 : -1} type="button">
          {Icon ? <Icon /> : text}
          {!!count && <small>{count}</small>}
        </button>
      ))}
    </div>
  );
}
