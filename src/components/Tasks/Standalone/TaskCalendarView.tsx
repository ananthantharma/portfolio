/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  Plus,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';

import {formatMinutes, PRIORITY_META, startOfDay, statusOf, Task} from '../types';

interface TaskCalendarViewProps {
  tasks: Task[];
  selectedId: string | null;
  onSelectTask: (task: Task) => void;
  onToggleComplete: (task: Task, e?: React.MouseEvent) => void;
  onRescheduleTask: (taskId: string, newDueIso: string) => void;
  onCreateOnDate: (title: string, dueIso: string) => Promise<void> | void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDueIso(d: Date): string {
  const c = new Date(d);
  c.setHours(17, 0, 0, 0);
  return c.toISOString();
}

export default function TaskCalendarView({
  tasks,
  selectedId,
  onSelectTask,
  onToggleComplete,
  onRescheduleTask,
  onCreateOnDate,
}: TaskCalendarViewProps) {
  const [calMode, setCalMode] = useState<'week' | 'month'>('week');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [showBacklog, setShowBacklog] = useState(true);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [addingDayKey, setAddingDayKey] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const today = useMemo(() => startOfDay(new Date()), []);

  const scheduled = useMemo(() => tasks.filter(t => !!t.dueDate && !t.isArchived), [tasks]);
  const unscheduled = useMemo(
    () => tasks.filter(t => !t.dueDate && !t.isArchived && statusOf(t) !== 'done'),
    [tasks],
  );

  const days = useMemo(() => {
    if (calMode === 'week') {
      const start = new Date(cursor);
      start.setDate(cursor.getDate() - cursor.getDay());
      return Array.from({length: 7}, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const gridStart = new Date(year, month, 1 - first.getDay());
    return Array.from({length: 42}, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursor, calMode]);

  const step = (dir: -1 | 1) => {
    const next = new Date(cursor);
    if (calMode === 'week') next.setDate(cursor.getDate() + dir * 7);
    else next.setMonth(cursor.getMonth() + dir);
    setCursor(startOfDay(next));
  };

  const heading =
    calMode === 'week'
      ? `${days[0].toLocaleDateString(undefined, {month: 'short', day: 'numeric'})} – ${days[6].toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'})}`
      : cursor.toLocaleDateString(undefined, {month: 'long', year: 'numeric'});

  return (
    <div className="flex h-full min-h-[420px] gap-4">
      {/* Calendar Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="text-[16px] font-bold tracking-tight text-slate-800 dark:text-slate-100">{heading}</h3>
          <div className="ml-auto flex items-center gap-2">
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {(['week', 'month'] as const).map(m => (
                <button
                  className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold transition ${
                    calMode === m
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                  key={m}
                  onClick={() => setCalMode(m)}
                  type="button">
                  {m === 'week' ? 'Week' : 'Month'}
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <button
                aria-label="Previous"
                className="rounded-l-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                onClick={() => step(-1)}
                type="button">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                className="px-2.5 py-1 text-[12px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                onClick={() => setCursor(startOfDay(new Date()))}
                type="button">
                Today
              </button>
              <button
                aria-label="Next"
                className="rounded-r-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                onClick={() => step(1)}
                type="button">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition lg:inline-flex ${
                showBacklog
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
              onClick={() => setShowBacklog(v => !v)}
              type="button">
              <Inbox className="h-3.5 w-3.5" />
              Unscheduled
              <span className="rounded-full bg-white/80 px-1.5 text-[10.5px] font-bold tabular-nums dark:bg-slate-800">{unscheduled.length}</span>
            </button>
          </div>
        </div>

        {/* Grid */}
        <div
          className={`grid flex-1 grid-cols-7 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800 ${
            calMode === 'week' ? 'min-h-[420px]' : ''
          }`}>
          {WEEKDAYS.map(w => (
            <div
              className="bg-slate-50 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:bg-slate-900 dark:text-slate-500"
              key={w}>
              {w}
            </div>
          ))}

          {days.map(date => {
            const k = dateKey(date);
            const inMonth = calMode === 'week' || date.getMonth() === cursor.getMonth();
            const isToday = sameDay(date, today);
            const isPast = date.getTime() < today.getTime();
            const dayTasks = scheduled.filter(t => sameDay(new Date(t.dueDate as string), date));
            const totalMins = dayTasks.filter(t => statusOf(t) !== 'done').reduce((sum, t) => sum + (t.estimatedTime || 0), 0);
            const isDragTarget = dragOverDate === k;
            const isAdding = addingDayKey === k;

            return (
              <div
                className={`group/day flex flex-col bg-white p-2 transition dark:bg-slate-900/95 ${
                  calMode === 'week' ? 'min-h-[340px]' : 'min-h-[108px]'
                } ${inMonth ? '' : 'opacity-45'} ${
                  isDragTarget ? 'bg-indigo-50/90 ring-2 ring-inset ring-indigo-500 dark:bg-indigo-500/20' : ''
                }`}
                key={k}
                onDragLeave={e => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverDate(d => (d === k ? null : d));
                }}
                onDragOver={e => {
                  if (!e.dataTransfer.types.includes('text/task-id')) return;
                  e.preventDefault();
                  setDragOverDate(k);
                }}
                onDrop={e => {
                  e.preventDefault();
                  setDragOverDate(null);
                  const id = e.dataTransfer.getData('text/task-id');
                  if (id) onRescheduleTask(id, toDueIso(date));
                }}>
                <div className="mb-1.5 flex items-center justify-between gap-1">
                  <span
                    className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-bold tabular-nums ${
                      isToday
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : isPast
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-slate-700 dark:text-slate-200'
                    }`}>
                    {date.getDate()}
                  </span>
                  <div className="flex items-center gap-1">
                    {totalMins > 0 && calMode === 'week' && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
                        <Clock className="h-2.5 w-2.5" />
                        {formatMinutes(totalMins)}
                      </span>
                    )}
                    <button
                      aria-label={`Add task on ${date.toLocaleDateString()}`}
                      className="rounded-md p-0.5 text-slate-400 opacity-0 transition hover:bg-indigo-50 hover:text-indigo-600 group-hover/day:opacity-100 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                      onClick={() => {
                        setAddingDayKey(isAdding ? null : k);
                        setDraftTitle('');
                      }}
                      title="Add task on this day"
                      type="button">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isAdding && (
                  <form
                    className="mb-1.5 rounded-lg border border-indigo-400 bg-white p-1 shadow-sm dark:bg-slate-800"
                    onSubmit={async e => {
                      e.preventDefault();
                      const val = draftTitle.trim();
                      if (!val) return;
                      setDraftTitle('');
                      setAddingDayKey(null);
                      await onCreateOnDate(val, toDueIso(date));
                    }}>
                    <input
                      autoFocus
                      className="w-full border-0 bg-transparent px-1 py-0.5 text-[11.5px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
                      onBlur={() => {
                        if (!draftTitle.trim()) setAddingDayKey(null);
                      }}
                      onChange={e => setDraftTitle(e.target.value)}
                      onKeyDown={e => e.key === 'Escape' && setAddingDayKey(null)}
                      placeholder="Task title…"
                      value={draftTitle}
                    />
                  </form>
                )}

                <div className="flex-1 space-y-1 overflow-y-auto">
                  {(calMode === 'week' ? dayTasks : dayTasks.slice(0, 4)).map(t => {
                    const done = statusOf(t) === 'done';
                    return (
                      <div
                        className={`group/item flex cursor-grab items-start gap-1.5 rounded-lg border px-1.5 py-1 text-left transition active:cursor-grabbing ${
                          t._id === selectedId
                            ? 'border-indigo-400 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                            : done
                              ? 'border-transparent bg-slate-50/70 text-slate-400 dark:bg-slate-800/40 dark:text-slate-500'
                              : isPast && !isToday
                                ? 'border-rose-200/70 bg-rose-50/50 text-slate-800 hover:border-rose-300 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-slate-100'
                                : 'border-slate-200/70 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200'
                        }`}
                        draggable
                        key={t._id}
                        onClick={() => onSelectTask(t)}
                        onDragStart={e => {
                          e.dataTransfer.setData('text/task-id', t._id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}>
                        {calMode === 'week' ? (
                          <button
                            aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                            className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition ${
                              done
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-slate-300 text-transparent hover:border-emerald-500 hover:text-emerald-500 dark:border-slate-600'
                            }`}
                            onClick={e => {
                              e.stopPropagation();
                              onToggleComplete(t, e);
                            }}
                            type="button">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </button>
                        ) : (
                          <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_META[t.priority].dot}`} />
                        )}
                        <span className={`min-w-0 flex-1 text-[11px] font-medium leading-tight ${calMode === 'week' ? 'line-clamp-2' : 'truncate'} ${done ? 'line-through' : ''}`}>
                          {t.title}
                        </span>
                      </div>
                    );
                  })}
                  {calMode === 'month' && dayTasks.length > 4 && (
                    <p className="px-1 text-[10px] font-semibold text-indigo-500">+{dayTasks.length - 4} more</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Draggable Unscheduled Backlog Sidebar */}
      {showBacklog && (
        <aside className="hidden w-[250px] shrink-0 flex-col rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60 lg:flex">
          <div className="mb-2 flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-indigo-500" />
            <h4 className="text-[12.5px] font-bold text-slate-700 dark:text-slate-200">Unscheduled</h4>
            <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-300">
              {unscheduled.length}
            </span>
          </div>
          <p className="mb-2.5 text-[11px] text-slate-400">Drag any task onto a day to schedule it.</p>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {unscheduled.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-[12px] text-slate-400 dark:border-slate-800">
                Everything is scheduled!
              </p>
            ) : (
              unscheduled.map(t => (
                <div
                  className="cursor-grab rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 shadow-sm transition hover:border-indigo-300 hover:shadow active:cursor-grabbing dark:border-slate-800 dark:bg-slate-900"
                  draggable
                  key={t._id}
                  onClick={() => onSelectTask(t)}
                  onDragStart={e => {
                    e.dataTransfer.setData('text/task-id', t._id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}>
                  <div className="flex items-start gap-2">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${PRIORITY_META[t.priority].dot}`} />
                    <span className="min-w-0 flex-1 text-[12px] font-medium leading-snug text-slate-700 dark:text-slate-200">{t.title}</span>
                  </div>
                  {t.estimatedTime ? (
                    <span className="mt-1 inline-flex items-center gap-1 pl-4 text-[10.5px] text-slate-400">
                      <Clock className="h-2.5 w-2.5" /> {formatMinutes(t.estimatedTime)}
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
