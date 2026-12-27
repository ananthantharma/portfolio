'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one window at a time, drawn while you type in it */
import {ChevronDown, RotateCw, Sparkles, Square} from 'lucide-react';
import React, {useRef} from 'react';

import type {IconType, MenuEntry} from '../shell/Menu';
import {useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import Window, {Pasted} from '../shell/Window';
import styles from './AiWindow.module.css';
import {DEFAULT_MODEL, ModelOption, Run} from './ask';
import {readyMarkdown} from './parts';

interface Props {
  /** Buttons for the answer, before "Run again" */
  actions?: React.ReactNode;
  /** What goes in: the text, a file, the settings */
  ask: React.ReactNode;
  /** Whether there is enough to go on */
  canRun: boolean;
  /** The answer, once there is one */
  children?: React.ReactNode;
  empty: {body: string; title: string};
  goLabel: string;
  Icon: IconType;
  /** What is shown is part of the answer being made, not the one before it */
  isPartial?: boolean;
  model: ModelOption;
  models: ModelOption[];
  onClear?: () => void;
  onClose: () => void;
  onModel: (model: ModelOption) => void;
  onPaste?: (e: Pasted) => void;
  /** Tries again what just failed, when that isn't the whole thing */
  onRetry?: () => void;
  onRun: () => void;
  run: Run;
  size?: 'large' | 'usual';
  subtitle: string;
  title: string;
}

const SIZES = {
  large: {height: 'min(780px, calc(100vh - 32px))', width: 'min(1120px, calc(100vw - 32px))'},
  usual: {height: 'min(680px, calc(100vh - 32px))', width: 'min(1000px, calc(100vw - 32px))'},
};

/**
 * The window of every AI tool: what goes in on the left, the answer on the right. It lies beside
 * the page, so you can go back to a note for more text. On a phone the halves are stacked.
 */
export default function AiWindow({actions, ask, canRun, children, empty, goLabel, Icon, isPartial = false, model, models, onClear, onClose, onModel, onPaste, onRetry, onRun, run, size = 'usual', subtitle, title}: Props) {
  const answer = useRef<HTMLElement>(null);
  const {anchor, menu, open} = useMenu();

  const submit = () => {
    if (!canRun || run.isBusy) return;
    void readyMarkdown();
    onRun();
    // The keyboard of a phone makes room, and the answer comes into view
    if (matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
    requestAnimationFrame(() => answer.current?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'}));
  };
  const pickModel = (e: React.MouseEvent) => {
    const of = (provider: ModelOption['provider']) => models.filter(m => m.provider === provider);
    const entries = (from: ModelOption[]): MenuEntry[] => from.map(m => ({checked: m.id === model.id, hint: m.id === DEFAULT_MODEL.id ? 'Usual' : undefined, label: m.label, onSelect: () => onModel(m)}));
    const others = of('openai');
    open(e, [{kind: 'heading', label: 'Google'}, ...entries(of('gemini')), ...(others.length ? [{kind: 'heading' as const, label: 'OpenAI (reads text only)'}, ...entries(others)] : [])], 'Model');
  };

  return (
    <Window
      Icon={Icon}
      actions={
        onClear && (
          <button className={ui.btn} data-tip="Start over" onClick={onClear} type="button">
            Clear
          </button>
        )
      }
      className={styles.frame}
      height={SIZES[size].height}
      isFree
      label={title}
      maxKey="AI_TOOL_MAX"
      onClose={onClose}
      onPaste={onPaste}
      subtitle={subtitle}
      title={title}
      width={SIZES[size].width}>
      <div className={styles.body}>
        <form
          className={styles.ask}
          onKeyDown={e => {
            if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
            e.preventDefault();
            submit();
          }}
          onSubmit={e => {
            e.preventDefault();
            submit();
          }}>
          <div className={styles.fields}>{ask}</div>
          <div className={styles.go}>
            <button aria-expanded={!!anchor} aria-haspopup="menu" aria-label={`Model: ${model.label}`} className={`${ui.btn} ${ui.outline} ${styles.model}`} onClick={pickModel} type="button">
              <span>{model.label}</span>
              <ChevronDown />
            </button>
            <button className={`${ui.btn} ${ui.primary}`} data-tip-keys="Ctrl Enter" disabled={!canRun || run.isBusy} type="submit">
              <Sparkles />
              {goLabel}
            </button>
          </div>
        </form>

        <section aria-busy={run.isBusy} aria-label="Answer" className={styles.answer} ref={answer}>
          <header className={styles.bar}>
            {run.step ? <h3 role="status">{run.step}</h3> : <h3>Answer</h3>}
            {run.isBusy ? (
              <button className={ui.btn} onClick={run.stop} type="button">
                <Square />
                Stop
              </button>
            ) : (
              children && (
                <>
                  {actions}
                  <button className={ui.btn} disabled={!canRun} onClick={submit} type="button">
                    <RotateCw />
                    Run again
                  </button>
                </>
              )
            )}
          </header>
          <div className={styles.out}>
            {run.error && (
              <div className={styles.error} role="alert">
                <p>{run.error}</p>
                <button className={`${ui.btn} ${ui.outline}`} disabled={!canRun} onClick={onRetry || submit} type="button">
                  Try again
                </button>
              </div>
            )}
            {children ? (
              <div className={`${styles.made} ${run.isBusy && !isPartial ? styles.stale : ''}`}>{children}</div>
            ) : run.isBusy ? (
              <div aria-hidden className={styles.reading}>
                <i />
                <i />
                <i />
              </div>
            ) : (
              !run.error && (
                <div className={styles.empty}>
                  <Icon />
                  <b>{empty.title}</b>
                  <p>{empty.body}</p>
                </div>
              )
            )}
          </div>
        </section>
      </div>
      {menu}
    </Window>
  );
}
