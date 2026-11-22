/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {Check, Clock, Flame, ListChecks, Play, Plus, Sparkles, Timer, UserRound} from 'lucide-react';
import React, {useState} from 'react';

import {daysUntil, formatDue, formatMinutes, statusOf, subtaskProgress, Task} from '../types';

export type MatrixQuadrant = 'do' | 'schedule' | 'delegate' | 'someday';

interface TaskMatrixViewProps {
  tasks: Task[];
  selectedId: string | null;
  onSelectTask: (task: Task) => void;
  onToggleComplete: (task: Task, e?: React.MouseEvent) => void;
  onStartFocus: (task: Task) => void;
  onMoveToQuadrant: (taskId: string, quadrant: MatrixQuadrant) => void;
  onCreateInQuadrant: (quadrant: MatrixQuadrant, title: string) => Promise<void> | void;
}

export function quadrantOfTask(task: Task): MatrixQuadrant {
  const d = daysUntil(task.dueDate);
  const urgent = d !== null && d <= 2;
  const important = task.priority === 'High' || task.priority === 'Medium';
  if (urgent && important) return 'do';
  if (!urgent && important) return 'schedule';
  if (urgent && !important) return 'delegate';
  return 'someday';
}

const QUADRANTS: {
  key: MatrixQuadrant;
  title: string;
  subtitle: string;
  Icon: typeof Flame;
  badgeClass: string;
  headerClass: string;
  dropClass: string;
}[] = [
  {
    key: 'do',
    title: 'Do First',
    subtitle: 'Urgent & Important (High/Med · Due ≤ 2d)',
    Icon: Flame,
    badgeClass: 'bg-rose-500 text-white',
    headerClass: 'bg-rose-50/90 border-rose-200/80 text-rose-900 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-200',
    dropClass: 'border-rose-400 bg-rose-50/40 ring-2 ring-rose-400/20 dark:bg-rose-500/10',
  },
  {
    key: 'schedule',
    title: 'Schedule',
    subtitle: 'Important, Not Urgent (High/Med · Later)',
    Icon: Timer,
    badgeClass: 'bg-amber-500 text-white',
    headerClass: 'bg-amber-50/90 border-amber-200/80 text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-200',
    dropClass: 'border-amber-400 bg-amber-50/40 ring-2 ring-amber-400/20 dark:bg-amber-500/10',
  },
  {
    key: 'delegate',
    title: 'Delegate / Quick Win',
    subtitle: 'Urgent, Lower Priority (Low/None · Due ≤ 2d)',
    Icon: UserRound,
    badgeClass: 'bg-sky-500 text-white',
    headerClass: 'bg-sky-50/90 border-sky-200/80 text-sky-900 dark:bg-sky-500/15 dark:border-sky-500/30 dark:text-sky-200',
    dropClass: 'border-sky-400 bg-sky-50/40 ring-2 ring-sky-400/20 dark:bg-sky-500/10',
  },
  {
    key: 'someday',
    title: 'Someday / Backlog',
    subtitle: 'Neither Urgent nor High Priority',
    Icon: Sparkles,
    badgeClass: 'bg-slate-500 text-white',
    headerClass: 'bg-slate-100/90 border-slate-200/80 text-slate-800 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-200',
    dropClass: 'border-slate-400 bg-slate-100/60 ring-2 ring-slate-400/20 dark:bg-slate-800',
  },
];

export default function TaskMatrixView({
  tasks,
  selectedId,
  onSelectTask,
  onToggleComplete,
  onStartFocus,
  onMoveToQuadrant,
  onCreateInQuadrant,
}: TaskMatrixViewProps) {
  const [dragOver, setDragOver] = useState<MatrixQuadrant | null>(null);
  const [addingQ, setAddingQ] = useState<MatrixQuadrant | null>(null);
  const [draft, setDraft] = useState('');

  const openTasks = tasks.filter(t => !t.isArchived && statusOf(t) !== 'done');

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-2">
      {QUADRANTS.map(q => {
        const items = openTasks.filter(t => quadrantOfTask(t) === q.key);
        const isAdding = addingQ === q.key;

        return (
          <section
            className={`flex min-h-[280px] flex-col rounded-2xl border bg-white p-3 shadow-sm transition-all dark:bg-slate-900/90 ${
              dragOver === q.key ? q.dropClass : 'border-slate-200/90 dark:border-slate-800'
            }`}
            key={q.key}
            onDragLeave={e => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(cur => (cur === q.key ? null : cur));
            }}
            onDragOver={e => {
              if (!e.dataTransfer.types.includes('text/task-id')) return;
              e.preventDefault();
              setDragOver(q.key);
            }}
            onDrop={e => {
              e.preventDefault();
              setDragOver(null);
              const id = e.dataTransfer.getData('text/task-id');
              if (id) onMoveToQuadrant(id, q.key);
            }}>
            <div className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${q.headerClass}`}>
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm ${q.badgeClass}`}>
                <q.Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-bold leading-tight">{q.title}</h3>
                <p className="truncate text-[11px] opacity-75">{q.subtitle}</p>
              </div>
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
                {items.length}
              </span>
              <button
                aria-label={`Add task to ${q.title}`}
                className="rounded-lg p-1 opacity-75 transition hover:bg-white/70 hover:opacity-100 dark:hover:bg-slate-800"
                onClick={() => {
                  setAddingQ(isAdding ? null : q.key);
                  setDraft('');
                }}
                type="button">
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {isAdding && (
              <form
                className="mt-2.5 flex items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50/30 px-3 py-2 dark:border-indigo-500/50 dark:bg-indigo-500/10"
                onSubmit={async e => {
                  e.preventDefault();
                  const val = draft.trim();
                  if (!val) return;
                  setDraft('');
                  setAddingQ(null);
                  await onCreateInQuadrant(q.key, val);
                }}>
                <input
                  autoFocus
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => e.key === 'Escape' && setAddingQ(null)}
                  placeholder={`Add directly to ${q.title}…`}
                  value={draft}
                />
                <button className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11.5px] font-semibold text-white" type="submit">
                  Add
                </button>
              </form>
            )}

            <div className="mt-2.5 flex-1 space-y-1.5 overflow-y-auto pr-0.5" style={{maxHeight: 340}}>
              {items.length === 0 ? (
                <div className="flex h-full min-h-[140px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-[12px] text-slate-400 dark:border-slate-800">
                  Drag tasks here to prioritize
                </div>
              ) : (
                items.map(t => {
                  const {done: sd, total: st} = subtaskProgress(t);
                  const d = daysUntil(t.dueDate);
                  return (
                    <div
                      className={`group flex cursor-grab items-center gap-2.5 rounded-xl border px-3 py-2 transition active:cursor-grabbing ${
                        selectedId === t._id
                          ? 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-500/15'
                          : 'border-slate-200/70 bg-slate-50/60 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-800/50 dark:hover:bg-slate-800'
                      }`}
                      draggable
                      key={t._id}
                      onClick={() => onSelectTask(t)}
                      onDragStart={e => {
                        e.dataTransfer.setData('text/task-id', t._id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}>
                      <button
                        aria-label={`Complete ${t.title}`}
                        className="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full border-[1.8px] border-slate-300 text-transparent transition hover:border-emerald-500 hover:text-emerald-500 dark:border-slate-600"
                        onClick={e => {
                          e.stopPropagation();
                          onToggleComplete(t, e);
                        }}
                        type="button">
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-100">{t.title}</p>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                          {t.dueDate && (
                            <span className={d !== null && d < 0 ? 'font-semibold text-rose-500' : d === 0 ? 'font-semibold text-amber-600' : ''}>
                              {formatDue(t.dueDate)}
                            </span>
                          )}
                          {st > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <ListChecks className="h-3 w-3" /> {sd}/{st}
                            </span>
                          )}
                          {t.estimatedTime ? (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="h-3 w-3" /> {formatMinutes(t.estimatedTime)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <button
                        className="rounded-lg p-1.5 text-slate-400 opacity-0 transition hover:bg-indigo-50 hover:text-indigo-600 group-hover:opacity-100 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                        onClick={e => {
                          e.stopPropagation();
                          onStartFocus(t);
                        }}
                        title="Start Focus Timer"
                        type="button">
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
