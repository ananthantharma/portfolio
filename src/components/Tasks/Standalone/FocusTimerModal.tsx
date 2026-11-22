/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  Check,
  CheckCircle2,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {api} from '../api';
import {formatMinutes, Subtask, subtaskProgress, Task} from '../types';

interface FocusTimerProps {
  task: Task;
  onClose: () => void;
  onCompleteTask: (task: Task, loggedMinutes: number) => void;
  onLogTime: (task: Task, addedMinutes: number) => void;
}

const PRESETS = [
  {label: '15m Sprint', minutes: 15},
  {label: '25m Focus', minutes: 25},
  {label: '45m Deep', minutes: 45},
  {label: '60m Block', minutes: 60},
  {label: 'Stopwatch', minutes: 0},
];

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function FocusTimerModal({task, onClose, onCompleteTask, onLogTime}: FocusTimerProps) {
  const defaultMins = task.estimatedTime && task.estimatedTime <= 90 ? task.estimatedTime : 25;
  const [targetSeconds, setTargetSeconds] = useState(defaultMins * 60);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [running, setRunning] = useState(true);
  const [zen, setZen] = useState(true);
  const [subtasks, setSubtasks] = useState<Subtask[]>(task.subtasks || []);
  const [newStep, setNewStep] = useState('');
  const finishedRef = useRef(false);

  useEffect(() => {
    setSubtasks(task.subtasks || []);
  }, [task.subtasks]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setElapsedSeconds(prev => {
        const next = prev + 1;
        if (targetSeconds > 0 && next >= targetSeconds && !finishedRef.current) {
          finishedRef.current = true;
          setRunning(false);
          // Subtle browser chime via Web Audio API
          try {
            const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
            gain.gain.setValueAtTime(0.12, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.7);
          } catch {
            // audio not available
          }
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, targetSeconds]);

  // Update browser tab title while focusing
  useEffect(() => {
    const prev = document.title;
    const display = targetSeconds > 0 ? formatClock(Math.max(0, targetSeconds - elapsedSeconds)) : formatClock(elapsedSeconds);
    document.title = `${running ? '▶' : '⏸'} ${display} · ${task.title}`;
    return () => {
      document.title = prev;
    };
  }, [elapsedSeconds, targetSeconds, running, task.title]);

  const remaining = targetSeconds > 0 ? Math.max(0, targetSeconds - elapsedSeconds) : elapsedSeconds;
  const progress = targetSeconds > 0 ? Math.min(1, elapsedSeconds / targetSeconds) : (elapsedSeconds % 60) / 60;
  const loggedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
  const hasElapsed = elapsedSeconds >= 15;

  const saveSubtasks = (next: Subtask[]) => {
    setSubtasks(next);
    void api.update(task._id, {subtasks: next}).catch(() => undefined);
  };

  const handleStopAndClose = () => {
    if (hasElapsed) onLogTime(task, loggedMinutes);
    onClose();
  };

  const handleComplete = () => {
    onCompleteTask(task, hasElapsed ? loggedMinutes : 0);
    onClose();
  };

  const choosePreset = (minutes: number) => {
    finishedRef.current = false;
    setTargetSeconds(minutes * 60);
    setElapsedSeconds(0);
    setRunning(true);
  };

  const {done: sd, total: st} = subtaskProgress({...task, subtasks});

  // Compact floating dock pill when minimized
  if (!zen) {
    return createPortal(
      <div className="fixed bottom-5 right-5 z-[240] flex items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/95 px-4 py-2.5 text-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.7)] backdrop-blur-xl">
        <span className={`flex h-2.5 w-2.5 rounded-full ${running ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'}`} />
        <div className="min-w-0 max-w-[200px]">
          <p className="truncate text-[12px] font-semibold text-slate-100">{task.title}</p>
          <p className="font-mono text-[13px] font-bold tracking-tight text-indigo-300 tabular-nums">
            {formatClock(remaining)}
            {targetSeconds > 0 && <span className="ml-1.5 font-sans text-[10px] font-medium text-slate-400">left</span>}
          </p>
        </div>
        <button
          aria-label={running ? 'Pause focus timer' : 'Resume focus timer'}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
          onClick={() => setRunning(r => !r)}
          type="button">
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button
          aria-label="Expand Zen Focus Mode"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          onClick={() => setZen(true)}
          title="Expand Zen Focus Mode"
          type="button">
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          aria-label="Complete task"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 transition hover:bg-emerald-500 hover:text-white"
          onClick={handleComplete}
          title="Complete task & log time"
          type="button">
          <CheckCircle2 className="h-4 w-4" />
        </button>
        <button
          aria-label="End focus session"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white"
          onClick={handleStopAndClose}
          title={hasElapsed ? `Stop & log ${loggedMinutes}m` : 'Close'}
          type="button">
          <X className="h-4 w-4" />
        </button>
      </div>,
      document.body,
    );
  }

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return createPortal(
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-slate-950/88 p-4 text-white backdrop-blur-2xl">
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-slate-900/95 to-slate-950/95 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)]">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
              <Flame className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-300">Zen Focus Session</p>
              <p className="text-[11.5px] text-slate-400">
                {task.actualMinutes ? `${formatMinutes(task.actualMinutes)} previously logged` : 'Stay locked in on one task'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-[12px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              onClick={() => setZen(false)}
              title="Minimize to floating bar"
              type="button">
              <Minimize2 className="h-3.5 w-3.5" /> Minimize
            </button>
            <button
              className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
              onClick={handleStopAndClose}
              title="Exit focus session"
              type="button">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Task title */}
          <div className="text-center">
            <h2 className="mx-auto max-w-lg text-[22px] font-bold tracking-tight text-white">{task.title}</h2>
            {task.notes && <p className="mx-auto mt-1.5 line-clamp-2 max-w-md text-[13px] text-slate-400">{task.notes}</p>}
          </div>

          {/* Preset pills */}
          <div className="mt-5 flex flex-wrap justify-center gap-1.5">
            {PRESETS.map(p => {
              const active = targetSeconds === p.minutes * 60;
              return (
                <button
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${
                    active
                      ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/40'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                  key={p.label}
                  onClick={() => choosePreset(p.minutes)}
                  type="button">
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Circular SVG timer */}
          <div className="my-6 flex flex-col items-center justify-center">
            <div className="relative flex h-60 w-60 items-center justify-center">
              <svg className="-rotate-90" height="240" width="240">
                <circle cx="120" cy="120" fill="none" r={radius} stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
                <circle
                  cx="120"
                  cy="120"
                  fill="none"
                  r={radius}
                  stroke="url(#focusGrad)"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  strokeWidth="10"
                  style={{transition: 'stroke-dashoffset 0.5s linear'}}
                />
                <defs>
                  <linearGradient id="focusGrad" x1="0%" x2="100%" y1="0%" y2="100%">
                    <stop offset="0%" stopColor="#818cf8" />
                    <stop offset="100%" stopColor="#34d399" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-[44px] font-bold tracking-tight text-white tabular-nums">{formatClock(remaining)}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-slate-400">
                  <Timer className="h-3.5 w-3.5 text-indigo-400" />
                  {targetSeconds === 0 ? 'Elapsed' : running ? 'Focusing…' : elapsedSeconds >= targetSeconds ? 'Session complete!' : 'Paused'}
                </span>
              </div>
            </div>

            {/* Timer controls */}
            <div className="mt-2 flex items-center gap-2.5">
              <button
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-slate-300 transition hover:bg-white/15 hover:text-white"
                onClick={() => {
                  finishedRef.current = false;
                  setElapsedSeconds(0);
                }}
                title="Reset timer"
                type="button">
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                className="flex h-12 items-center gap-2 rounded-2xl bg-indigo-500 px-7 text-[14px] font-bold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-400 active:scale-[0.98]"
                onClick={() => setRunning(r => !r)}
                type="button">
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? 'Pause' : 'Resume'}
              </button>
              {targetSeconds > 0 && (
                <button
                  className="flex h-11 items-center rounded-2xl bg-white/10 px-3.5 text-[12.5px] font-semibold text-slate-200 transition hover:bg-white/15"
                  onClick={() => {
                    finishedRef.current = false;
                    setTargetSeconds(s => s + 300);
                  }}
                  title="Add 5 minutes"
                  type="button">
                  +5m
                </button>
              )}
            </div>
          </div>

          {/* Interactive checklist inside Focus Mode */}
          <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-2.5 flex items-center justify-between text-[12px]">
              <span className="font-semibold text-slate-200">Checklist</span>
              {st > 0 && (
                <span className="font-mono text-[11px] text-emerald-300">
                  {sd}/{st} done
                </span>
              )}
            </div>
            <ul className="space-y-1.5">
              {subtasks.map((s, idx) => (
                <li className="flex items-center gap-2.5" key={s._id || `${idx}-${s.title}`}>
                  <button
                    className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition ${
                      s.isCompleted
                        ? 'border-emerald-400 bg-emerald-500 text-white'
                        : 'border-slate-600 text-transparent hover:border-emerald-400'
                    }`}
                    onClick={() => saveSubtasks(subtasks.map((x, j) => (j === idx ? {...x, isCompleted: !x.isCompleted} : x)))}
                    type="button">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </button>
                  <span className={`text-[13px] ${s.isCompleted ? 'text-slate-500 line-through' : 'text-slate-200'}`}>{s.title}</span>
                </li>
              ))}
            </ul>
            <form
              className="mt-2.5 flex items-center gap-2 border-t border-white/10 pt-2.5"
              onSubmit={e => {
                e.preventDefault();
                const val = newStep.trim();
                if (!val) return;
                setNewStep('');
                saveSubtasks([...subtasks, {title: val, isCompleted: false}]);
              }}>
              <Plus className="h-3.5 w-3.5 text-slate-400" />
              <input
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] text-white outline-none placeholder:text-slate-500 focus:ring-0"
                onChange={e => setNewStep(e.target.value)}
                placeholder="Add a step to stay on track…"
                value={newStep}
              />
            </form>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-900/60 px-6 py-3.5">
          <button
            className="rounded-xl px-3.5 py-2 text-[12.5px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            onClick={handleStopAndClose}
            type="button">
            {hasElapsed ? `Stop & log ${loggedMinutes}m` : 'Cancel'}
          </button>
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-[13px] font-bold text-white shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
            onClick={handleComplete}
            type="button">
            <CheckCircle2 className="h-4 w-4" />
            Complete task{hasElapsed ? ` (+${loggedMinutes}m)` : ''}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
