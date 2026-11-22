/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Columns2,
  Columns3,
  Columns4,
  FileText,
  Flag,
  Flame,
  GripVertical,
  Hash,
  Inbox,
  LayoutGrid,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Pin,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  ScrollText,
  Sparkles,
  Square,
  SquareCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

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
import {
  dueInDays,
  GroupBy,
  Lane,
  nextMondayOffset,
  readStorage,
  StandaloneScope,
  TONES,
  writeStorage,
} from './shared';

type GridLayout = '2' | '3' | '4' | 'masonry';

const CAT_STORAGE = {
  layout: 'STANDALONE_CAT_LAYOUT',
  order: 'STANDALONE_CAT_ORDER',
  pinned: 'STANDALONE_CAT_PINNED',
  wide: 'STANDALONE_CAT_WIDE',
  scrollCards: 'STANDALONE_CAT_SCROLL',
};

const PRIORITY_COLORS: Record<Task['priority'], string> = {
  High: '#e11d48',
  Medium: '#f59e0b',
  Low: '#0ea5e9',
  None: '#94a3b8',
};

interface TaskCategoryViewProps {
  dark: boolean;
  scope: StandaloneScope;
  groupBy: GroupBy;
  catTab: string;
  compact: boolean;
  selectMode: boolean;
  selectedIds: Set<string>;
  activeTaskId: string | null;
  focusedTaskId: string | null;
  busyIds: string[];
  aiPlanningId: string | null;
  drafts: Record<string, Partial<Task>>;
  lanes: Lane[];
  visibleTasks: Task[];
  collapsed: string[];
  expanded: string[];
  canDropTasks: boolean;
  groupMeta: (key: string) => {label: string; kind: string; Icon: typeof Inbox};
  groupKeyOf: (t: Task) => string;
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
  onDropTaskOnLane: (lane: Lane, taskId: string) => void;
  onQuickAddInLane: (lane: Lane, title: string) => Promise<void> | void;
  onTagClick: (tag: string) => void;
  onCreateGroup: (name: string) => Promise<void> | void;
  onRenameGroup: (groupId: string, name: string) => Promise<void> | void;
  onDeleteGroup: (groupId: string, name: string) => void;
}

export default function TaskCategoryView({
  dark,
  scope,
  groupBy,
  catTab,
  compact,
  selectMode,
  selectedIds,
  activeTaskId,
  focusedTaskId,
  busyIds,
  aiPlanningId,
  drafts,
  lanes,
  visibleTasks,
  collapsed,
  expanded,
  canDropTasks,
  groupMeta,
  groupKeyOf,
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
  onDropTaskOnLane,
  onQuickAddInLane,
  onTagClick,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
}: TaskCategoryViewProps) {
  // Flexible card layout preferences
  const [layout, setLayoutState] = useState<GridLayout>('3');
  const [cardOrder, setCardOrder] = useState<string[]>([]);
  const [pinnedCards, setPinnedCards] = useState<string[]>([]);
  const [wideCards, setWideCards] = useState<string[]>([]);
  const [scrollCards, setScrollCardsState] = useState(false);

  // Drag state (separate for moving cards vs moving tasks between cards)
  const [draggingCard, setDraggingCard] = useState<string | null>(null);
  const [cardDropTarget, setCardDropTarget] = useState<string | null>(null);
  const [draggingTask, setDraggingTask] = useState<string | null>(null);
  const [taskDropTarget, setTaskDropTarget] = useState<string | null>(null);

  // Inline task & card interactions
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [duePopoverId, setDuePopoverId] = useState<string | null>(null);
  const [addingInCard, setAddingInCard] = useState<string | null>(null);
  const [cardDraft, setCardDraft] = useState('');

  // Inline custom group creation / rename
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [renamingGroup, setRenamingGroup] = useState<{id: string; name: string} | null>(null);
  const renameCancelled = useRef(false);

  // Hydrate persisted card layout state
  useEffect(() => {
    setLayoutState(readStorage<GridLayout>(CAT_STORAGE.layout, '3'));
    setCardOrder(readStorage<string[]>(CAT_STORAGE.order, []));
    setPinnedCards(readStorage<string[]>(CAT_STORAGE.pinned, []));
    setWideCards(readStorage<string[]>(CAT_STORAGE.wide, []));
    setScrollCardsState(readStorage<boolean>(CAT_STORAGE.scrollCards, false));
  }, []);

  const setLayout = (next: GridLayout) => {
    setLayoutState(next);
    writeStorage(CAT_STORAGE.layout, next);
  };
  const toggleScrollCards = () =>
    setScrollCardsState(v => {
      writeStorage(CAT_STORAGE.scrollCards, !v);
      return !v;
    });
  const togglePin = (key: string) =>
    setPinnedCards(list => {
      const next = list.includes(key) ? list.filter(k => k !== key) : [key, ...list];
      writeStorage(CAT_STORAGE.pinned, next);
      return next;
    });
  const toggleWide = (key: string) =>
    setWideCards(list => {
      const next = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
      writeStorage(CAT_STORAGE.wide, next);
      return next;
    });

  const resetCardLayout = () => {
    setCardOrder([]);
    setPinnedCards([]);
    setWideCards([]);
    writeStorage(CAT_STORAGE.order, []);
    writeStorage(CAT_STORAGE.pinned, []);
    writeStorage(CAT_STORAGE.wide, []);
  };

  // Order cards: pinned first, then user's custom drag order, then natural order
  const orderedLanes = useMemo(() => {
    const orderIndex = new Map(cardOrder.map((k, i) => [k, i]));
    const pinIndex = new Map(pinnedCards.map((k, i) => [k, i]));
    return [...lanes].sort((a, b) => {
      const pa = pinIndex.has(a.key) ? pinIndex.get(a.key)! : Number.MAX_SAFE_INTEGER;
      const pb = pinIndex.has(b.key) ? pinIndex.get(b.key)! : Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      const oa = orderIndex.has(a.key) ? orderIndex.get(a.key)! : Number.MAX_SAFE_INTEGER;
      const ob = orderIndex.has(b.key) ? orderIndex.get(b.key)! : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return 0;
    });
  }, [lanes, cardOrder, pinnedCards]);

  const reorderCard = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const currentKeys = orderedLanes.map(l => l.key);
    const fromIdx = currentKeys.indexOf(fromKey);
    const toIdx = currentKeys.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...currentKeys];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setCardOrder(next);
    writeStorage(CAT_STORAGE.order, next);
  };

  const cardCollapseKey = (key: string) => `catcard|${groupBy}|${key}`;
  const allCollapseKeys = orderedLanes.map(l => cardCollapseKey(l.key));
  const hasCustomLayout = cardOrder.length > 0 || pinnedCards.length > 0 || wideCards.length > 0;
  const isDoneScope = scope.kind === 'smart' && (scope.key === 'done' || scope.key === 'archive');

  const commitInlineRename = (task: Task) => {
    const trimmed = editTaskTitle.trim();
    setEditingTaskId(null);
    if (trimmed && trimmed !== task.title) onRenameTask(task, trimmed);
  };

  const commitGroupRename = async () => {
    if (!renamingGroup || renameCancelled.current) return;
    const name = renamingGroup.name.trim();
    const id = renamingGroup.id;
    setRenamingGroup(null);
    if (name) await onRenameGroup(id, name);
  };

  if (!visibleTasks.length && !orderedLanes.length) {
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

  const renderTaskRow = (t: Task) => {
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
    const gKey = groupKeyOf(t);
    const linkMeta = gKey === 'none' ? null : groupMeta(gKey);
    const tint = dark ? undefined : tintStyle(t);

    return (
      <React.Fragment key={t._id}>
        <div
          className={`group/row relative cursor-pointer border-b border-slate-100/90 transition-colors last:border-b-0 dark:border-slate-800/80 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5'
          } ${
            isChecked
              ? 'bg-indigo-50/90 dark:bg-indigo-500/15'
              : isSel
                ? 'bg-indigo-50/50 dark:bg-slate-800/90'
                : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/55'
          } ${draggingTask === t._id ? 'opacity-40' : ''}`}
          draggable={canDropTasks}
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
          onDragEnd={() => {
            setDraggingTask(null);
            setTaskDropTarget(null);
          }}
          onDragStart={e => {
            e.stopPropagation();
            e.dataTransfer.setData('text/task-id', t._id);
            e.dataTransfer.effectAllowed = 'move';
            setDraggingTask(t._id);
          }}
          style={tint}>
          {(inProg || isFocusing) && (
            <span
              className={`absolute inset-y-1.5 left-0.5 w-[3px] rounded-full ${
                isFocusing ? 'animate-pulse bg-indigo-500' : 'bg-amber-400'
              }`}
            />
          )}

          <div className="flex items-start gap-1.5">
            {/* Bulk select */}
            <button
              aria-label={isChecked ? `Deselect ${t.title}` : `Select ${t.title}`}
              className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded transition ${
                selectMode || isChecked
                  ? 'opacity-100'
                  : 'w-0 overflow-hidden opacity-0 group-hover/row:w-4.5 group-hover/row:opacity-100'
              } ${isChecked ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-300 hover:text-slate-500 dark:text-slate-600'}`}
              onClick={e => {
                e.stopPropagation();
                onToggleBulkSelect(t._id);
              }}
              type="button">
              {isChecked ? <SquareCheck className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
            </button>

            {/* Checklist toggle chevron */}
            <button
              aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Hide' : 'Show'} checklist for ${t.title}`}
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition hover:bg-slate-200/70 dark:hover:bg-slate-700 ${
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

            {/* Complete checkbox */}
            <button
              aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
              className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-all ${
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
              <Check className="h-2.5 w-2.5" strokeWidth={3} />
            </button>

            {/* Priority flag */}
            <button
              aria-label={`Priority: ${t.priority}`}
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded transition hover:bg-slate-200/60 dark:hover:bg-slate-700"
              onClick={e => {
                e.stopPropagation();
                onCyclePriority(t);
              }}
              title={`Priority: ${t.priority} (click to cycle)`}
              type="button">
              {t.priority !== 'None' ? (
                <Flag className="h-3 w-3" fill={PRIORITY_COLORS[t.priority]} style={{color: PRIORITY_COLORS[t.priority]}} />
              ) : (
                <Flag className="h-3 w-3 text-slate-300 opacity-0 transition group-hover/row:opacity-100 dark:text-slate-600" />
              )}
            </button>

            {/* Title (double click to inline edit) */}
            {editingTaskId === t._id ? (
              <input
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-indigo-400 bg-white px-2 py-0.5 text-[13px] font-medium text-slate-900 outline-none ring-2 ring-indigo-500/20 dark:bg-slate-900 dark:text-white"
                onBlur={() => commitInlineRename(t)}
                onChange={e => setEditTaskTitle(e.target.value)}
                onClick={e => e.stopPropagation()}
                onKeyDown={e => {
                  if (e.key === 'Enter') commitInlineRename(t);
                  if (e.key === 'Escape') setEditingTaskId(null);
                }}
                value={editTaskTitle}
              />
            ) : (
              <span
                className={`min-w-0 flex-1 text-[13px] font-medium leading-snug ${
                  done ? 'text-slate-400 line-through decoration-slate-300 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'
                }`}
                onDoubleClick={e => {
                  e.stopPropagation();
                  setEditingTaskId(t._id);
                  setEditTaskTitle(t.title);
                }}
                title={`${t.title} (double-click to rename)`}>
                {t.title}
                {t.hasPage && <FileText aria-label="Has a private page" className="ml-1 inline-block h-3 w-3 align-[-1px] text-indigo-400" />}
                {drafts[t._id] && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" title="Unsaved edits" />}
              </span>
            )}

            {/* Right side: due date OR hover quick-actions dock */}
            <div className="relative flex shrink-0 items-center gap-0.5" onClick={e => e.stopPropagation()}>
              {/* Hover quick-actions overlay */}
              <div className="hidden items-center gap-0.5 rounded-lg bg-white/95 px-1 py-0.5 shadow-sm ring-1 ring-slate-200/90 group-hover/row:flex dark:bg-slate-900/95 dark:ring-slate-700">
                {!done && (
                  <>
                    <button
                      className={`rounded p-1 transition ${
                        isFocusing
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300'
                      }`}
                      onClick={() => onStartFocus(t)}
                      title="Start Zen Focus Timer"
                      type="button">
                      <Play className="h-3 w-3" />
                    </button>
                    <button
                      className={`rounded p-1 transition ${
                        inProg
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/20 dark:hover:text-amber-300'
                      }`}
                      onClick={() => onSetStatus(t, inProg ? 'todo' : 'in-progress')}
                      title={inProg ? 'Move to To Do' : 'Mark In Progress'}
                      type="button">
                      <Flame className="h-3 w-3" />
                    </button>
                    <button
                      className="rounded p-1 text-slate-400 transition hover:bg-violet-50 hover:text-violet-600 dark:hover:bg-violet-500/20 dark:hover:text-violet-300"
                      disabled={isPlanning}
                      onClick={() => onAiBreakdown(t)}
                      title="AI Breakdown: generate checklist steps"
                      type="button">
                      {isPlanning ? <Loader2 className="h-3 w-3 animate-spin text-violet-500" /> : <Sparkles className="h-3 w-3" />}
                    </button>
                    <div className="relative">
                      <button
                        className="rounded p-1 text-slate-400 transition hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
                        onClick={() => setDuePopoverId(id => (id === t._id ? null : t._id))}
                        title="Quick reschedule"
                        type="button">
                        <Calendar className="h-3 w-3" />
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
                <CopySubjectButton size={12} subject={t.emailSubject} />
                <ColorButton task={t} />
              </div>

              {/* Due badge (shown when not hovering) */}
              {done && t.completedAt ? (
                <span className="text-[11px] tabular-nums text-slate-400 group-hover/row:hidden">
                  {new Date(t.completedAt).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}
                </span>
              ) : t.dueDate ? (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums group-hover/row:hidden ${
                    d !== null && d < 0
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                      : d === 0
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}>
                  {formatDue(t.dueDate)}
                </span>
              ) : null}

              <button
                aria-label={`More options for ${t.title}`}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                onClick={e => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenMenu(t, r.right - 264, r.bottom + 4);
                }}
                title="More actions (or right-click)"
                type="button">
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Metadata strip */}
          {(inProg ||
            isFocusing ||
            st > 0 ||
            !!t.assignedTo?.name ||
            !!t.estimatedTime ||
            !!t.actualMinutes ||
            (t.attachments?.length ?? 0) > 0 ||
            (t.tags?.length ?? 0) > 0 ||
            (showLink && !!linkMeta) ||
            showCategory ||
            stale ||
            (!!t.recurrence?.freq && t.recurrence.freq !== 'none')) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-[46px]" onClick={e => e.stopPropagation()}>
              {inProg && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  In progress
                </span>
              )}
              {isFocusing && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">Focusing</span>
              )}
              {showCategory && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  <span className="h-2 w-2 rounded-full" style={{background: CATEGORY_COLORS[bucketOf(t)]}} />
                  {TASK_BUCKETS.find(b => b.key === bucketOf(t))?.short}
                </span>
              )}
              {showLink && linkMeta && (
                <LinkVendorButton
                  className="inline-flex max-w-[150px] items-center gap-1 truncate rounded-full border border-slate-200 bg-white/80 px-1.5 py-[1px] text-[10.5px] font-medium hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80"
                  task={t}>
                  <linkMeta.Icon className="h-2.5 w-2.5 shrink-0" style={{color: (TONES[linkMeta.kind] || TONES.none).accent}} />
                  <span className="truncate" style={{color: dark ? '#cbd5e1' : (TONES[linkMeta.kind] || TONES.none).ink}}>
                    {linkMeta.label}
                  </span>
                </LinkVendorButton>
              )}
              {!showLink && !vendorIdOf(t) && (
                <span className="hidden group-hover/row:inline-flex">
                  <LinkVendorButton task={t} />
                </span>
              )}
              {groupBy !== 'person' && t.assignedTo?.name && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300" title={`Assigned to ${t.assignedTo.name}`}>
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[8px] font-bold text-white">
                    {initialsOf(t.assignedTo.name)}
                  </span>
                  <span className="truncate">{t.assignedTo.name.split(' ')[0]}</span>
                </span>
              )}
              {st > 0 && (
                <button
                  className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums transition hover:bg-slate-200/70 dark:hover:bg-slate-700 ${
                    sd === st
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-100/90 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                  onClick={() => onToggleExpanded(t._id)}
                  title={isOpen ? 'Hide checklist' : 'Show checklist'}
                  type="button">
                  <ListChecks className="h-3 w-3" />
                  {sd}/{st}
                </button>
              )}
              {(t.estimatedTime || t.actualMinutes) && (
                <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                  <Clock className="h-2.5 w-2.5" />
                  {t.estimatedTime ? formatMinutes(t.estimatedTime) : ''}
                  {t.actualMinutes ? ` (${formatMinutes(t.actualMinutes)})` : ''}
                </span>
              )}
              <AttachmentChip className="text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200" size={11} task={t} />
              {t.recurrence?.freq && t.recurrence.freq !== 'none' && <Repeat className="h-3 w-3 text-violet-500" />}
              {(t.tags || []).slice(0, 3).map(tag => (
                <button
                  className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                  key={tag}
                  onClick={() => onTagClick(tag)}
                  type="button">
                  <Hash className="h-2.5 w-2.5 opacity-60" />
                  {tag}
                </button>
              ))}
              {stale && <span className="text-[10px] font-medium text-amber-600/80 dark:text-amber-400/80">· {staleDays(t)}d quiet</span>}
            </div>
          )}
        </div>
        {isOpen && <TaskChecklist task={t} />}
      </React.Fragment>
    );
  };

  const containerClass =
    layout === 'masonry'
      ? 'columns-1 gap-4 space-y-4 md:columns-2 xl:columns-3'
      : layout === '2'
        ? 'grid grid-cols-1 items-start gap-4 md:grid-cols-2'
        : layout === '4'
          ? 'grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
          : 'grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="space-y-4">
      {/* Flexible Card Layout Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Layout</span>
          <div className="flex items-center rounded-xl border border-slate-200/90 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950/60">
            {(
              [
                {key: '2', label: '2 cols', Icon: Columns2},
                {key: '3', label: '3 cols', Icon: Columns3},
                {key: '4', label: '4 cols', Icon: Columns4},
                {key: 'masonry', label: 'Masonry', Icon: LayoutGrid},
              ] as const
            ).map(opt => {
              const active = layout === opt.key;
              return (
                <button
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition ${
                    active
                      ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-800 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                  key={opt.key}
                  onClick={() => setLayout(opt.key)}
                  title={`${opt.label} card layout`}
                  type="button">
                  <opt.Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            aria-pressed={scrollCards}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11.5px] font-semibold transition ${
              scrollCards
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
            }`}
            onClick={toggleScrollCards}
            title={scrollCards ? 'Cards have fixed max height with inner scroll' : 'Click to cap card height with inner scroll'}
            type="button">
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{scrollCards ? 'Scrollable cards' : 'Auto height'}</span>
          </button>

          {hasCustomLayout && (
            <button
              className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11.5px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              onClick={resetCardLayout}
              title="Reset custom card order, pins, and widths"
              type="button">
              <RotateCcw className="h-3 w-3" /> Reset layout
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="hidden text-[11px] font-normal text-slate-400 xl:inline">
            Drag cards by header to rearrange · Drag tasks between cards to move
          </span>
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyCollapsed(allCollapseKeys, true)} type="button">
            Collapse all
          </button>
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyCollapsed(allCollapseKeys, false)} type="button">
            Expand all
          </button>
          <span className="h-3 w-px bg-slate-200 dark:bg-slate-700" />
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyExpanded(visibleTasks.map(t => t._id), true)} type="button">
            Open checklists
          </button>
          <button className="hover:text-slate-800 dark:hover:text-slate-200" onClick={() => onSetManyExpanded(visibleTasks.map(t => t._id), false)} type="button">
            Close checklists
          </button>
        </div>
      </div>

      {/* Category Group Cards Grid / Masonry */}
      <div className={containerClass}>
        {orderedLanes.map(lane => {
          const cKey = cardCollapseKey(lane.key);
          const isCollapsed = collapsed.includes(cKey);
          const isPinned = pinnedCards.includes(lane.key);
          const isWide = layout !== 'masonry' && wideCards.includes(lane.key);
          const isCustomGroup = groupBy === 'project' && lane.key.startsWith('g:');
          const customId = isCustomGroup ? lane.key.slice(2) : '';
          const isRenaming = isCustomGroup && renamingGroup?.id === customId;
          const isAdding = addingInCard === lane.key;

          const overdueCount = lane.tasks.filter(t => statusOf(t) !== 'done' && (daysUntil(t.dueDate) ?? 1) < 0).length;
          const estMins = lane.tasks.filter(t => statusOf(t) !== 'done').reduce((s, t) => s + (t.estimatedTime || 0), 0);
          const isCardDrop = cardDropTarget === lane.key && draggingCard && draggingCard !== lane.key;
          const isTaskDrop = taskDropTarget === lane.key && !!draggingTask;

          return (
            <article
              className={`group/card flex flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] transition-all duration-150 dark:bg-slate-900/95 ${
                layout === 'masonry' ? 'mb-4 break-inside-avoid' : ''
              } ${isWide ? 'md:col-span-2' : ''} ${
                draggingCard === lane.key ? 'scale-[0.98] opacity-50' : ''
              } ${
                isCardDrop
                  ? 'border-indigo-500 ring-4 ring-indigo-500/20'
                  : isTaskDrop
                    ? 'border-emerald-500 ring-4 ring-emerald-500/20'
                    : 'border-slate-200/90 hover:border-slate-300/90 hover:shadow-[0_8px_24px_-10px_rgba(15,23,42,0.12)] dark:border-slate-800 dark:hover:border-slate-700'
              }`}
              key={lane.key}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setCardDropTarget(cur => (cur === lane.key ? null : cur));
                  setTaskDropTarget(cur => (cur === lane.key ? null : cur));
                }
              }}
              onDragOver={e => {
                if (e.dataTransfer.types.includes('text/card-key')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setCardDropTarget(lane.key);
                } else if (canDropTasks && e.dataTransfer.types.includes('text/task-id')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setTaskDropTarget(lane.key);
                }
              }}
              onDrop={e => {
                e.preventDefault();
                const movedCard = e.dataTransfer.getData('text/card-key');
                const movedTask = e.dataTransfer.getData('text/task-id');
                setCardDropTarget(null);
                setTaskDropTarget(null);
                setDraggingCard(null);
                setDraggingTask(null);
                if (movedCard) {
                  reorderCard(movedCard, lane.key);
                } else if (movedTask && canDropTasks) {
                  onDropTaskOnLane(lane, movedTask);
                }
              }}>
              {/* Colored top accent bar */}
              <div className="h-1 w-full" style={{background: lane.tone.accent}} />

              {/* Draggable Card Header */}
              <div
                className="flex cursor-grab items-center gap-2 border-b px-3.5 py-2.5 active:cursor-grabbing"
                draggable={!isRenaming}
                onDragEnd={() => {
                  setDraggingCard(null);
                  setCardDropTarget(null);
                }}
                onDragStart={e => {
                  e.dataTransfer.setData('text/card-key', lane.key);
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggingCard(lane.key);
                }}
                style={{
                  background: dark ? lane.tone.darkBg : lane.tone.bg,
                  borderColor: dark ? 'rgba(255,255,255,0.06)' : lane.tone.line,
                }}>
                <span className="-ml-1 shrink-0 text-slate-400/80 transition group-hover/card:text-slate-600 dark:group-hover/card:text-slate-200" title="Drag to move card">
                  <GripVertical className="h-4 w-4" />
                </span>

                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                  style={{background: lane.tone.accent}}>
                  {lane.kind === 'person' && lane.key !== '~' ? (
                    <span className="text-[10px] font-bold">{initialsOf(lane.label)}</span>
                  ) : (
                    <lane.Icon className="h-3.5 w-3.5" />
                  )}
                </span>

                {isRenaming && renamingGroup ? (
                  <form
                    className="min-w-0 flex-1"
                    onSubmit={e => {
                      e.preventDefault();
                      void commitGroupRename();
                    }}>
                    <input
                      autoFocus
                      className="w-full rounded-lg border border-indigo-400 bg-white px-2 py-0.5 text-[13.5px] font-bold text-slate-900 outline-none dark:bg-slate-900 dark:text-white"
                      onBlur={() => void commitGroupRename()}
                      onChange={e => setRenamingGroup({...renamingGroup, name: e.target.value})}
                      onKeyDown={e => {
                        if (e.key === 'Escape') {
                          renameCancelled.current = true;
                          setRenamingGroup(null);
                        }
                      }}
                      value={renamingGroup.name}
                    />
                  </form>
                ) : (
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => onToggleCollapse(cKey)}
                    type="button">
                    <div className="flex items-center gap-1.5">
                      <h3
                        className="truncate text-[14px] font-extrabold tracking-tight"
                        style={{color: dark ? '#f8fafc' : lane.tone.ink}}
                        title={lane.label}>
                        {lane.label || 'Tasks'}
                      </h3>
                      {isPinned && <Pin className="h-3 w-3 shrink-0 fill-current text-indigo-500" />}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span>
                        {lane.tasks.length} {lane.tasks.length === 1 ? 'task' : 'tasks'}
                      </span>
                      {estMins > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          · <Clock className="h-2.5 w-2.5" /> {formatMinutes(estMins)}
                        </span>
                      )}
                      {overdueCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-rose-600 dark:text-rose-400">
                          · <AlertCircle className="h-2.5 w-2.5" /> {overdueCount} late
                        </span>
                      )}
                    </div>
                  </button>
                )}

                {/* Card Controls */}
                <div className="flex shrink-0 items-center gap-0.5" onClick={e => e.stopPropagation()}>
                  <button
                    aria-label={isPinned ? `Unpin ${lane.label}` : `Pin ${lane.label} to top`}
                    className={`rounded-lg p-1 transition ${
                      isPinned
                        ? 'bg-white/90 text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                        : 'text-slate-400 opacity-0 hover:bg-white/80 hover:text-slate-700 group-hover/card:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                    }`}
                    onClick={() => togglePin(lane.key)}
                    title={isPinned ? 'Unpin card' : 'Pin card to top'}
                    type="button">
                    <Pin className="h-3.5 w-3.5" />
                  </button>

                  {layout !== 'masonry' && (
                    <button
                      aria-label={isWide ? 'Standard card width' : 'Expand card width (2 columns)'}
                      className={`hidden rounded-lg p-1 transition md:inline-flex ${
                        isWide
                          ? 'bg-white/90 text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-400'
                          : 'text-slate-400 opacity-0 hover:bg-white/80 hover:text-slate-700 group-hover/card:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                      }`}
                      onClick={() => toggleWide(lane.key)}
                      title={isWide ? 'Standard width (1 col)' : 'Wide card (2 cols)'}
                      type="button">
                      {isWide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    </button>
                  )}

                  {isCustomGroup && !isRenaming && (
                    <>
                      <button
                        aria-label={`Rename ${lane.label}`}
                        className="rounded-lg p-1 text-slate-400 opacity-0 transition hover:bg-white/80 hover:text-slate-700 group-hover/card:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        onClick={() => {
                          renameCancelled.current = false;
                          setRenamingGroup({id: customId, name: lane.label});
                        }}
                        title="Rename group"
                        type="button">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        aria-label={`Delete ${lane.label}`}
                        className="rounded-lg p-1 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover/card:opacity-100 dark:hover:bg-rose-500/20"
                        onClick={() => onDeleteGroup(customId, lane.label)}
                        title="Delete group (tasks are kept)"
                        type="button">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    aria-label={isCollapsed ? `Expand ${lane.label}` : `Collapse ${lane.label}`}
                    className="rounded-lg p-1 text-slate-500 transition hover:bg-white/80 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                    onClick={() => onToggleCollapse(cKey)}
                    title={isCollapsed ? 'Expand card' : 'Minimize card'}
                    type="button">
                    <ChevronDown className={`h-4 w-4 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Tasks list inside the card */}
              {!isCollapsed && (
                <>
                  <div className={`flex-1 ${scrollCards ? 'max-h-[420px] overflow-y-auto' : ''}`}>
                    {lane.tasks.length === 0 ? (
                      <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                        {isTaskDrop ? 'Drop task here to move it' : 'No tasks in this group yet'}
                      </div>
                    ) : (
                      lane.tasks.map(renderTaskRow)
                    )}
                  </div>

                  {/* Inline Quick Add Footer inside each Group Card */}
                  {!isDoneScope && (
                    <div className="border-t border-slate-100 bg-slate-50/60 px-2.5 py-2 dark:border-slate-800/80 dark:bg-slate-950/40">
                      {isAdding ? (
                        <form
                          className="flex items-center gap-1.5 rounded-xl border border-indigo-400 bg-white px-2.5 py-1.5 shadow-sm dark:border-indigo-500/70 dark:bg-slate-900"
                          onSubmit={async e => {
                            e.preventDefault();
                            const val = cardDraft.trim();
                            if (!val) return;
                            setCardDraft('');
                            await onQuickAddInLane(lane, val);
                          }}>
                          <Plus className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                          <input
                            autoFocus
                            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
                            onBlur={() => {
                              if (!cardDraft.trim()) setAddingInCard(null);
                            }}
                            onChange={e => setCardDraft(e.target.value)}
                            onKeyDown={e => e.key === 'Escape' && setAddingInCard(null)}
                            placeholder={`Add to ${lane.label}… (!high, tomorrow, #tag)`}
                            value={cardDraft}
                          />
                          <button
                            className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                            type="submit">
                            Add
                          </button>
                        </form>
                      ) : (
                        <button
                          className="flex w-full items-center gap-1.5 rounded-xl px-2 py-1 text-[12px] font-semibold text-slate-400 transition hover:bg-white hover:text-indigo-600 hover:shadow-sm dark:hover:bg-slate-800 dark:hover:text-indigo-300"
                          onClick={() => {
                            setAddingInCard(lane.key);
                            setCardDraft('');
                          }}
                          type="button">
                          <Plus className="h-3.5 w-3.5" /> Add task to {lane.label}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}

        {/* "+ New Group" Ghost Card when grouping by Project / Group */}
        {groupBy === 'project' && !isDoneScope && scope.kind !== 'group' && (
          <div
            className={`flex min-h-[140px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200/90 bg-slate-50/50 p-5 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30 dark:border-slate-800 dark:bg-slate-900/30 dark:hover:border-indigo-500/40 ${
              layout === 'masonry' ? 'mb-4 break-inside-avoid' : ''
            }`}>
            {newGroupOpen ? (
              <form
                className="w-full max-w-[240px] space-y-2.5"
                onSubmit={async e => {
                  e.preventDefault();
                  const name = newGroupName.trim();
                  if (!name) return;
                  setNewGroupName('');
                  setNewGroupOpen(false);
                  await onCreateGroup(name);
                }}>
                <div className="flex items-center gap-2 rounded-xl border border-indigo-400 bg-white px-3 py-2 shadow-sm dark:bg-slate-900">
                  <Tag className="h-4 w-4 text-indigo-500" />
                  <input
                    autoFocus
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
                    maxLength={80}
                    onChange={e => setNewGroupName(e.target.value)}
                    onKeyDown={e => e.key === 'Escape' && setNewGroupOpen(false)}
                    placeholder="New group name…"
                    value={newGroupName}
                  />
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    className="rounded-lg px-3 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    onClick={() => setNewGroupOpen(false)}
                    type="button">
                    Cancel
                  </button>
                  <button className="rounded-lg bg-indigo-600 px-3.5 py-1 text-[12px] font-bold text-white shadow-sm hover:bg-indigo-700" type="submit">
                    Create group
                  </button>
                </div>
              </form>
            ) : (
              <button
                className="flex flex-col items-center gap-2 text-slate-400 transition hover:text-indigo-600 dark:hover:text-indigo-300"
                onClick={() => setNewGroupOpen(true)}
                type="button">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:ring-slate-700">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="text-[13px] font-bold">New group card</span>
                <span className="text-[11.5px] opacity-75">Create a custom group &amp; organize tasks</span>
              </button>
            )}
          </div>
        )}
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
