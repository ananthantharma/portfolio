'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small fields of one form */
import {X} from 'lucide-react';
import React, {useId, useLayoutEffect, useRef, useState} from 'react';

import ui from '../shell/ui.module.css';
import {Chip} from './bits';
import {MOST} from './chartApi';
import styles from './OrgChart.module.css';
import {isSame} from './people';

/** A text field as high as what is in it. */
export function Growing({className = '', value, ...props}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & {value: string}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [value]);
  return <textarea className={className} ref={field} rows={1} value={value} {...props} />;
}

/** A few short names in one field: Enter or a comma adds one, Backspace takes the last one away. */
export function Names({kind, label, onChange, suggestions, values}: {kind: 'bundle' | 'lob'; label: string; onChange: (values: string[]) => void; suggestions: string[]; values: string[]}) {
  const [typed, setTyped] = useState('');
  const id = useId();
  const add = (text: string) => {
    const next = [...values];
    for (const part of text.split(/[,;\t\n]/)) {
      const name = part.trim().slice(0, MOST.chip);
      // Written the way it already is on the chart, or it would count as another one
      if (name && !next.some(each => isSame(each, name))) next.push(suggestions.find(each => isSame(each, name)) || name);
    }
    if (next.length > values.length) onChange(next);
    setTyped('');
  };
  return (
    <div>
      <label htmlFor={id}>
        <span>{label}</span>
      </label>
      <div className={`${ui.field} ${styles.names}`}>
        {values.map(value => (
          <span className={styles.name} key={value}>
            <Chip kind={kind}>{value}</Chip>
            <button aria-label={`Remove ${value}`} onClick={() => onChange(values.filter(each => each !== value))} type="button">
              <X />
            </button>
          </span>
        ))}
        <input
          autoComplete="off"
          id={id}
          list={`${id}list`}
          onBlur={() => add(typed)}
          onChange={e => {
            const {inputType} = e.nativeEvent as InputEvent;
            // Picked from the list: that is all there is to say
            if ((!inputType || inputType === 'insertReplacementText') && suggestions.includes(e.target.value)) add(e.target.value);
            else setTyped(e.target.value);
          }}
          onKeyDown={e => {
            if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add(typed);
            } else if (e.key === 'Backspace' && !typed && values.length) onChange(values.slice(0, -1));
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text/plain');
            if (!/[,;\t\n]/.test(text)) return;
            e.preventDefault();
            add(typed + text);
          }}
          placeholder={values.length ? 'Add…' : 'Type a name, then Enter'}
          type="text"
          value={typed}
        />
        <datalist id={`${id}list`}>
          {suggestions
            .filter(each => !values.includes(each))
            .map(each => (
              <option key={each} value={each} />
            ))}
        </datalist>
      </div>
    </div>
  );
}

const withoutBullet = (line: string) => line.replace(/^\s*(?:[-–—•*·]|\d{1,2}[.)])\s+/, '').trim();
/** A list with one point per line: Enter starts the next one, Backspace at the start joins it with the one before. */
export function Points({label, onChange, values}: {label: string; onChange: (values: string[]) => void; values: string[]}) {
  const box = useRef<HTMLDivElement>(null);
  const goTo = useRef<{at: number; caret: number} | null>(null);
  useLayoutEffect(() => {
    if (!goTo.current) return;
    const {at, caret} = goTo.current;
    goTo.current = null;
    const field = box.current?.querySelectorAll('textarea')[at];
    field?.focus();
    field?.setSelectionRange(caret, caret);
  });
  const points = values.length ? values : [''];
  /** Puts these in the place of some of the points, and the cursor in one of them. */
  const put = (from: number, count: number, made: string[], at: number, caret: number) => {
    goTo.current = {at, caret};
    onChange([...points.slice(0, from), ...made, ...points.slice(from + count)]);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    const {selectionEnd: to, selectionStart: from, value} = e.currentTarget;
    const focus = (at: number) => box.current?.querySelectorAll('textarea')[at]?.focus();
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) put(i, 1, [value.slice(0, from), value.slice(to)], i + 1, 0);
    else if (e.key === 'Backspace' && !to && i > 0) put(i - 1, 2, [points[i - 1] + value], i - 1, points[i - 1].length);
    else if (e.key === 'Backspace' && !value && points.length > 1) put(0, 1, [], 0, 0);
    else if (e.key === 'ArrowUp' && !to && i > 0) focus(i - 1);
    else if (e.key === 'ArrowDown' && from === value.length && i < points.length - 1) focus(i + 1);
    else return;
    e.preventDefault();
  };
  return (
    <div aria-label={label} className={`${ui.field} ${styles.points}`} ref={box} role="group">
      {points.map((point, i) => (
        <div key={i}>
          <Growing
            aria-label={`${label}, point ${i + 1}`}
            maxLength={MOST.bullet}
            onChange={e => onChange(points.map((each, j) => (j === i ? e.target.value : each)))}
            onKeyDown={e => onKeyDown(e, i)}
            onPaste={e => {
              const lines = e.clipboardData.getData('text/plain').split(/\r?\n/).map(withoutBullet).filter(Boolean);
              if (lines.length < 2) return;
              e.preventDefault();
              const {selectionEnd: to, selectionStart: from, value} = e.currentTarget;
              const end = lines[lines.length - 1];
              const made = [value.slice(0, from) + lines[0], ...lines.slice(1, -1), end + value.slice(to)];
              put(i, 1, made.map(line => line.slice(0, MOST.bullet)), i + made.length - 1, end.length);
            }}
            placeholder={i ? '' : 'What are they working on?'}
            value={point}
          />
          {points.length > 1 && (
            <button aria-label={`Remove point ${i + 1}`} className={`${ui.iconBtn} ${ui.small}`} onClick={() => onChange(points.filter((_, j) => j !== i))} type="button">
              <X />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
