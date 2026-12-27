'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a few short lines, there only while they are open */
import {ArrowDown, ArrowUp, Check, Plus, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import AutoGrowText, {oneLine} from '../../Tasks/AutoGrowText';
import type {Subtask} from '../../Tasks/types';
import styles from './Steps.module.css';

const LONGEST = 300;

interface Props {
  addLabel: string;
  /** In a form every letter counts at once; under a line, a step is saved when it is left */
  isDraft?: boolean;
  label: string;
  /** What is typed in the line that adds one */
  next: string;
  onChange: (steps: Subtask[]) => void;
  onNext: (text: string) => void;
  steps: Subtask[];
}
/** With the step that was typed but not added yet. */
export const withNext = (steps: Subtask[], next: string): Subtask[] => {
  const title = oneLine(next).trim();
  return title ? [...steps, {isCompleted: false, title}] : steps;
};

/** The steps of one reminder: tick, rename, move, remove and add them. */
export default function Steps({addLabel, isDraft = false, label, next, onChange, onNext, steps}: Props) {
  const add = () => {
    if (!next.trim()) return;
    onChange(withNext(steps, next));
    onNext('');
  };
  const change = (at: number, with_: Partial<Subtask>) => onChange(steps.map((step, i) => (i === at ? {...step, ...with_} : step)));
  const move = (from: number, to: number) => {
    const list = [...steps];
    list.splice(to, 0, ...list.splice(from, 1));
    onChange(list);
  };
  return (
    <div className={styles.steps}>
      {steps.length > 0 && (
        <ul aria-label={label}>
          {steps.map((step, i) => (
            <li data-done={step.isCompleted} key={step._id || `new-${i}`}>
              <button aria-label={`${step.isCompleted ? 'Not done' : 'Done'}: ${step.title}`} aria-pressed={step.isCompleted} className={styles.tick} onClick={() => change(i, {isCompleted: !step.isCompleted})} type="button">
                <Check strokeWidth={3.2} />
              </button>
              <StepText isDraft={isDraft} label={`Step ${i + 1}`} onChange={title => change(i, {title})} title={step.title} />
              <span className={styles.tools}>
                <button aria-label={`Move “${step.title}” up`} data-tip="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} type="button">
                  <ArrowUp />
                </button>
                <button aria-label={`Move “${step.title}” down`} data-tip="Move down" disabled={i === steps.length - 1} onClick={() => move(i, i + 1)} type="button">
                  <ArrowDown />
                </button>
                <button aria-label={`Remove “${step.title}”`} data-tip="Remove" onClick={() => onChange(steps.filter((_, j) => j !== i))} type="button">
                  <X />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <label className={styles.add}>
        <Plus />
        <input
          aria-label={addLabel}
          autoComplete="off"
          maxLength={LONGEST}
          onChange={e => onNext(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add();
          }}
          placeholder={steps.length ? 'Add another step' : 'Add a step'}
          type="text"
          value={next}
        />
      </label>
    </div>
  );
}

function StepText({isDraft, label, onChange, title}: {isDraft: boolean; label: string; onChange: (title: string) => void; title: string}) {
  const [text, setText] = useState(title);
  useEffect(() => setText(title), [title]);
  return (
    <AutoGrowText
      aria-label={label}
      maxLength={LONGEST}
      onBlur={() => {
        if (isDraft) return;
        const now = oneLine(text).trim();
        if (!now) setText(title);
        else if (now !== title) onChange(now);
      }}
      onChange={e => {
        setText(e.target.value);
        if (isDraft) onChange(oneLine(e.target.value));
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.currentTarget.blur();
        if (e.key !== 'Escape' || isDraft) return;
        // Back to how it was, and only that
        e.preventDefault();
        e.stopPropagation();
        setText(title);
        const field = e.currentTarget;
        requestAnimationFrame(() => field.blur());
      }}
      value={text}
    />
  );
}
