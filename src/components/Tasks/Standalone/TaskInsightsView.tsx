/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  AlertTriangle,
  Archive,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  Hourglass,
  TrendingUp,
} from 'lucide-react';
import React, {useMemo} from 'react';

import {useTaskCategories} from '../TaskExtras';
import {
  bucketOf,
  completedTime,
  completionStreak,
  daysUntil,
  formatMinutes,
  PRIORITY_META,
  staleDays,
  startOfDay,
  statusOf,
  Task,
  TASK_BUCKETS,
  vendorOf,
} from '../types';
import {dueInDays} from './shared';

interface TaskInsightsViewProps {
  tasks: Task[];
  onOpenTask: (task: Task) => void;
  onBumpToToday: (task: Task, dueIso: string) => void;
  onArchiveTask: (task: Task) => void;
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function TaskInsightsView({tasks, onOpenTask, onBumpToToday, onArchiveTask}: TaskInsightsViewProps) {
  const live = useMemo(() => tasks.filter(t => !t.isTemplate), [tasks]);
  const categories = useTaskCategories();

  const metrics = useMemo(() => {
    const active = live.filter(t => !t.isArchived && statusOf(t) !== 'done');
    const done = live.filter(t => !t.isArchived && statusOf(t) === 'done');
    const overdue = active.filter(t => (daysUntil(t.dueDate) ?? 1) < 0);
    const streak = completionStreak(live);
    const total = active.length + done.length;
    const rate = total ? Math.round((done.length / total) * 100) : 0;
    const focusMins = live.reduce((acc, t) => acc + (t.actualMinutes || 0), 0);
    const estimatedOpen = active.reduce((acc, t) => acc + (t.estimatedTime || 0), 0);

    // Last 14 days completion velocity
    const last14 = Array.from({length: 14}, (_, i) => {
      const d = startOfDay(new Date());
      d.setDate(d.getDate() - (13 - i));
      const ts = d.getTime();
      const count = done.filter(t => startOfDay(new Date(completedTime(t))).getTime() === ts).length;
      return {date: d, count};
    });
    const maxDay = Math.max(1, ...last14.map(x => x.count));
    const avg14 = (last14.reduce((s, x) => s + x.count, 0) / 14).toFixed(1);

    // By bucket (open)
    const byBucket = TASK_BUCKETS.map(b => ({
      ...b,
      open: active.filter(t => bucketOf(t) === b.key).length,
      done: done.filter(t => bucketOf(t) === b.key).length,
    }));

    // By priority (open)
    const byPriority = (['High', 'Medium', 'Low', 'None'] as const).map(p => ({
      priority: p,
      count: active.filter(t => t.priority === p).length,
    }));

    // Top projects/vendors (open)
    const projMap = new Map<string, number>();
    active.forEach(t => {
      const name = vendorOf(t)?.name;
      if (name) projMap.set(name, (projMap.get(name) || 0) + 1);
    });
    const topProjects = [...projMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    // Stale tasks (>14d untouched)
    const stale = active
      .filter(t => staleDays(t) >= 14)
      .sort((a, b) => staleDays(b) - staleDays(a))
      .slice(0, 8);

    return {active, done, overdue, streak, rate, focusMins, estimatedOpen, last14, maxDay, avg14, byBucket, byPriority, topProjects, stale};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, categories]);

  const todayIso = dueInDays(0);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="rounded-2xl border border-orange-200/70 bg-gradient-to-br from-orange-50 to-amber-50/60 p-4 dark:border-orange-500/25 dark:from-orange-500/15 dark:to-amber-500/5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700/80 dark:text-orange-300">Active Streak</span>
            <Flame className="h-5 w-5 text-orange-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {metrics.streak} <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">days</span>
          </p>
          <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">Avg {metrics.avg14} tasks/day (14d)</p>
        </div>

        <div className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 to-teal-50/60 p-4 dark:border-emerald-500/25 dark:from-emerald-500/15 dark:to-teal-500/5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-300">Completion Rate</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">{metrics.rate}%</p>
          <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
            {metrics.done.length} done · {metrics.active.length} open
          </p>
        </div>

        <div className="rounded-2xl border border-indigo-200/70 bg-gradient-to-br from-indigo-50 to-violet-50/60 p-4 dark:border-indigo-500/25 dark:from-indigo-500/15 dark:to-violet-500/5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700/80 dark:text-indigo-300">Focus Logged</span>
            <Clock className="h-5 w-5 text-indigo-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {metrics.focusMins ? formatMinutes(metrics.focusMins) : '0m'}
          </p>
          <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
            {metrics.estimatedOpen ? `${formatMinutes(metrics.estimatedOpen)} estimated open` : 'Use Focus Timer to log'}
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200/70 bg-gradient-to-br from-rose-50 to-pink-50/60 p-4 dark:border-rose-500/25 dark:from-rose-500/15 dark:to-pink-500/5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700/80 dark:text-rose-300">Overdue Now</span>
            <AlertTriangle className="h-5 w-5 text-rose-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">{metrics.overdue.length}</p>
          <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
            {metrics.overdue.length === 0 ? 'Right on schedule!' : 'Needs triage or reschedule'}
          </p>
        </div>
      </div>

      {/* 14-day velocity chart */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-slate-800 dark:text-slate-100">
              <TrendingUp className="h-4 w-4 text-indigo-500" />
              Completion Velocity — Last 14 Days
            </h3>
            <p className="text-[12px] text-slate-400">Daily completed tasks across all categories</p>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11.5px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            {metrics.last14.reduce((s, d) => s + d.count, 0)} completed
          </span>
        </div>
        <div className="flex items-end gap-2 pt-2" style={{height: 140}}>
          {metrics.last14.map((d, idx) => {
            const pct = Math.max(6, Math.round((d.count / metrics.maxDay) * 100));
            const isToday = idx === metrics.last14.length - 1;
            return (
              <div className="group flex flex-1 flex-col items-center gap-1.5" key={d.date.toISOString()}>
                <span className="text-[10.5px] font-bold tabular-nums text-slate-500 opacity-0 transition group-hover:opacity-100 dark:text-slate-300">
                  {d.count}
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all ${
                      d.count === 0
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : isToday
                          ? 'bg-gradient-to-t from-indigo-600 to-violet-400 shadow-sm shadow-indigo-500/30'
                          : 'bg-gradient-to-t from-indigo-500/80 to-sky-400/80 group-hover:from-indigo-500 group-hover:to-sky-400'
                    }`}
                    style={{height: `${d.count === 0 ? 6 : pct}%`}}
                    title={`${d.date.toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})}: ${d.count} completed`}
                  />
                </div>
                <span className={`text-[10px] font-semibold ${isToday ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400'}`}>
                  {DAY_SHORT[d.date.getDay()].slice(0, 2)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Category & Priority distribution */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <h3 className="mb-3.5 text-[13.5px] font-bold text-slate-800 dark:text-slate-100">Open Workload by Category</h3>
          <div className="space-y-3">
            {metrics.byBucket.map(b => {
              const total = Math.max(1, metrics.active.length);
              const pct = Math.round((b.open / total) * 100);
              return (
                <div key={b.key}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{b.label}</span>
                    <span className="font-mono text-[11.5px] font-semibold text-slate-400">
                      {b.open} open · {b.done} done
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{width: `${pct}%`}} />
                  </div>
                </div>
              );
            })}
          </div>

          <h4 className="mb-2.5 mt-6 text-[12px] font-bold uppercase tracking-wider text-slate-400">Open by Priority</h4>
          <div className="grid grid-cols-4 gap-2">
            {metrics.byPriority.map(p => (
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-center dark:border-slate-800 dark:bg-slate-800/50" key={p.priority}>
                <span className={`mx-auto mb-1 block h-2.5 w-2.5 rounded-full ${PRIORITY_META[p.priority].dot}`} />
                <p className="text-lg font-extrabold tabular-nums text-slate-800 dark:text-white">{p.count}</p>
                <p className="text-[10.5px] font-semibold text-slate-400">{p.priority}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Stale Tasks Radar (Backlog Hygiene) */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-[13.5px] font-bold text-slate-800 dark:text-slate-100">
                <Hourglass className="h-4 w-4 text-amber-500" />
                Backlog Hygiene — Stale Tasks
              </h3>
              <p className="text-[11.5px] text-slate-400">Open tasks untouched for 14+ days</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              {metrics.stale.length}
            </span>
          </div>

          {metrics.stale.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-slate-800">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
              <p className="mt-2 text-[13px] font-semibold text-slate-700 dark:text-slate-200">Zero stale tasks!</p>
              <p className="text-[11.5px] text-slate-400">Your backlog is crisp and actively maintained.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {metrics.stale.map(t => (
                <div
                  className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 transition hover:border-slate-200 dark:border-slate-800 dark:bg-slate-800/40"
                  key={t._id}>
                  <button className="min-w-0 flex-1 text-left" onClick={() => onOpenTask(t)} type="button">
                    <p className="truncate text-[12.5px] font-semibold text-slate-800 hover:text-indigo-600 dark:text-slate-100">{t.title}</p>
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">{staleDays(t)} days untouched</p>
                  </button>
                  <button
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500 dark:hover:text-white"
                    onClick={() => onBumpToToday(t, todayIso)}
                    title="Schedule for Today"
                    type="button">
                    <CalendarClock className="h-3 w-3" /> Today
                  </button>
                  <button
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700"
                    onClick={() => onArchiveTask(t)}
                    title="Archive stale task"
                    type="button">
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {metrics.topProjects.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <h4 className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Busiest Projects & Vendors</h4>
              <div className="flex flex-wrap gap-1.5">
                {metrics.topProjects.map(([name, count]) => (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    key={name}>
                    {name}
                    <span className="rounded-full bg-indigo-50 px-1.5 text-[10.5px] font-bold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
