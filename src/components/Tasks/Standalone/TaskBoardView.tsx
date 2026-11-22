/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  Check,
  ChevronDown,
  Clock,
  FileText,
  ListChecks,
  MoreHorizontal,
  Play,
  Plus,
  Repeat,
} from 'lucide-react';
import React, {useState} from 'react';

import {AttachmentChip} from '../TaskAttachments';
import {initialsOf} from '../TaskExtras';
import {tintStyle} from '../TaskRow';
import {daysUntil, formatDue, formatMinutes, statusOf, subtaskProgress, Task} from '../types';
import {BoardBy, Lane, TONES} from './shared';

interface TaskBoardViewProps {
  dark: boolean;
  boardBy: BoardBy;
  lanes: Lane[];
  selectedId: string | null;
  focusedTaskId: string | null;
  collapsed: string[];
  busyIds: string[];
  groupKeyOf: (t: Task) => string;
  groupMeta: (key: string) => {label: string; kind: string; Icon: typeof FileText};
  onToggleLaneCollapse: (laneKey: string) => void;
  onSelectTask: (task: Task) => void;
  onToggleComplete: (task: Task, e?: React.MouseEvent) => void;
  onStartFocus: (task: Task) => void;
  onOpenMenu: (task: Task, x: number, y: number) => void;
  onDropOnLane: (lane: Lane, taskId: string) => void;
  onQuickAddInLane: (lane: Lane, title: string) => Promise<void> | void;
}

const PRIORITY_STRIPE: Record<Task['priority'], string> = {
  High: 'bg-rose-500',
  Medium: 'bg-amber-400',
  Low: 'bg-sky-400',
  None: 'bg-transparent',
};

export default function TaskBoardView({
  dark,
  boardBy,
  lanes,
  selectedId,
  focusedTaskId,
  collapsed,
  busyIds,
  groupKeyOf,
  groupMeta,
  onToggleLaneCollapse,
  onSelectTask,
  onToggleComplete,
  onStartFocus,
  onOpenMenu,
  onDropOnLane,
  onQuickAddInLane,
}: TaskBoardViewProps) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const laneKey = (key: string) => `board|${boardBy}|${key}`;

  return (
    <div className="flex h-full min-h-[380px] gap-3.5 overflow-x-auto pb-2">
      {lanes.map(lane => {
        const k = laneKey(lane.key);
        const isCollapsed = collapsed.includes(k);
        const isAdding = addingKey === lane.key;

        return (
          <div
            className={`flex flex-col rounded-2xl border p-2.5 transition-all ${
              isCollapsed ? 'w-12 shrink-0' : 'w-[300px] shrink-0 lg:min-w-[272px] lg:flex-1'
            } ${
              dragOver === lane.key
                ? 'border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-500/20 dark:border-indigo-500 dark:bg-indigo-500/10'
                : 'border-slate-200/80 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/60'
            }`}
            key={lane.key}
            onDragLeave={e => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(d => (d === lane.key ? null : d));
            }}
            onDragOver={e => {
              if (!e.dataTransfer.types.includes('text/task-id')) return;
              e.preventDefault();
              setDragOver(lane.key);
            }}
            onDrop={e => {
              e.preventDefault();
              setDragOver(null);
              const id = e.dataTransfer.getData('text/task-id');
              if (id) onDropOnLane(lane, id);
            }}>
            {isCollapsed ? (
              <button
                aria-label={`Expand ${lane.label}`}
                className="flex h-full flex-col items-center gap-2.5 rounded-xl py-3 transition hover:brightness-95"
                onClick={() => onToggleLaneCollapse(k)}
                style={{background: dark ? lane.tone.darkBg : lane.tone.bg}}
                title={`Expand ${lane.label}`}
                type="button">
                <span className="rounded-full bg-white/85 px-1.5 py-0.5 text-[11px] font-bold tabular-nums dark:bg-slate-900/80" style={{color: dark ? '#f1f5f9' : lane.tone.ink}}>
                  {lane.tasks.length}
                </span>
                <span className="text-[12.5px] font-bold [writing-mode:vertical-rl]" style={{color: dark ? '#e2e8f0' : lane.tone.ink}}>
                  {lane.label}
                </span>
              </button>
            ) : (
              <>
                {/* Column Header */}
                <div
                  className="flex items-center gap-2 rounded-xl border px-2.5 py-2"
                  style={{
                    background: dark ? lane.tone.darkBg : lane.tone.bg,
                    borderColor: dark ? 'rgba(255,255,255,0.08)' : lane.tone.line,
                  }}>
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => onToggleLaneCollapse(k)}
                    type="button">
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{color: lane.tone.accent}} />
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white shadow-sm" style={{background: lane.tone.accent}}>
                      <lane.Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-bold" style={{color: dark ? '#f1f5f9' : lane.tone.ink}}>
                      {lane.label}
                    </span>
                    <span className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-bold tabular-nums dark:bg-slate-900/80" style={{color: dark ? '#e2e8f0' : lane.tone.ink}}>
                      {lane.tasks.length}
                    </span>
                  </button>
                  <button
                    aria-label={`Add task to ${lane.label}`}
                    className="rounded-lg p-1 text-slate-500 transition hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    onClick={() => {
                      setAddingKey(isAdding ? null : lane.key);
                      setDraft('');
                    }}
                    title={`Add task in ${lane.label}`}
                    type="button">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Cards */}
                <div className="mt-2.5 min-h-[80px] flex-1 space-y-2 overflow-y-auto px-0.5 pb-1">
                  {lane.tasks.map(t => {
                    const done = statusOf(t) === 'done';
                    const {done: sd, total: st} = subtaskProgress(t);
                    const d = daysUntil(t.dueDate);
                    const link = boardBy !== 'project' && groupKeyOf(t) !== 'none' ? groupMeta(groupKeyOf(t)) : null;
                    const tint = dark ? undefined : tintStyle(t);
                    const isFocusing = focusedTaskId === t._id;

                    return (
                      <div
                        className={`group relative cursor-grab overflow-hidden rounded-xl border bg-white p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing dark:bg-slate-900 ${
                          selectedId === t._id
                            ? 'border-indigo-400 ring-2 ring-indigo-500/20'
                            : 'border-slate-200/90 dark:border-slate-800'
                        }`}
                        draggable
                        key={t._id}
                        onClick={() => onSelectTask(t)}
                        onContextMenu={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenMenu(t, e.clientX, e.clientY);
                        }}
                        onDragStart={e => {
                          e.dataTransfer.setData('text/task-id', t._id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        style={tint}>
                        {/* Priority left accent bar */}
                        {t.priority !== 'None' && (
                          <span className={`absolute inset-y-0 left-0 w-1 ${PRIORITY_STRIPE[t.priority]}`} />
                        )}

                        <div className="flex items-start gap-2 pl-0.5">
                          <button
                            aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                            className={`mt-0.5 flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full border-[1.8px] transition ${
                              done
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-slate-300 text-transparent hover:border-emerald-500 hover:text-emerald-500 dark:border-slate-600'
                            }`}
                            disabled={busyIds.includes(t._id)}
                            onClick={e => {
                              e.stopPropagation();
                              onToggleComplete(t, e);
                            }}
                            type="button">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </button>

                          <p className={`min-w-0 flex-1 text-[13px] font-semibold leading-snug ${done ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>
                            {t.title}
                            {t.hasPage && <FileText className="ml-1 inline-block h-3 w-3 align-[-1px] text-indigo-400" />}
                          </p>

                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100" onClick={e => e.stopPropagation()}>
                            {!done && (
                              <button
                                className={`rounded-md p-1 transition ${
                                  isFocusing ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/20'
                                }`}
                                onClick={() => onStartFocus(t)}
                                title="Start Focus Timer"
                                type="button">
                                <Play className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                              onClick={e => {
                                const r = e.currentTarget.getBoundingClientRect();
                                onOpenMenu(t, r.right - 264, r.bottom + 4);
                              }}
                              title="More actions"
                              type="button">
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Checklist mini progress bar */}
                        {st > 0 && (
                          <div className="mt-2.5 flex items-center gap-2 pl-0.5">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{width: `${Math.round((sd / st) * 100)}%`}}
                              />
                            </div>
                            <span className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold tabular-nums ${sd === st ? 'text-emerald-600' : 'text-slate-400'}`}>
                              <ListChecks className="h-3 w-3" />
                              {sd}/{st}
                            </span>
                          </div>
                        )}

                        {/* Card footer */}
                        {(link || t.assignedTo?.name || t.dueDate || statusOf(t) === 'in-progress' || t.estimatedTime || (t.attachments?.length ?? 0) > 0 || (t.tags?.length ?? 0) > 0) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-0.5">
                            {link && (
                              <span className="inline-flex max-w-[140px] items-center gap-1 truncate text-[11px] font-semibold" style={{color: TONES[link.kind].accent}}>
                                <link.Icon className="h-3 w-3 shrink-0" />
                                <span className="truncate">{link.label}</span>
                              </span>
                            )}
                            {statusOf(t) === 'in-progress' && boardBy !== 'status' && (
                              <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                In progress
                              </span>
                            )}
                            {t.assignedTo?.name && (
                              <span
                                className="flex h-5 w-5 items-center justify-center rounded-full bg-teal-600 text-[8.5px] font-bold text-white"
                                title={`Assigned to ${t.assignedTo.name}`}>
                                {initialsOf(t.assignedTo.name)}
                              </span>
                            )}
                            {t.estimatedTime ? (
                              <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-slate-400">
                                <Clock className="h-3 w-3" />
                                {formatMinutes(t.estimatedTime)}
                              </span>
                            ) : null}
                            {t.recurrence?.freq && t.recurrence.freq !== 'none' && <Repeat className="h-3 w-3 text-violet-400" />}
                            <span onClick={e => e.stopPropagation()}>
                              <AttachmentChip className="text-slate-400 hover:bg-slate-100 hover:text-slate-700" size={11} task={t} />
                            </span>
                            {t.dueDate && !done && (
                              <span
                                className={`ml-auto rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  d !== null && d < 0
                                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                                    : d === 0
                                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}>
                                {formatDue(t.dueDate)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {!lane.tasks.length && !isAdding && (
                    <div className="rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-[12px] text-slate-400 dark:border-slate-800">
                      Drop tasks here
                    </div>
                  )}
                </div>

                {/* Inline quick-add at bottom of column */}
                <div className="mt-2 pt-1">
                  {isAdding ? (
                    <form
                      className="rounded-xl border border-indigo-300 bg-white p-2 shadow-sm dark:border-indigo-500/60 dark:bg-slate-900"
                      onSubmit={async e => {
                        e.preventDefault();
                        const val = draft.trim();
                        if (!val) return;
                        setDraft('');
                        await onQuickAddInLane(lane, val);
                      }}>
                      <input
                        autoFocus
                        className="w-full border-0 bg-transparent p-0.5 text-[12.5px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-slate-100"
                        onChange={e => setDraft(e.target.value)}
                        onKeyDown={e => e.key === 'Escape' && setAddingKey(null)}
                        placeholder={`New task in ${lane.label}…`}
                        value={draft}
                      />
                      <div className="mt-2 flex items-center justify-end gap-1.5">
                        <button
                          className="rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          onClick={() => setAddingKey(null)}
                          type="button">
                          Cancel
                        </button>
                        <button className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-indigo-700" type="submit">
                          Add
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-[12px] font-semibold text-slate-500 transition hover:bg-white hover:text-slate-800 hover:shadow-sm dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      onClick={() => {
                        setAddingKey(lane.key);
                        setDraft('');
                      }}
                      type="button">
                      <Plus className="h-3.5 w-3.5" /> Add task
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
