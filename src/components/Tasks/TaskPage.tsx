/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {ArrowLeft, CalendarClock, Check, Flag, Layers, ListChecks, Loader2, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Tag, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import RichTextEditor from '../Notes/RichTextEditor';
import {api} from './api';
import {saveTaskChanges} from './taskActions';
import {clearPendingFiles, pendingFiles} from './TaskAttachments';
import {AssigneePill, linkIcon, useTaskCategories, useTaskGroups, useVendorOptions} from './TaskExtras';
import {useTaskCollection} from './TaskProvider';
import {NoteContext, TaskEditor} from './TaskWorkspace';
import styles from './TaskWorkspace.module.css';
import {bucketOf, categoryOf, daysUntil, formatDue, statusOf, subtaskProgress, Task, vendorIdOf, vendorOf} from './types';

type SaveState = 'loading' | 'saved' | 'saving' | 'unsaved' | 'error';

/** Something worth keeping: text, or a picture/table/divider/drawing. */
const hasContent = (html: string) => !!html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || /<(img|table|hr)\b|data-lexical-drawing/i.test(html);

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

const isPhone = () => typeof window !== 'undefined' && window.innerWidth < 640;
// The details panel beside a task's page: drag its left edge to resize (remembered)
const PANEL_W_KEY = 'TASK_PAGE_DETAILS_W';
const PANEL_W = 460;
const panelMax = () => Math.max(380, Math.min(820, Math.round(window.innerWidth * 0.7)));
const clampPanel = (w: number) => Math.min(panelMax(), Math.max(360, Math.round(w)));

/**
 * The private page behind a task. Header with the task's key facts, the Word-style editor (autosaves),
 * and the full task details in a side panel.
 */
export function TaskPageView({taskId, note, onClose, backLabel, actions}: {taskId: string; note?: NoteContext; onClose: () => void; backLabel?: string; actions?: React.ReactNode}) {
  const {tasks, busy, run} = useTaskCollection();
  const task = tasks.find(t => t._id === taskId);
  const vendors = useVendorOptions();
  const groups = useTaskGroups();
  useTaskCategories();
  const [content, setContent] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(true);
  const [title, setTitle] = useState(task?.title || '');
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPageRef = useRef(!!task?.hasPage);
  const [panelW, setPanelW] = useState(PANEL_W);
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => setPanelW(clampPanel(read(PANEL_W_KEY, PANEL_W))), []);
  const resizePanel = (w: number) => {
    const next = clampPanel(w);
    setPanelW(next);
    write(PANEL_W_KEY, next);
  };
  const startResize = (e: React.PointerEvent) => {
    if (!asideRef.current) return;
    e.preventDefault();
    const right = asideRef.current.getBoundingClientRect().right;
    let w = panelW;
    const move = (ev: PointerEvent) => {
      w = clampPanel(right - ev.clientX);
      setPanelW(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      write(PANEL_W_KEY, w);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Phones open straight onto the page; the details slide over it on demand (and don't change the desktop preference)
  useEffect(() => setShowDetails(!isPhone() && read('TASK_PAGE_DETAILS', true)), []);
  useEffect(() => setTitle(task?.title || ''), [task?.title]);
  useEffect(() => {
    hasPageRef.current = !!task?.hasPage;
  }, [task?.hasPage]);

  // Load the page
  useEffect(() => {
    let alive = true;
    setContent(null);
    setSave('loading');
    setError(null);
    fetch(`/api/todos/${taskId}/page`)
      .then(async res => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) throw new Error(json?.error || 'Could not open this page');
        if (alive) {
          setContent(json.data.content || '');
          setSave('saved');
        }
      })
      .catch(e => alive && (setError(e instanceof Error ? e.message : 'Could not open this page'), setSave('error')));
    return () => {
      alive = false;
    };
  }, [taskId]);

  /** Save whatever is pending (also used on close, with keepalive so it survives unmount). */
  const flush = useCallback(
    async (keepalive = false) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const html = pending.current;
      if (html === null) return;
      pending.current = null;
      setSave('saving');
      try {
        const res = await fetch(`/api/todos/${taskId}/page`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({content: html}), keepalive: keepalive && html.length < 60000});
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) throw new Error(json?.error || 'Not saved');
        setSave(pending.current === null ? 'saved' : 'unsaved');
        // Show the page icon on the task card when there's something on the page
        const has = hasContent(html);
        if (has !== hasPageRef.current) {
          hasPageRef.current = has;
          void api.update(taskId, {hasPage: has}).catch(() => undefined);
        }
      } catch (e) {
        pending.current = pending.current ?? html;
        setSave('error');
        setError(e instanceof Error ? e.message : 'Not saved');
      }
    },
    [taskId],
  );

  useEffect(
    () => () => {
      void flush(true);
    },
    [flush],
  );
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current !== null) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const onChange = (html: string) => {
    pending.current = html;
    setSave('unsaved');
    setError(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  };

  const close = () => {
    void flush(true);
    onClose();
  };

  // A deleted task closes its page
  useEffect(() => {
    if (!task && save !== 'loading' && tasks.length) onClose();
  }, [task, tasks.length, save, onClose]);

  if (!task) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Opening…
      </div>
    );
  }

  const done = statusOf(task) === 'done';
  const d = daysUntil(task.dueDate);
  const {done: sd, total: st} = subtaskProgress(task);
  const vId = vendorIdOf(task);
  const vendor = vId ? vendors?.find(v => v._id === vId) : undefined;
  const linkName = vId ? vendor?.name || vendorOf(task)?.name : task.taskGroupId ? groups?.find(g => g._id === task.taskGroupId)?.name : undefined;
  const LinkIcon = vId ? linkIcon(vendor?.kind) : Tag;
  const chip = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-[3px] text-[12px] font-medium transition hover:border-slate-300';
  const openDetails = () => {
    setShowDetails(true);
    if (!isPhone()) write('TASK_PAGE_DETAILS', true);
  };
  const saveLabel = {loading: 'Opening…', saved: 'Saved', saving: 'Saving…', unsaved: 'Editing…', error: 'Not saved'}[save];

  const commitTitle = () => {
    const next = title.trim();
    if (!next || next === task.title) return setTitle(task.title);
    void run(task._id, () => api.update(task._id, {title: next}));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <header className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-slate-100 px-3 py-2.5 sm:flex-nowrap sm:px-5 sm:py-3.5">
        <button className="mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={close} title={backLabel ? `Back to ${backLabel}` : 'Close'} type="button">
          <ArrowLeft className="h-4 w-4" />
          {backLabel && <span className="hidden sm:inline">{backLabel}</span>}
        </button>
        <div className="order-last flex min-w-0 basis-full items-start gap-3 sm:order-none sm:flex-1 sm:basis-auto">
        <button
          aria-label={done ? 'Reopen task' : 'Complete task'}
          className={`mt-2 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 transition ${done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 text-transparent hover:border-emerald-500 hover:text-emerald-500'}`}
          disabled={busy.includes(task._id)}
          onClick={() => void run(task._id, () => saveTaskChanges(task, {isCompleted: !done, status: done ? 'todo' : 'done'}))}
          type="button">
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
        <div className="min-w-0 flex-1">
          <input
            aria-label="Task title"
            className={`w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[18px] font-semibold sm:text-[21px] tracking-tight outline-none hover:border-slate-200 focus:border-indigo-300 ${done ? 'text-slate-400 line-through' : 'text-slate-900'}`}
            onBlur={commitTitle}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') {
                setTitle(task.title);
                (e.target as HTMLInputElement).blur();
              }
            }}
            value={title}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1">
            <button className={`${chip} ${d !== null && d < 0 && !done ? 'border-rose-200 bg-rose-50 text-rose-700' : d === 0 && !done ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600'}`} onClick={openDetails} type="button">
              <CalendarClock className="h-3.5 w-3.5" />
              {task.dueDate ? formatDue(task.dueDate) : 'No due date'}
            </button>
            {task.priority !== 'None' && (
              <button className={`${chip} border-slate-200 bg-white text-slate-600`} onClick={openDetails} type="button">
                <Flag className="h-3.5 w-3.5" style={{color: {High: '#e11d48', Medium: '#f59e0b', Low: '#0ea5e9'}[task.priority]}} />
                {task.priority}
              </button>
            )}
            <button className={`${chip} border-slate-200 bg-white text-slate-600`} onClick={openDetails} type="button">
              <Layers className="h-3.5 w-3.5 text-[#6b885c]" />
              {categoryOf(bucketOf(task))?.label}
            </button>
            {linkName && (
              <button className={`${chip} border-slate-200 bg-white text-slate-600`} onClick={openDetails} type="button">
                <LinkIcon className="h-3.5 w-3.5" />
                {linkName}
              </button>
            )}
            {st > 0 && (
              <button className={`${chip} border-slate-200 bg-white ${sd === st ? 'text-emerald-600' : 'text-slate-600'}`} onClick={openDetails} type="button">
                <ListChecks className="h-3.5 w-3.5" />
                {sd}/{st}
              </button>
            )}
            {statusOf(task) === 'in-progress' && <span className={`${chip} border-amber-200 bg-amber-50 text-amber-700`}>In progress</span>}
            <AssigneePill assignee={task.assignedTo} />
          </div>
        </div>
        </div>
        <span className={`ml-auto mt-2.5 flex shrink-0 items-center gap-1 sm:ml-0 text-[11.5px] ${save === 'error' ? 'text-rose-600' : 'text-slate-400'}`} title={error || undefined}>
          {save === 'saving' || save === 'loading' ? <Loader2 className="h-3 w-3 animate-spin" /> : save === 'saved' ? <Check className="h-3 w-3 text-emerald-500" /> : null}
          {saveLabel}
        </span>
        <button
          className={`mt-1 rounded-lg p-2 ${showDetails ? 'bg-slate-100 text-slate-800' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`}
          onClick={() => {
            setShowDetails(v => (!isPhone() && write('TASK_PAGE_DETAILS', !v), !v));
          }}
          title={showDetails ? 'Hide task details' : 'Show task details'}
          type="button">
          {showDetails ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
        </button>
        {actions}
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          {error && save === 'error' && content === null ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-[13px] text-slate-500">
              {error}
            </div>
          ) : content === null ? (
            <div className="flex h-full items-center justify-center text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Opening page…
            </div>
          ) : (
            <div className="absolute inset-0">
              <RichTextEditor key={taskId} onChange={onChange} placeholder="This task's page. Notes, emails, decisions, anything. Press “/” for headings, lists, tables…" title={task.title} value={content} />
            </div>
          )}
        </div>
        {showDetails && (
          <aside
            className="absolute inset-y-0 right-0 z-[150] flex w-full shrink-0 border-slate-200 bg-[#f6f7f2] shadow-2xl sm:w-[min(var(--panel-w),100%)] sm:border-l lg:relative lg:shadow-none"
            ref={asideRef}
            style={{'--panel-w': `${panelW}px`} as React.CSSProperties}>
            <div
              aria-label="Resize task details"
              aria-orientation="vertical"
              aria-valuemax={820}
              aria-valuemin={360}
              aria-valuenow={panelW}
              className="absolute inset-y-0 left-0 z-10 hidden w-2 -translate-x-1/2 cursor-col-resize transition-colors hover:bg-[#9fbf8c]/50 focus-visible:bg-[#9fbf8c]/60 focus-visible:outline-none sm:block"
              onDoubleClick={() => resizePanel(PANEL_W)}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft') resizePanel(panelW + 24);
                else if (e.key === 'ArrowRight') resizePanel(panelW - 24);
                else return;
                e.preventDefault();
              }}
              onPointerDown={startResize}
              role="separator"
              tabIndex={0}
              title="Drag to resize. Double-click to reset."
            />
            <div className="min-w-0 flex-1 overflow-y-auto">
              <div className={styles.workspace} style={{display: 'block', height: 'auto', background: 'transparent'}}>
                <TaskEditor
                  key={task._id}
                  note={note}
                  onClose={() => {
                    setShowDetails(false);
                    if (!isPhone()) write('TASK_PAGE_DETAILS', false);
                  }}
                  task={task}
                  variant="panel"
                />
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** The task page as its own window over the app (opened by clicking a task in the sidebar or Tasks page). */
export default function TaskPageWindow({taskId, note, onClose}: {taskId: string; note?: NoteContext; onClose: () => void}) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => setMaximized(read('TASK_PAGE_MAX', false)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (/input|textarea|select/i.test(el.tagName) || el.isContentEditable);
      if (e.key === 'Escape' && !typing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[225] flex items-center justify-center bg-slate-900/35 backdrop-blur-[3px]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div aria-label="Task page" aria-modal className={`relative flex h-[100dvh] w-full flex-col overflow-hidden border-slate-200 bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)] transition-[width,height] duration-200 sm:rounded-2xl sm:border ${maximized ? 'sm:h-[96vh] sm:w-[97vw]' : 'sm:h-[92vh] sm:w-[96vw] md:h-[86vh] md:w-[82vw]'}`} role="dialog">
        <TaskPageView
          actions={
            <>
              <button className="mt-1 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 hidden sm:block" onClick={() => setMaximized(v => (write('TASK_PAGE_MAX', !v), !v))} title={maximized ? 'Restore size' : 'Fill the screen'} type="button">
                {maximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button className="mt-1 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose} title="Close (Esc)" type="button">
                <X className="h-4 w-4" />
              </button>
            </>
          }
          note={note}
          onClose={onClose}
          taskId={taskId}
        />
      </div>
    </div>,
    document.body,
  );
}

// What's been written on a new task's page, kept (like the form's draft) until the task is created or discarded
const pageDrafts = new Map<string, string>();

/**
 * A new task in its own window: a blank page on the left, the task's details on the right.
 * Nothing is saved until "Create task"; then the task is created and the page saved with it.
 * Closing keeps both drafts for next time; Discard clears them.
 */
export function NewTaskWindow({note, defaults, draftKey, onClose, onCreated}: {note?: NoteContext; defaults?: Partial<Task>; draftKey: string; onClose: () => void; onCreated?: (task: Task) => void}) {
  const {tasks, drafts, setDraft} = useTaskCollection();
  const [initial] = useState(() => pageDrafts.get(draftKey) || '');
  const page = useRef(initial);
  const [filled, setFilled] = useState(() => hasContent(initial));
  const [created, setCreated] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maximized, setMaximized] = useState(false);
  // Phones show one side at a time
  const [phoneSide, setPhoneSide] = useState<'details' | 'page'>('details');
  useEffect(() => setMaximized(read('TASK_PAGE_MAX', false)), []);

  const formDraft = drafts[draftKey];
  const dirty = filled || !!(formDraft && Object.keys(formDraft).length) || pendingFiles(draftKey).length > 0;
  const liveTask = created ? tasks.find(t => t._id === created._id) || created : null;

  const onChange = (html: string) => {
    page.current = html;
    const has = hasContent(html);
    if (has) pageDrafts.set(draftKey, html);
    else pageDrafts.delete(draftKey);
    setFilled(has);
  };

  const finish = (task: Task) => {
    pageDrafts.delete(draftKey);
    onCreated?.(task);
    onClose();
  };

  /** Save the page onto the task that was just created. */
  const savePage = async (task: Task) => {
    const html = page.current;
    if (!hasContent(html)) return finish(task);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/todos/${task._id}/page`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({content: html})});
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Not saved');
      finish(task);
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Not saved');
    }
  };

  const tryClose = () => {
    if (created && !window.confirm('The task was created, but its page has not saved yet. Close and lose what you wrote on the page?')) return;
    onClose();
  };
  const discard = () => {
    if (dirty && !window.confirm('Discard this new task and its page?')) return;
    setDraft(draftKey, null);
    pageDrafts.delete(draftKey);
    clearPendingFiles(draftKey);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (/input|textarea|select/i.test(el.tagName) || el.isContentEditable);
      if (e.key === 'Escape' && !typing) tryClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  // A refresh would lose the page, so ask first
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (filled) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [filled]);

  const side = (s: 'details' | 'page', label: string) => (
    <button className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${phoneSide === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`} onClick={() => setPhoneSide(s)} type="button">
      {label}
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[225] flex items-center justify-center bg-slate-900/35 backdrop-blur-[3px]" onMouseDown={e => e.target === e.currentTarget && tryClose()}>
      <div aria-label="New task" aria-modal className={`relative flex h-[100dvh] w-full flex-col overflow-hidden border-slate-200 bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)] transition-[width,height] duration-200 sm:rounded-2xl sm:border ${maximized ? 'sm:h-[96vh] sm:w-[97vw]' : 'sm:h-[92vh] sm:w-[96vw] md:h-[86vh] md:w-[82vw]'}`} role="dialog">
        <header className="flex items-center gap-3 border-b border-slate-100 px-3 py-2.5 sm:px-5 sm:py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold tracking-tight text-slate-900 sm:text-[18px]">{liveTask?.title || formDraft?.title?.trim() || 'New task'}</h2>
            <p className="hidden text-[12.5px] text-slate-500 sm:block">Fill in the details, add files, and write on its page. Nothing is saved until you create the task (Ctrl+Enter).</p>
          </div>
          <div className="flex rounded-lg bg-slate-100 p-0.5 md:hidden">
            {side('details', 'Details')}
            {side('page', 'Page')}
          </div>
          {!created && (
            <button className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700" onClick={discard} title="Clear the details and the page" type="button">
              Discard
            </button>
          )}
          <button className="hidden rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:block" onClick={() => setMaximized(v => (write('TASK_PAGE_MAX', !v), !v))} title={maximized ? 'Restore size' : 'Fill the screen'} type="button">
            {maximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={tryClose} title="Close (Esc). Your draft is kept." type="button">
            <X className="h-4 w-4" />
          </button>
        </header>
        {created && (
          <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 sm:px-5" role="alert">
            {saving ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Task created. Saving its page…
              </span>
            ) : (
              <>
                Task created, but its page did not save{error ? `: ${error}` : '.'}
                <button className="ml-2 font-semibold underline" onClick={() => void savePage(created)} type="button">
                  Try again
                </button>
              </>
            )}
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          <div className={`relative min-w-0 flex-1 ${phoneSide === 'page' ? 'block' : 'hidden'} md:block`}>
            <div className="absolute inset-0">
              <RichTextEditor onChange={onChange} placeholder="This task's page. Notes, emails, decisions, anything. Press “/” for headings, lists, tables…" title={formDraft?.title || 'New task'} value={initial} />
            </div>
          </div>
          <aside className={`w-full shrink-0 overflow-y-auto border-slate-200 bg-[#f6f7f2] md:w-[460px] md:border-l ${phoneSide === 'details' ? 'block' : 'hidden'} md:block`}>
            <div className={styles.workspace} style={{display: 'block', height: 'auto', background: 'transparent'}}>
              {liveTask ? (
                <TaskEditor key={liveTask._id} note={note} onClose={tryClose} task={liveTask} variant="panel" />
              ) : (
                <TaskEditor
                  defaults={{...defaults, ...(filled ? {hasPage: true} : {})}}
                  draftKey={draftKey}
                  note={note}
                  onClose={tryClose}
                  onCreated={task => {
                    setCreated(task);
                    void savePage(task);
                  }}
                  variant="panel"
                />
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}
