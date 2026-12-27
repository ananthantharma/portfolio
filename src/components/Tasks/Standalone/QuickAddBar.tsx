/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {Calendar, Clock, CornerDownLeft, Flag, Hash, Loader2, Plus, Sparkles, Tag, X} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';

import {readPaste} from '@/lib/pasted';

import {CaptureSeed} from '../CaptureModal';
import {useTaskCategories} from '../TaskExtras';
import {
  formatDue,
  formatMinutes,
  parseQuickAdd,
  PRIORITY_META,
  startOfDay,
  Task,
  TASK_BUCKETS,
  TaskBucket,
} from '../types';

interface QuickAddBarProps {
  inputRef?: React.RefObject<HTMLInputElement>;
  placeholder: string;
  defaultBucket: TaskBucket;
  busy?: boolean;
  onCreate: (payload: {
    title: string;
    priority: Task['priority'];
    dueDate: string | null;
    tags: string[];
    category: string | null;
    estimatedTime: number | null;
    bucket: TaskBucket;
  }) => Promise<void> | void;
  onPasteCapture: (seed: CaptureSeed) => void;
  onOpenAiCapture: () => void;
}

const PRIORITIES: Task['priority'][] = ['None', 'Low', 'Medium', 'High'];
const ESTIMATES = [15, 30, 45, 60, 90, 120];

function dueInDays(days: number): string {
  const d = startOfDay(new Date());
  d.setDate(d.getDate() + days);
  d.setHours(17, 0, 0, 0);
  return d.toISOString();
}

function nextMondayDays(): number {
  const d = new Date().getDay();
  return (8 - d) % 7 || 7;
}

export default function QuickAddBar({
  inputRef,
  placeholder,
  defaultBucket,
  busy = false,
  onCreate,
  onPasteCapture,
  onOpenAiCapture,
}: QuickAddBarProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [manualPriority, setManualPriority] = useState<Task['priority'] | null>(null);
  const [manualDue, setManualDue] = useState<string | null>(null);
  const [manualEstimate, setManualEstimate] = useState<number | null>(null);
  const [manualBucket, setManualBucket] = useState<TaskBucket | null>(null);
  const [openMenu, setOpenMenu] = useState<'due' | 'est' | 'bucket' | null>(null);
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef || localRef;

  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text) : null), [text]);
  useTaskCategories();

  const effectivePriority = manualPriority ?? parsed?.priority ?? 'None';
  const effectiveDue = manualDue ?? parsed?.dueDate ?? null;
  const effectiveEstimate = manualEstimate ?? parsed?.estimatedTime ?? null;
  const effectiveBucket = manualBucket ?? defaultBucket;
  const effectiveTags = parsed?.tags ?? [];
  const effectiveCategory = parsed?.category ?? null;

  const hasPreview =
    effectivePriority !== 'None' ||
    !!effectiveDue ||
    !!effectiveEstimate ||
    effectiveTags.length > 0 ||
    !!effectiveCategory ||
    !!manualBucket;

  const reset = () => {
    setText('');
    setManualPriority(null);
    setManualDue(null);
    setManualEstimate(null);
    setManualBucket(null);
    setOpenMenu(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = text.trim();
    if (!raw || busy) return;
    const p = parseQuickAdd(raw);
    const title = p.title || raw;
    await onCreate({
      title,
      priority: manualPriority ?? p.priority,
      dueDate: manualDue ?? p.dueDate,
      tags: p.tags,
      category: p.category,
      estimatedTime: manualEstimate ?? p.estimatedTime,
      bucket: manualBucket ?? defaultBucket,
    });
    reset();
  };

  const cyclePriority = () => {
    const idx = PRIORITIES.indexOf(effectivePriority);
    const next = PRIORITIES[(idx + 1) % PRIORITIES.length];
    setManualPriority(next === 'None' ? null : next);
  };

  return (
    <form
      className={`relative rounded-2xl border bg-white/95 transition-all duration-150 dark:bg-slate-900/90 ${
        focused || text
          ? 'border-indigo-400/80 shadow-[0_6px_28px_-8px_rgba(99,102,241,0.22)] ring-4 ring-indigo-500/10 dark:border-indigo-500/70'
          : 'border-slate-200/90 shadow-sm hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
      }`}
      onSubmit={submit}>
      <div className="flex items-center gap-2.5 px-3.5 py-2.5">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition ${
            focused || text
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
          }`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </span>

        <input
          aria-label="Quick add task"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] font-medium text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400 focus:ring-0 dark:text-slate-100 dark:placeholder:text-slate-500"
          disabled={busy}
          onBlur={() => setFocused(false)}
          onChange={e => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onPaste={e => {
            const {files, text: pasted} = readPaste(e.clipboardData);
            const image = files.find(f => f.type.startsWith('image/'));
            if (image || /\n/.test(pasted.trim()) || pasted.trim().length > 130) {
              e.preventDefault();
              onPasteCapture(image ? {file: image} : {text: pasted});
            }
          }}
          placeholder={placeholder}
          ref={ref}
          value={text}
        />

        {/* Inline quick controls */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition ${
              effectivePriority !== 'None'
                ? PRIORITY_META[effectivePriority].chip + ' ring-1'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
            onClick={cyclePriority}
            title="Cycle priority (or type !high / !med / !low)"
            type="button">
            <Flag className="h-3.5 w-3.5" />
            {effectivePriority !== 'None' && <span className="hidden sm:inline">{effectivePriority}</span>}
          </button>

          {/* Due date quick menu */}
          <div className="relative">
            <button
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition ${
                effectiveDue
                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
              onClick={() => setOpenMenu(m => (m === 'due' ? null : 'due'))}
              title="Set due date (or type today, tomorrow, fri, in 3d)"
              type="button">
              <Calendar className="h-3.5 w-3.5" />
              {effectiveDue && <span className="hidden sm:inline">{formatDue(effectiveDue)}</span>}
            </button>
            {openMenu === 'due' && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {[
                  {label: 'Today', days: 0},
                  {label: 'Tomorrow', days: 1},
                  {label: 'Next Monday', days: nextMondayDays()},
                  {label: 'In 1 week', days: 7},
                ].map(opt => (
                  <button
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    key={opt.label}
                    onClick={() => {
                      setManualDue(dueInDays(opt.days));
                      setOpenMenu(null);
                    }}
                    type="button">
                    <span>{opt.label}</span>
                  </button>
                ))}
                <div className="mt-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                  <input
                    aria-label="Custom due date"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[12px] text-slate-700 outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    onChange={e => {
                      if (e.target.value) setManualDue(new Date(`${e.target.value}T17:00:00`).toISOString());
                      setOpenMenu(null);
                    }}
                    type="date"
                  />
                </div>
                {effectiveDue && (
                  <button
                    className="mt-1 flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    onClick={() => {
                      setManualDue(null);
                      setOpenMenu(null);
                    }}
                    type="button">
                    <X className="h-3.5 w-3.5" /> Clear date
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Time estimate quick menu */}
          <div className="relative hidden sm:block">
            <button
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition ${
                effectiveEstimate
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
              onClick={() => setOpenMenu(m => (m === 'est' ? null : 'est'))}
              title="Time estimate (or type ~30m, ~1h)"
              type="button">
              <Clock className="h-3.5 w-3.5" />
              {effectiveEstimate && <span>{formatMinutes(effectiveEstimate)}</span>}
            </button>
            {openMenu === 'est' && (
              <div className="absolute right-0 top-full z-40 mt-1.5 grid w-40 grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {ESTIMATES.map(m => (
                  <button
                    className={`rounded-lg px-2 py-1.5 text-[12px] font-semibold transition ${
                      effectiveEstimate === m
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                    key={m}
                    onClick={() => {
                      setManualEstimate(effectiveEstimate === m ? null : m);
                      setOpenMenu(null);
                    }}
                    type="button">
                    {formatMinutes(m)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            className="hidden rounded-lg p-1.5 text-violet-500 transition hover:bg-violet-50 hover:text-violet-700 dark:text-violet-400 dark:hover:bg-violet-500/15 sm:inline-flex"
            onClick={onOpenAiCapture}
            title="AI Capture: paste email, notes, or screenshot"
            type="button">
            <Sparkles className="h-4 w-4" />
          </button>

          {text.trim() && (
            <button
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-50"
              disabled={busy}
              type="submit">
              Add
              <CornerDownLeft className="h-3 w-3 opacity-80" />
            </button>
          )}
        </div>
      </div>

      {/* Live NLP preview strip or subtle syntax hint when focused */}
      {(hasPreview || focused) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 px-3.5 py-2 text-[11.5px] dark:border-slate-800/80">
          {hasPreview ? (
            <>
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Parsed:</span>
              {effectivePriority !== 'None' && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${PRIORITY_META[effectivePriority].chip}`}>
                  <Flag className="h-2.5 w-2.5" /> {effectivePriority}
                </span>
              )}
              {effectiveDue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30">
                  <Calendar className="h-2.5 w-2.5" /> {formatDue(effectiveDue)}
                </span>
              )}
              {effectiveEstimate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                  <Clock className="h-2.5 w-2.5" /> {formatMinutes(effectiveEstimate)}
                </span>
              )}
              {effectiveCategory && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300">
                  <Tag className="h-2.5 w-2.5" /> @{effectiveCategory}
                </span>
              )}
              {effectiveTags.map(tag => (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  key={tag}>
                  <Hash className="h-2.5 w-2.5 text-slate-400" />
                  {tag}
                </span>
              ))}
              <button
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                onClick={() => {
                  const idx = TASK_BUCKETS.findIndex(b => b.key === effectiveBucket);
                  setManualBucket(TASK_BUCKETS[(idx + 1) % TASK_BUCKETS.length].key);
                }}
                title="Click to switch category"
                type="button">
                {TASK_BUCKETS.find(b => b.key === effectiveBucket)?.short}
              </button>
            </>
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Try <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">!high</code>{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">tomorrow</code>{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">fri</code>{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">~30m</code>{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">#tag</code> — or paste an email/screenshot for AI
            </span>
          )}
        </div>
      )}
    </form>
  );
}
