/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {
  BarChart3,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Columns3,
  Download,
  FileText,
  Flame,
  Grid2x2,
  Inbox,
  LayoutGrid,
  LayoutList,
  Moon,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Sun,
  UserRound,
  Wand2,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {formatDue, PRIORITY_META, statusOf, Task} from '../types';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  group: 'Actions' | 'Views' | 'Tasks';
  icon: React.ReactNode;
  run: () => void;
}

interface QuickCommandPaletteProps {
  tasks: Task[];
  dark: boolean;
  overdueCount: number;
  onClose: () => void;
  onOpenTask: (task: Task) => void;
  onFocusTask: (task: Task) => void;
  onCreateQuick: (title: string) => void;
  onNewTaskWindow: () => void;
  onOpenAiCapture: () => void;
  onOpenAssign: () => void;
  onOpenTemplates: () => void;
  onToggleTheme: () => void;
  onExportCsv: () => void;
  onRescheduleOverdue: () => void;
  onSetViewMode: (mode: 'category' | 'list' | 'board' | 'calendar' | 'matrix' | 'insights') => void;
  onSetScope: (scope: 'myday' | 'open' | 'upcoming' | 'in-progress' | 'waiting' | 'done' | 'archive') => void;
}

export default function QuickCommandPalette({
  tasks,
  dark,
  overdueCount,
  onClose,
  onOpenTask,
  onFocusTask,
  onCreateQuick,
  onNewTaskWindow,
  onOpenAiCapture,
  onOpenAssign,
  onOpenTemplates,
  onToggleTheme,
  onExportCsv,
  onRescheduleOverdue,
  onSetViewMode,
  onSetScope,
}: QuickCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<PaletteCommand[]>(() => {
    const q = query.trim().toLowerCase();

    const baseActions: PaletteCommand[] = [
      {
        id: 'act:new',
        label: 'Create new task with full page',
        hint: 'Editor',
        group: 'Actions',
        icon: <Plus className="h-4 w-4 text-indigo-500" />,
        run: () => {
          onClose();
          onNewTaskWindow();
        },
      },
      {
        id: 'act:ai',
        label: 'AI Capture from email, notes, or screenshot',
        hint: 'Gemini',
        group: 'Actions',
        icon: <Sparkles className="h-4 w-4 text-violet-500" />,
        run: () => {
          onClose();
          onOpenAiCapture();
        },
      },
      {
        id: 'act:assign',
        label: 'Assign work & draft follow-up email',
        hint: 'Delegate',
        group: 'Actions',
        icon: <Send className="h-4 w-4 text-teal-500" />,
        run: () => {
          onClose();
          onOpenAssign();
        },
      },
      ...(overdueCount > 0
        ? [
            {
              id: 'act:reschedule',
              label: `Reschedule ${overdueCount} overdue task${overdueCount === 1 ? '' : 's'} to Today`,
              hint: 'Triage',
              group: 'Actions' as const,
              icon: <CalendarClock className="h-4 w-4 text-rose-500" />,
              run: () => {
                onClose();
                onRescheduleOverdue();
              },
            },
          ]
        : []),
      {
        id: 'act:templates',
        label: 'Browse task templates',
        hint: 'Reuse',
        group: 'Actions',
        icon: <Wand2 className="h-4 w-4 text-amber-500" />,
        run: () => {
          onClose();
          onOpenTemplates();
        },
      },
      {
        id: 'act:theme',
        label: dark ? 'Switch to Light theme' : 'Switch to Dark theme',
        hint: 'Appearance',
        group: 'Actions',
        icon: dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-500" />,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'act:csv',
        label: 'Export tasks to CSV',
        hint: 'Backup',
        group: 'Actions',
        icon: <Download className="h-4 w-4 text-emerald-500" />,
        run: () => {
          onExportCsv();
          onClose();
        },
      },
      {
        id: 'act:notes',
        label: 'Open Notes workspace',
        hint: '/notes',
        group: 'Actions',
        icon: <FileText className="h-4 w-4 text-slate-500" />,
        run: () => {
          window.location.assign('/notes');
        },
      },
    ];

    const views: PaletteCommand[] = [
      {
        id: 'view:category',
        label: 'Category cards view',
        hint: '1',
        group: 'Views',
        icon: <LayoutGrid className="h-4 w-4 text-indigo-500" />,
        run: () => {
          onSetViewMode('category');
          onClose();
        },
      },
      {
        id: 'view:list',
        label: 'List view',
        hint: '2',
        group: 'Views',
        icon: <LayoutList className="h-4 w-4 text-slate-500" />,
        run: () => {
          onSetViewMode('list');
          onClose();
        },
      },
      {
        id: 'view:board',
        label: 'Kanban Board view',
        hint: '3',
        group: 'Views',
        icon: <Columns3 className="h-4 w-4 text-slate-500" />,
        run: () => {
          onSetViewMode('board');
          onClose();
        },
      },
      {
        id: 'view:calendar',
        label: 'Calendar Planner view',
        hint: '4',
        group: 'Views',
        icon: <Calendar className="h-4 w-4 text-slate-500" />,
        run: () => {
          onSetViewMode('calendar');
          onClose();
        },
      },
      {
        id: 'view:matrix',
        label: 'Eisenhower Priority Matrix',
        hint: '5',
        group: 'Views',
        icon: <Grid2x2 className="h-4 w-4 text-slate-500" />,
        run: () => {
          onSetViewMode('matrix');
          onClose();
        },
      },
      {
        id: 'view:insights',
        label: 'Insights & Analytics dashboard',
        hint: '6',
        group: 'Views',
        icon: <BarChart3 className="h-4 w-4 text-slate-500" />,
        run: () => {
          onSetViewMode('insights');
          onClose();
        },
      },
      {
        id: 'scope:myday',
        label: 'Go to My Day',
        hint: 'Today & overdue',
        group: 'Views',
        icon: <Sun className="h-4 w-4 text-amber-500" />,
        run: () => {
          onSetScope('myday');
          onClose();
        },
      },
      {
        id: 'scope:open',
        label: 'Go to All Open tasks',
        hint: 'Inbox',
        group: 'Views',
        icon: <Inbox className="h-4 w-4 text-indigo-500" />,
        run: () => {
          onSetScope('open');
          onClose();
        },
      },
      {
        id: 'scope:in-progress',
        label: 'Go to In Progress',
        hint: 'Active',
        group: 'Views',
        icon: <Flame className="h-4 w-4 text-orange-500" />,
        run: () => {
          onSetScope('in-progress');
          onClose();
        },
      },
      {
        id: 'scope:waiting',
        label: 'Go to Waiting On Others',
        hint: 'Delegated',
        group: 'Views',
        icon: <UserRound className="h-4 w-4 text-teal-500" />,
        run: () => {
          onSetScope('waiting');
          onClose();
        },
      },
      {
        id: 'scope:done',
        label: 'Go to Completed',
        hint: 'Done',
        group: 'Views',
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-500" />,
        run: () => {
          onSetScope('done');
          onClose();
        },
      },
    ];

    const matchingTasks: PaletteCommand[] = tasks
      .filter(t => !t.isTemplate && !t.isArchived)
      .filter(t => {
        if (!q) return statusOf(t) !== 'done';
        return `${t.title} ${t.notes || ''} ${(t.tags || []).join(' ')} ${t.assignedTo?.name || ''}`.toLowerCase().includes(q);
      })
      .slice(0, q ? 12 : 6)
      .map(t => ({
        id: `task:${t._id}`,
        label: t.title,
        hint: t.dueDate ? formatDue(t.dueDate) : t.priority !== 'None' ? t.priority : undefined,
        group: 'Tasks' as const,
        icon: <span className={`h-2.5 w-2.5 rounded-full ${PRIORITY_META[t.priority].dot}`} />,
        run: () => {
          onClose();
          onOpenTask(t);
        },
      }));

    const filteredActions = q ? baseActions.filter(a => `${a.label} ${a.hint || ''}`.toLowerCase().includes(q)) : baseActions;
    const filteredViews = q ? views.filter(v => `${v.label} ${v.hint || ''}`.toLowerCase().includes(q)) : views.slice(0, 5);

    const quickCreate: PaletteCommand[] =
      query.trim().length > 1
        ? [
            {
              id: 'quick-create',
              label: `Create task “${query.trim()}”`,
              hint: 'Supports !high, tomorrow, #tag, ~30m',
              group: 'Actions',
              icon: <Plus className="h-4 w-4 text-indigo-500" />,
              run: () => {
                onClose();
                onCreateQuick(query.trim());
              },
            },
          ]
        : [];

    return [...quickCreate, ...matchingTasks, ...filteredActions, ...filteredViews];
  }, [
    query,
    tasks,
    dark,
    overdueCount,
    onClose,
    onOpenTask,
    onCreateQuick,
    onNewTaskWindow,
    onOpenAiCapture,
    onOpenAssign,
    onOpenTemplates,
    onToggleTheme,
    onExportCsv,
    onRescheduleOverdue,
    onSetViewMode,
    onSetScope,
  ]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor(c => (items.length ? (c + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor(c => (items.length ? (c - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[cursor]) {
        e.preventDefault();
        items[cursor].run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, cursor, onClose]);

  const groups: ('Tasks' | 'Actions' | 'Views')[] = ['Actions', 'Tasks', 'Views'];
  let runningIndex = -1;

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-start justify-center bg-slate-950/50 px-4 pt-[11vh] backdrop-blur-sm"
      onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div
        className={`w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl ${
          dark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'
        }`}>
        <div className={`flex items-center gap-3 border-b px-4 py-3.5 ${dark ? 'border-slate-800' : 'border-slate-100'}`}>
          <Search className="h-4.5 w-4.5 text-indigo-500" />
          <input
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14.5px] font-medium outline-none placeholder:text-slate-400 focus:ring-0"
            onChange={e => setQuery(e.target.value)}
            placeholder="Search tasks, jump to a view, or type a new task…"
            ref={inputRef}
            value={query}
          />
          <kbd className={`rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold ${dark ? 'border-slate-700 bg-slate-800 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-slate-400">No matches found.</p>
          ) : (
            groups.map(group => {
              const groupItems = items.filter(i => i.group === group);
              if (!groupItems.length) return null;
              return (
                <div className="mb-2 last:mb-0" key={group}>
                  <p className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{group}</p>
                  <div className="space-y-0.5">
                    {groupItems.map(item => {
                      runningIndex += 1;
                      const idx = runningIndex;
                      const active = idx === cursor;
                      const taskObj = item.id.startsWith('task:') ? tasks.find(t => `task:${t._id}` === item.id) : undefined;
                      return (
                        <div
                          className={`group flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition ${
                            active
                              ? dark
                                ? 'bg-indigo-500/20 text-indigo-200'
                                : 'bg-indigo-50 text-indigo-900'
                              : dark
                                ? 'text-slate-300 hover:bg-slate-800'
                                : 'text-slate-700 hover:bg-slate-50'
                          }`}
                          key={item.id}
                          onClick={item.run}
                          onMouseEnter={() => setCursor(idx)}>
                          <span className="flex w-5 shrink-0 items-center justify-center">{item.icon}</span>
                          <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                          {taskObj && statusOf(taskObj) !== 'done' && (
                            <button
                              className={`hidden items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold group-hover:inline-flex ${
                                dark ? 'bg-indigo-500/30 text-indigo-200 hover:bg-indigo-500' : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-600 hover:text-white'
                              }`}
                              onClick={e => {
                                e.stopPropagation();
                                onClose();
                                onFocusTask(taskObj);
                              }}
                              title="Start Zen Focus Timer on this task"
                              type="button">
                              <Play className="h-2.5 w-2.5" /> Focus
                            </button>
                          )}
                          {item.hint && <span className="shrink-0 text-[11px] text-slate-400">{item.hint}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={`flex items-center justify-between border-t px-4 py-2 text-[11px] text-slate-400 ${dark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-100 bg-slate-50/70'}`}>
          <span>↑↓ navigate · ↵ run</span>
          <span>⌘K anytime</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
