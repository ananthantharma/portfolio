/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Flag,
  Flame,
  Hash,
  Inbox,
  Layers,
  ListChecks,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Square,
  SquareCheck,
  X,
} from 'lucide-react';
import React, {useState} from 'react';

import {AttachmentChip} from '../TaskAttachments';
import TaskChecklist from '../TaskChecklist';
import {CopySubjectButton, initialsOf, LinkVendorButton} from '../TaskExtras';
import {CATEGORY_COLORS} from '../TaskQuickMenu';
import {ColorButton, tintStyle} from '../TaskRow';
import {
  bucketOf,
  daysUntil,
  formatDue,
  formatMinutes,
  staleDays,
  Status,
  statusOf,
  subtaskProgress,
  Task,
  TASK_BUCKETS,
  vendorIdOf,
} from '../types';
import {dueInDays, GroupBy, Lane, nextMondayOffset, StandaloneScope, TONES} from './shared';

interface TaskListViewProps {
  dark: boolean;
  scope: StandaloneScope;
  groupBy: GroupBy;
  catTab: string;
  split: boolean;
  compact: boolean;
  selectMode: boolean;
  selectedIds: Set<string>;
  activeTaskId: string | null;
  focusedTaskId: string | null;
  busyIds: string[];
  aiPlanningId: string | null;
  drafts: Record<string, Partial<Task>>;
  mineSections: Lane[];
  linkedSections: Lane[];
  visibleTasks: Task[];
  collapsed: string[];
  expanded: string[];
  canDropOnSections: boolean;
  groupMeta: (key: string) => {label: string; kind: string; Icon: typeof Inbox};
  groupKeyOf: (t: Task) => string;
  sectionKey: (side: string, key: string) => string;
  allSectionKeys: string[];
  emptyText: string;
  olderDone: {hidden: number; loaded: boolean; windowDays: number};
  onLoadOlderDone: () => void;
  onToggleCollapse: (key: string) => void;
  onSetManyCollapsed: (keys: string[], collapse: boolean) => void;
  onToggleExpanded: (id: string) => void;
  onSetManyExpanded: (ids: string[], open: boolean) => void;
  onSelectTask: (task: Task) => void;
  onToggleBulkSelect: (taskId: string) => void;
  onToggleComplete: (task: Task, e?: React.MouseEvent) => void;
  onSetStatus: (task: Task, status: Status) => void;
  onCyclePriority: (task: Task) => void;
  onSetDue: (task: Task, dueDate: string | null) => void;
  onRenameTask: (task: Task, title: string) => void;
  onStartFocus: (task: Task) => void;
  onAiBreakdown: (task: Task) => void;
  onOpenMenu: (task: Task, x: number, y: number) => void;
  onDropOnSection: (lane: Lane, taskId: string) => void;
  onQuickAddInLane: (lane: Lane, title: string) => Promise<void> | void;
  onTagClick: (tag: string) => void;
}

const PRIORITY_COLORS: Record<Task['priority'], string> = {
  High: '#e11d48',
  Medium: '#f59e0b',
  Low: '#0ea5e9',
  None: '#94a3b8',
};

export default function TaskListView({
  dark,
  scope,
  groupBy,
  catTab,
  split,
  compact,
  selectMode,
  selectedIds,
  activeTaskId,
  focusedTaskId,
  busyIds,
  aiPlanningId,
  drafts,
  mineSections,
  linkedSections,
  visibleTasks,
  collapsed,
  expanded,
  canDropOnSections,
  groupMeta,
  groupKeyOf,
  sectionKey,
  allSectionKeys,
  emptyText,
  olderDone,
  onLoadOlderDone,
  onToggleCollapse,
  onSetManyCollapsed,
  onToggleExpanded,
  onSetManyExpanded,
  onSelectTask,
  onToggleBulkSelect,
  onToggleComplete,
  onSetStatus,
  onCyclePriority,
  onSetDue,
  onRenameTask,
  onStartFocus,
  onAiBreakdown,
  onOpenMenu,
  onDropOnSection,
  onQuickAddInLane,
  onTagClick,
}: TaskListViewProps) {
  const [dragTask, setDragTask] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [duePopoverId, setDuePopoverId] = useState<string | null>(null);
  const [addingLaneKey, setAddingLaneKey] = useState<string | null>(null);
  const [laneDraft, setLaneDraft] = useState('');

  if (!visibleTasks.length) {
    return (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-50 to-emerald-50 text-indigo-500 ring-1 ring-indigo-100 dark:from-indigo-500/15 dark:to-emerald-500/10 dark:text-indigo-300 dark:ring-indigo-500/20">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <p className="mt-4 text-[15px] font-bold text-slate-800 dark:text-slate-100">All clear here</p>
        <p className="mt-1 max-w-xs text-[13px] text-slate-500 dark:text-slate-400">{emptyText}</p>
      </div>
    );
  }

  const commitInlineRename = (task: Task) => {
    const trimmed = editTitle.trim();
    setEditingId(null);
    if (trimmed && trimmed !== task.title) {
      onRenameTask(task, trimmed);
    }
  };

  const renderRow = (t: Task) => {
    const done = statusOf(t) === 'done';
    const inProg = statusOf(t) === 'in-progress';
    const isSel = activeTaskId === t._id;
    const isChecked = selectedIds.has(t._id);
    const isFocusing = focusedTaskId === t._id;
    const isOpen = expanded.includes(t._id);
    const isPlanning = aiPlanningId === t._id;
    const {done: sd, total: st} = subtaskProgress(t);
    const d = daysUntil(t.dueDate);
    const stale = !done && staleDays(t) >= 14;
    const showLink = groupBy !== 'project' && scope.kind !== 'group';
    const showCategory = catTab === 'all' && groupBy !== 'category';
    const key = groupKeyOf(t);
    const linkMeta = key === 'none' ? null : groupMeta(key);
    const tint = dark ? undefined : tintStyle(t);

    return (
      <React.Fragment key={t._id}>
        <div
          className={`group relative cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 dark:border-slate-800/80 ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2.5'
          } ${
            isChecked
              ? 'bg-indigo-50/90 dark:bg-indigo-500/15'
              : isSel
                ? 'bg-indigo-50/50 dark:bg-slate-800/90'
                : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
          } ${dragTask === t._id ? 'opacity-40' : ''}`}
          draggable={canDropOnSections}
          onClick={e => {
            if (e.shiftKey || selectMode) {
              e.preventDefault();
              onToggleBulkSelect(t._id);
              return;
            }
            onSelectTask(t);
          }}
          onContextMenu={e => {
            e.preventDefault();
            e.stopPropagation();
            onOpenMenu(t, e.clientX, e.clientY);
          }}
          onDragEnd={() => setDragTask(null)}
          onDragStart={e => {
            e.dataTransfer.setData('text/task-id', t._id);
            e.dataTransfer.effectAllowed = 'move';
            setDragTask(t._id);
          }}
          style={tint}>
          {/* Subtle left indicator for In Progress / Focused */}
          {(inProg || isFocusing) && (
            <span
              className={`absolute inset-y-1.5 left-0.5 w-1 rounded-full ${
                isFocusing ? 'animate-pulse bg-indigo-500' : 'bg-amber-400'
              }`}
            />
          )}

          {/* First row: bulk select, checklist chevron, complete circle, priority, title, hover tools, due date, menu */}
          <div className="flex items-center gap-2">
            {/* Bulk select box */}
            <button
              aria-label={isChecked ? `Deselect ${t.title}` : `Select ${t.title}`}
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition ${
                selectMode || isChecked
                  ? 'opacity-100'
                  : 'w-0 overflow-hidden opacity-0 group-hover:w-5 group-hover:opacity-100'
              } ${isChecked ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-300 hover:text-slate-500 dark:text-slate-600'}`}
              onClick={e => {
                e.stopPropagation();
                onToggleBulkSelect(t._id);
              }}
              type="button">
              {isChecked ? <SquareCheck className="h-4 w-4" /> : <Square className="h-4 w-4" />}
            </button>

            {/* Checklist chevron */}
            <button
              aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Hide' : 'Show'} checklist for ${t.title}`}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition hover:bg-slate-200/70 dark:hover:bg-slate-700 ${
                isOpen ? 'text-slate-700 dark:text-slate-200' : st ? 'text-slate-500 dark:text-slate-400' : 'text-slate-300 dark:text-slate-600'
              }`}
              onClick={e => {
                e.stopPropagation();
                onToggleExpanded(t._id);
              }}
              title={isOpen ? 'Hide checklist' : st ? `Show checklist (${sd}/${st})` : 'Add checklist'}
              type="button">
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
            </button>

            {/* Completion checkbox */}
            <button
              aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
              className={`flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                done
                  ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                  : t.priority === 'High'
                    ? 'border-rose-400/80 text-transparent hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-500 dark:border-rose-500/60'
                    : 'border-slate-300 text-transparent hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-500 dark:border-slate-600'
              }`}
              disabled={busyIds.includes(t._id)}
              onClick={e => {
                e.stopPropagation();
                onToggleComplete(t, e);
              }}
              type="button">
              <Check className="h-3 w-3" strokeWidth={3} />
            </button>

            {/* Priority clickable flag */}
            <button
              aria-label={`Priority: ${t.priority} (click to cycle)`}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition hover:bg-slate-200/60 dark:hover:bg-slate-700"
              onClick={e => {
                e.stopPropagation();
                onCyclePriority(t);
              }}
              title={`Priority: ${t.priority} — click to cycle`}
              type="button">
              {t.priority !== 'None' ? (
                <Flag className="h-3.5 w-3.5" fill={PRIORITY_COLORS[t.priority]} style={{color: PRIORITY_COLORS[t.priority]}} />
              ) : (
                <Flag className="h-3 w-3 text-slate-300 opacity-0 transition group-hover:opacity-100 dark:text-slate-600" />
              )}
            </button>

            {/* Title (double-click to inline rename) */}
            {editingId === t._id ? (
              <input
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-indigo-400 bg-white px-2 py-0.5 text-[13.5px] font-medium text-slate-900 outline-none ring-2 ring-indigo-500/20 dark:bg-slate-900 dark:text-white"
                onBlur={() => commitInlineRename(t)}
                onChange={e => setEditTitle(e.target.value)}
                onClick={e => e.stopPropagation()}
                onKeyDown={e => {
                  if (e.key === 'Enter') commitInlineRename(t);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                value={editTitle}
              />
            ) : (
              <span
                className={`min-w-0 flex-1 truncate text-[13.5px] font-medium ${
                  done
                    ? 'text-slate-400 line-through decoration-slate-300 dark:text-slate-500'
                    : 'text-slate-800 dark:text-slate-100'
                }`}
                onDoubleClick={e => {
                  e.stopPropagation();
                  setEditingId(t._id);
                  setEditTitle(t.title);
                }}
                title={`${t.title} (double-click to rename)`}>
                {t.title}
                {t.hasPage && <FileText aria-label="Has a private page" className="ml-1.5 inline-block h-3.5 w-3.5 align-[-2px] text-indigo-400" />}
                {drafts[t._id] && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" title="Unsaved edits" />}
              </span>
            )}

            {/* Quick hover action dock */}
            <div className="hidden shrink-0 items-center gap-0.5 rounded-lg bg-white/90 px-1 py-0.5 shadow-sm ring-1 ring-slate-200/80 group-hover:flex dark:bg-slate-900/95 dark:ring-slate-700" onClick={e => e.stopPropagation()}>
              {!done && (
                <>
                  <button
                    className={`rounded-md p-1 transition ${
                      isFocusing
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300'
                    }`}
                    onClick={() => onStartFocus(t)}
                    title="Start Zen Focus Timer"
                    type="button">
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className={`rounded-md p-1 transition ${
                      inProg
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/20 dark:hover:text-amber-300'
                    }`}
                    onClick={() => onSetStatus(t, inProg ? 'todo' : 'in-progress')}
                    title={inProg ? 'Move back to To Do' : 'Mark In Progress'}
                    type="button">
                    <Flame className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className="rounded-md p-1 text-slate-400 transition hover:bg-violet-50 hover:text-violet-600 dark:hover:bg-violet-500/20 dark:hover:text-violet-300"
                    disabled={isPlanning}
                    onClick={() => onAiBreakdown(t)}
                    title="AI Breakdown: auto-generate checklist steps with Gemini"
                    type="button">
                    {isPlanning ? <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" /> : <Sparkles className="h-3.5 w-3.5" />}
                  </button>
                  <div className="relative">
                    <button
                      className="rounded-md p-1 text-slate-400 transition hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
                      onClick={() => setDuePopoverId(id => (id === t._id ? null : t._id))}
                      title="Quick reschedule due date"
                      type="button">
                      <Calendar className="h-3.5 w-3.5" />
                    </button>
                    {duePopoverId === t._id && (
                      <div className="absolute right-0 top-full z-50 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                        {[
                          {label: 'Today', days: 0},
                          {label: 'Tomorrow', days: 1},
                          {label: 'Next Monday', days: nextMondayOffset()},
                          {label: 'In 1 week', days: 7},
                        ].map(opt => (
                          <button
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                            key={opt.label}
                            onClick={() => {
                              onSetDue(t, dueInDays(opt.days));
                              setDuePopoverId(null);
                            }}
                            type="button">
                            {opt.label}
                          </button>
                        ))}
                        <div className="mt-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                          <input
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11.5px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            onChange={e => {
                              if (e.target.value) onSetDue(t, new Date(`${e.target.value}T17:00:00`).toISOString());
                              setDuePopoverId(null);
                            }}
                            type="date"
                          />
                        </div>
                        {t.dueDate && (
                          <button
                            className="mt-1 flex w-full items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                            onClick={() => {
                              onSetDue(t, null);
                              setDuePopoverId(null);
                            }}
                            type="button">
                            <X className="h-3 w-3" /> Clear date
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
              <CopySubjectButton size={13} subject={t.emailSubject} />
              <ColorButton task={t} />
            </div>

            {/* Due date / Completed date badge */}
            <span className="shrink-0 text-right">
              {done && t.completedAt ? (
                <span className="text-[11.5px] tabular-nums text-slate-400">
                  {new Date(t.completedAt).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}
                </span>
              ) : t.dueDate ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums ${
                    d !== null && d < 0
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                      : d === 0
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}>
                  {formatDue(t.dueDate)}
                </span>
              ) : null}
            </span>

            {/* Context menu button */}
            <button
              aria-label={`More options for ${t.title}`}
              className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              onClick={e => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                onOpenMenu(t, r.right - 264, r.bottom + 4);
              }}
              title="More options (right-click anywhere on row)"
              type="button">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>

          {/* Second metadata line (hidden in compact mode unless important badges exist) */}
          {(!compact || inProg || st > 0 || t.assignedTo?.name || (t.tags?.length ?? 0) > 0 || !!t.estimatedTime) && (
            <div
              className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 ${compact ? 'mt-0.5 pl-[56px]' : 'mt-1.5 pl-[58px]'}`}
              onClick={e => e.stopPropagation()}>
              {inProg && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  In progress
                </span>
              )}
              {isFocusing && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10.5px] font-bold text-white">
                  Focusing now
                </span>
              )}
              {showCategory && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span className="h-2 w-2 rounded-full" style={{background: CATEGORY_COLORS[bucketOf(t)]}} />
                  {TASK_BUCKETS.find(b => b.key === bucketOf(t))?.short}
                </span>
              )}
              {showLink ? (
                <span className="max-w-[200px]">
                  <LinkVendorButton
                    className={`flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-[1px] text-[11px] font-medium transition ${
                      linkMeta
                        ? 'border-slate-200 bg-white/80 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80'
                        : 'border-dashed border-slate-300 text-slate-400 opacity-0 hover:border-slate-400 hover:text-slate-600 group-hover:opacity-100 dark:border-slate-700'
                    }`}
                    task={t}>
                    {linkMeta ? (
                      <span className="flex min-w-0 items-center gap-1" style={{color: dark ? '#cbd5e1' : TONES[linkMeta.kind].ink}}>
                        <linkMeta.Icon className="h-3 w-3 shrink-0" style={{color: TONES[linkMeta.kind].accent}} />
                        <span className="truncate">{linkMeta.label}</span>
                      </span>
                    ) : (
                      <>
                        <Plus className="h-2.5 w-2.5" /> Link
                      </>
                    )}
                  </LinkVendorButton>
                </span>
              ) : (
                !vendorIdOf(t) && (
                  <span className="opacity-0 transition group-hover:opacity-100">
                    <LinkVendorButton task={t} />
                  </span>
                )
              )}
              {groupBy !== 'person' && t.assignedTo?.name && (
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-600 dark:text-slate-300" title={`Assigned to ${t.assignedTo.name}`}>
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[8.5px] font-bold text-white">
                    {initialsOf(t.assignedTo.name)}
                  </span>
                  <span className="truncate">{t.assignedTo.name.split(' ')[0]}</span>
                </span>
              )}
              {st > 0 && (
                <button
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums transition hover:bg-slate-200/70 dark:hover:bg-slate-700 ${
                    sd === st ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                  onClick={() => onToggleExpanded(t._id)}
                  title={isOpen ? 'Hide checklist' : 'Show checklist'}
                  type="button">
                  <ListChecks className="h-3 w-3" />
                  {sd}/{st}
                  <span className="hidden h-1 w-8 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700 sm:inline-block">
                    <span className="block h-full rounded-full bg-emerald-500" style={{width: `${Math.round((sd / st) * 100)}%`}} />
                  </span>
                </button>
              )}
              {(t.estimatedTime || t.actualMinutes) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                  <Clock className="h-3 w-3" />
                  {t.estimatedTime ? formatMinutes(t.estimatedTime) : ''}
                  {t.actualMinutes ? ` (${formatMinutes(t.actualMinutes)} logged)` : ''}
                </span>
              )}
              <AttachmentChip className="text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200" task={t} />
              {t.recurrence?.freq && t.recurrence.freq !== 'none' && (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-violet-500 dark:text-violet-400" title={`Repeats ${t.recurrence.freq}`}>
                  <Repeat className="h-3 w-3" />
                </span>
              )}
              {(t.tags || []).slice(0, 3).map(tag => (
                <button
                  className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                  key={tag}
                  onClick={() => onTagClick(tag)}
                  type="button">
                  <Hash className="h-2.5 w-2.5 opacity-60" />
                  {tag}
                </button>
              ))}
              {stale && (
                <span className="text-[10.5px] font-medium text-amber-600/80 dark:text-amber-400/80" title="Untouched for over 2 weeks">
                  · {staleDays(t)}d quiet
                </span>
              )}
            </div>
          )}
        </div>
        {isOpen && <TaskChecklist task={t} />}
      </React.Fragment>
    );
  };

  const columns = split
    ? [
        {side: 'mine', title: 'My Tasks', Icon: Inbox, sections: mineSections, empty: 'No personal tasks in this view.'},
        {
          side: 'linked',
          title: 'Vendors, Projects & People',
          Icon: Layers,
          sections: linkedSections,
          empty: 'Tasks linked to a vendor, project, or person appear here.',
        },
      ]
    : [{side: 'all', title: '', Icon: Inbox, sections: mineSections, empty: emptyText}];

  return (
    <div className="space-y-4">
      {/* Subtle utility bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
        <span className="text-[11px] font-normal text-slate-400">
          Tip: double-click any title to rename · hover for Focus, AI steps & quick reschedule
        </span>
        <div className="flex items-center gap-3">
          {allSectionKeys.length > 1 && (
            <>
              <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyCollapsed(allSectionKeys, true)} type="button">
                Collapse groups
              </button>
              <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyCollapsed(allSectionKeys, false)} type="button">
                Expand groups
              </button>
              <span className="h-3 w-px bg-slate-200 dark:bg-slate-700" />
            </>
          )}
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyExpanded(visibleTasks.map(t => t._id), true)} type="button">
            Open checklists
          </button>
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyExpanded(visibleTasks.map(t => t._id), false)} type="button">
            Close checklists
          </button>
        </div>
      </div>

      <div className={split ? 'grid items-start gap-6 xl:grid-cols-2' : 'mx-auto max-w-[1160px]'}>
        {columns.map(col => (
          <div className="min-w-0 space-y-4" key={col.side}>
            {col.title && (
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                <col.Icon className="h-4 w-4 text-indigo-500" />
                <h4 className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">{col.title}</h4>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {col.sections.reduce((n, sec) => n + sec.tasks.length, 0)}
                </span>
              </div>
            )}
            {!col.sections.length && (
              <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-[13px] text-slate-400 dark:border-slate-800">
                {col.empty}
              </p>
            )}
            {col.sections.map(sec => {
              const secKey = sectionKey(col.side, sec.key);
              const dropKey = `${col.side}:${sec.key}`;
              const isCollapsed = collapsed.includes(secKey);
              const isAddingHere = addingLaneKey === dropKey;

              const dropProps = canDropOnSections
                ? {
                    onDragLeave: (e: React.DragEvent) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(d => (d === dropKey ? null : d));
                    },
                    onDragOver: (e: React.DragEvent) => {
                      if (!e.dataTransfer.types.includes('text/task-id')) return;
                      e.preventDefault();
                      setDragOver(dropKey);
                    },
                    onDrop: (e: React.DragEvent) => {
                      e.preventDefault();
                      setDragOver(null);
                      setDragTask(null);
                      const id = e.dataTransfer.getData('text/task-id');
                      if (id) onDropOnSection(sec, id);
                    },
                  }
                : {};

              return (
                <section
                  className={`rounded-2xl transition ${
                    dragOver === dropKey ? 'bg-indigo-50/70 ring-2 ring-indigo-400/60 dark:bg-indigo-500/10' : ''
                  }`}
                  key={sec.key}
                  {...dropProps}>
                  {sec.label && (
                    <div className="mb-1.5 flex items-center gap-2 rounded-xl border px-3 py-2 transition" style={{background: dark ? sec.tone.darkBg : sec.tone.bg, borderColor: dark ? 'rgba(255,255,255,0.08)' : sec.tone.line}}>
                      <button
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => onToggleCollapse(secKey)}
                        type="button">
                        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} style={{color: sec.tone.accent}} />
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white shadow-sm" style={{background: sec.tone.accent}}>
                          {sec.kind === 'person' && sec.key !== '~' ? (
                            <span className="text-[9.5px] font-bold">{initialsOf(sec.label)}</span>
                          ) : (
                            <sec.Icon className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold" style={{color: dark ? '#f1f5f9' : sec.tone.ink}}>
                          {sec.label}
                        </span>
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold tabular-nums dark:bg-slate-900/70" style={{color: dark ? '#e2e8f0' : sec.tone.ink}}>
                          {sec.tasks.length}
                        </span>
                      </button>
                      {scope.kind !== 'smart' || (scope.key !== 'done' && scope.key !== 'archive') ? (
                        <button
                          aria-label={`Quick add task to ${sec.label}`}
                          className="rounded-lg p-1 text-slate-500 transition hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                          onClick={() => {
                            if (isCollapsed) onToggleCollapse(secKey);
                            setAddingLaneKey(isAddingHere ? null : dropKey);
                            setLaneDraft('');
                          }}
                          title={`Add a task to ${sec.label}`}
                          type="button">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  )}

                  {!isCollapsed && (
                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900/90">
                      {sec.tasks.map(renderRow)}
                      {isAddingHere && (
                        <form
                          className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/80 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-800/50"
                          onSubmit={async e => {
                            e.preventDefault();
                            const val = laneDraft.trim();
                            if (!val) return;
                            setLaneDraft('');
                            setAddingLaneKey(null);
                            await onQuickAddInLane(sec, val);
                          }}>
                          <Plus className="h-4 w-4 text-indigo-500" />
                          <input
                            autoFocus
                            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-slate-100"
                            onChange={e => setLaneDraft(e.target.value)}
                            onKeyDown={e => e.key === 'Escape' && setAddingLaneKey(null)}
                            placeholder={`Add task to ${sec.label}… (Enter to save)`}
                            value={laneDraft}
                          />
                          <button className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11.5px] font-semibold text-white" type="submit">
                            Add
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ))}
      </div>

      {scope.kind === 'smart' && scope.key === 'done' && !olderDone.loaded && olderDone.hidden > 0 && (
        <div className="flex justify-center pt-2">
          <button
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            disabled={busyIds.includes('older-done')}
            onClick={onLoadOlderDone}
            type="button">
            {busyIds.includes('older-done') ? 'Loading…' : `Load ${olderDone.hidden} older completed tasks`}
          </button>
        </div>
      )}
    </div>
  );
}
