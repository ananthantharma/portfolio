'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one task at a time; the editor and the form decide for themselves when to draw */
import {ArrowLeft, CalendarClock, CircleAlert, CircleDashed, Flag, Layers, ListChecks, PanelRight, Tag} from 'lucide-react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';

import {SaveProblem} from '../Notes/editor/NoteHeader';
import {sayUnsaved} from '../Notes/editor/useNoteStore';
import RichTextEditor from '../Notes/RichTextEditor';
import {askFirst, notify} from '../Notes/shell/feedback';
import type {IconType} from '../Notes/shell/Menu';
import Resizer from '../Notes/shell/Resizer';
import SaveStatus from '../Notes/shell/SaveStatus';
import ui from '../Notes/shell/ui.module.css';
import {lookAfter} from '../Notes/shell/unsaved';
import Window, {CloseButton, MaxButton} from '../Notes/shell/Window';
import {api, pageApi} from './api';
import AutoGrowText, {oneLine} from './AutoGrowText';
import {PageBones} from './bones';
import {createPageSaver, PageChoice, pageError, PageSaver} from './pageSaver';
import {saveTaskChanges} from './taskActions';
import {clearPendingFiles, pendingFiles} from './TaskAttachments';
import {AssigneePill, linkIcon, useTaskCategories, useTaskGroups, useVendorOptions} from './TaskExtras';
import {NoteContext, TaskEditor} from './TaskForm';
import styles from './TaskPage.module.css';
import {useTaskCollection} from './TaskProvider';
import {Tick} from './TaskRow';
import {bucketOf, categoryOf, daysUntil, formatDue, statusOf, subtaskProgress, Task, vendorIdOf, vendorOf} from './types';
import {read, write} from './view/model';

const HINT = 'This task’s page. Notes, emails, decisions, anything. Press “/” for headings, lists, tables…';
const LARGE = {height: '86vh', width: '82vw'};
const DETAILS = {max: 820, min: 340, usual: 420};
/** Narrower than this, the details lie over the page instead of beside it */
const BESIDE = 860;

/** Something worth keeping: text, or a picture, table, divider or drawing. */
const hasContent = (html: string) => !!html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || /<(img|table|hr)\b|data-lexical-drawing/i.test(html);

/** Pages that are open, or closed with text in them that isn't saved yet */
const savers = new Map<string, PageSaver>();

/** The text of a task's page, and its saving. */
function useTaskPage(taskId: string, task: Task | undefined) {
  const saver = useMemo(() => savers.get(taskId) || createPageSaver((text, base, leaving) => pageApi.save(taskId, text, base, leaving)), [taskId]);
  const snapshot = useSyncExternalStore(saver.subscribe, saver.read, saver.read);
  const [content, setContent] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isMarked = useRef(false);
  isMarked.current = !!task?.hasPage;
  const name = useRef(task?.title);
  name.current = task?.title ?? name.current;

  useEffect(() => {
    lookAfter(savers);
    savers.set(taskId, saver);
    saver.open();
    saver.onSaved = text => {
      // Its row in the lists shows whether there is something on the page
      const isFilled = hasContent(text);
      if (isFilled === isMarked.current) return;
      isMarked.current = isFilled;
      void api.update(taskId, {hasPage: isFilled}).catch(() => undefined);
    };
    saver.onIdle = () => savers.delete(taskId);
    saver.onNeeded = () => savers.set(taskId, saver);
    saver.onStuck = why => sayUnsaved(name.current, why);
    return () => saver.close();
  }, [saver, taskId]);

  const load = useCallback(() => {
    let isCurrent = true;
    const left = saver.unsaved();
    setProblem(null);
    setContent(left);
    if (left === null)
      pageApi.load(taskId).then(
        page => {
          if (!isCurrent) return;
          saver.loaded(page.content, page.updatedAt);
          setContent(page.content);
        },
        e => isCurrent && setProblem(e instanceof Error ? e.message : 'This page couldn’t be opened.'),
      );
    return () => {
      isCurrent = false;
    };
  }, [saver, taskId]);
  useEffect(load, [load]);
  const settle = useCallback((choice: PageChoice) => setContent(saver.settle(choice)), [saver]);

  return {content, load, problem, saver, settle, snapshot};
}

/** A small fact under the title. Opens the details at the field it belongs to. */
function Fact({children, Icon, onOpen, part, tone}: {children: React.ReactNode; Icon: IconType; onOpen: (part: string) => void; part: string; tone?: string}) {
  return (
    <button className={styles.fact} data-tone={tone} onClick={() => onOpen(part)} type="button">
      <Icon />
      <span>{children}</span>
    </button>
  );
}

interface PageProps {
  /** Buttons at the end of the heading (a window's own) */
  actions?: React.ReactNode;
  backLabel?: string;
  note?: NoteContext;
  onClose: () => void;
  taskId: string;
}

/**
 * The page behind a task: its name and key facts, a page to write on that saves by itself, and all
 * its details at the side.
 */
export function TaskPageView({actions, backLabel, note, onClose, taskId}: PageProps) {
  const {busy, run, tasks} = useTaskCollection();
  const task = tasks.find(t => t._id === taskId);
  const links = useVendorOptions();
  const groups = useTaskGroups();
  useTaskCategories();
  const {content, load, problem, saver, settle, snapshot} = useTaskPage(taskId, task);
  /** The title while it is being typed */
  const [title, setTitle] = useState<string | null>(null);
  const isCancelled = useRef(false);

  // ─── The details at the side ───
  const root = useRef<HTMLDivElement>(null);
  const [isDetailsShown, setIsDetailsShown] = useState(false);
  const [detailsWidth, setDetailsWidth] = useState(() => read('TASK_PAGE_DETAILS_W', DETAILS.usual));
  const isBeside = () => (root.current?.offsetWidth || 0) >= BESIDE;
  // Over the page they only come when asked for, and that isn't remembered
  useLayoutEffect(() => setIsDetailsShown(isBeside() && read('TASK_PAGE_DETAILS', true)), []);
  const showDetails = (isShown: boolean) => {
    setIsDetailsShown(isShown);
    if (isBeside()) write('TASK_PAGE_DETAILS', isShown);
  };
  const [aim, setAim] = useState<{part: string} | null>(null);
  const openAt = (part: string) => {
    showDetails(true);
    setAim({part});
  };
  useEffect(() => {
    if (aim) root.current?.querySelector<HTMLElement>(`[data-prop="${aim.part}"] :is(input, select, textarea, [aria-checked="true"], button)`)?.focus();
  }, [aim]);
  const resizeDetails = useCallback((width: number | null) => {
    setDetailsWidth(width ?? DETAILS.usual);
    write('TASK_PAGE_DETAILS_W', width ?? DETAILS.usual);
  }, []);

  // Deleted, here or somewhere else
  const isGone = !task && tasks.length > 0;
  useEffect(() => {
    if (isGone) onClose();
  }, [isGone, onClose]);
  if (!task) return <PageBones />;

  const due = daysUntil(task.dueDate);
  const steps = subtaskProgress(task);
  const status = statusOf(task);
  const linkId = vendorIdOf(task);
  const link = linkId ? links?.find(l => l._id === linkId) : undefined;
  const linkName = linkId ? link?.name || vendorOf(task)?.name : groups?.find(g => g._id === task.taskGroupId)?.name;
  const rename = (typed: string) => {
    const next = oneLine(typed).trim();
    setTitle(null);
    // Not through `run`: that skips a change while another one is on its way
    if (next && next !== task.title && !isCancelled.current) api.change(task, {title: next}).catch(() => notify('The new title wasn’t saved. Try again.', {tone: 'error'}));
    isCancelled.current = false;
  };

  return (
    <div className={styles.page} ref={root} style={{['--details' as string]: `${detailsWidth}px`}}>
      <header className={styles.head}>
        {backLabel && (
          <button aria-label={`Back to ${backLabel}`} className={`${ui.btn} ${styles.back}`} onClick={onClose} type="button">
            <ArrowLeft />
            <span>{backLabel}</span>
          </button>
        )}
        <div className={styles.name}>
          <span>
            <Tick isBusy={busy.includes(task._id)} onToggle={() => void run(task._id, () => saveTaskChanges(task, {isCompleted: status !== 'done', status: status === 'done' ? 'todo' : 'done'}))} task={task} />
          </span>
          <div>
            <AutoGrowText
              aria-label="Task title"
              className={styles.title}
              data-done={status === 'done'}
              data-title
              maxLength={300}
              onBlur={e => rename(e.target.value)}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter' && e.key !== 'Escape') return;
                e.stopPropagation();
                isCancelled.current = e.key === 'Escape';
                e.currentTarget.blur();
              }}
              spellCheck={false}
              value={title ?? task.title}
            />
            <div className={styles.facts}>
              <Fact Icon={CalendarClock} onOpen={openAt} part="due" tone={status === 'done' || due === null ? undefined : due < 0 ? 'late' : due === 0 ? 'today' : undefined}>
                {task.dueDate ? formatDue(task.dueDate) : 'No due date'}
              </Fact>
              {status === 'in-progress' && (
                <Fact Icon={CircleDashed} onOpen={openAt} part="status" tone="today">
                  In progress
                </Fact>
              )}
              {task.priority && task.priority !== 'None' && (
                <Fact Icon={Flag} onOpen={openAt} part="priority" tone={task.priority}>
                  {task.priority}
                </Fact>
              )}
              <Fact Icon={Layers} onOpen={openAt} part="category">
                {categoryOf(bucketOf(task))?.label}
              </Fact>
              {linkName && (
                <Fact Icon={linkId ? linkIcon(link?.kind) : Tag} onOpen={openAt} part={linkId ? 'links' : 'group'}>
                  {linkName}
                </Fact>
              )}
              {steps.total > 0 && (
                <Fact Icon={ListChecks} onOpen={openAt} part="steps">
                  {steps.done}/{steps.total}
                </Fact>
              )}
              <AssigneePill assignee={task.assignedTo} />
            </div>
          </div>
        </div>
        <div className={styles.tools}>
          {content !== null && <SaveStatus state={snapshot.state} />}
          <button
            aria-label={isDetailsShown ? 'Hide task details' : 'Show task details'}
            aria-pressed={isDetailsShown}
            className={ui.iconBtn}
            data-tip={isDetailsShown ? 'Hide task details' : 'Show task details'}
            onClick={() => showDetails(!isDetailsShown)}
            type="button">
            <PanelRight />
          </button>
          {actions}
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.paper}>
          <SaveProblem bothHint="The other version goes under this one" onRetry={() => void saver.save()} onSettle={settle} snapshot={snapshot} what="This page" />
          {problem ? (
            <div className={styles.problem} role="alert">
              <p>{problem}</p>
              <button className={`${ui.btn} ${ui.outline}`} onClick={load} type="button">
                Try again
              </button>
            </div>
          ) : content === null ? (
            <PageBones />
          ) : (
            <div className={styles.editor}>
              <RichTextEditor docKey={taskId} onChange={saver.write} onTyping={saver.typing} placeholder={HINT} title={task.title} value={content} />
            </div>
          )}
        </div>
        {isDetailsShown && (
          <aside
            aria-label="Task details"
            className={styles.details}
            onKeyDown={e => {
              if (e.key !== 'Escape' || e.defaultPrevented || isBeside()) return;
              e.preventDefault();
              showDetails(false);
            }}>
            <Resizer edge="left" label="Resize task details" max={DETAILS.max} min={DETAILS.min} name="--details" onChange={resizeDetails} target={root} width={detailsWidth} />
            <div className={styles.form}>
              <TaskEditor key={task._id} note={note} onClose={() => showDetails(false)} task={task} variant="panel" />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** A task's page in a window of its own, over whatever you were doing. */
export default function TaskPageWindow({note, onClose, taskId}: {note?: NoteContext; onClose: () => void; taskId: string}) {
  return (
    <Window {...LARGE} label="Task page" maxKey="TASK_PAGE_MAX" onClose={onClose}>
      {({close, isMax, toggleMax}) => (
        <TaskPageView
          actions={
            <>
              <MaxButton isMax={isMax} onToggle={toggleMax} />
              <CloseButton onClose={close} />
            </>
          }
          note={note}
          onClose={onClose}
          taskId={taskId}
        />
      )}
    </Window>
  );
}

// What's been written on a new task's page, kept (like the form's draft) until the task is created or discarded
const pageDrafts = new Map<string, string>();

interface NewProps {
  defaults?: Partial<Task>;
  draftKey: string;
  note?: NoteContext;
  onClose: () => void;
  onCreated?: (task: Task) => void;
}

/**
 * A new task in a window of its own: a blank page and the details beside it. Nothing is saved until
 * "Create task"; then the task and its page are. Closing keeps what you wrote for next time.
 */
export function NewTaskWindow({defaults, draftKey, note, onClose, onCreated}: NewProps) {
  const {drafts, setDraft, tasks} = useTaskCollection();
  const [initial] = useState(() => pageDrafts.get(draftKey) || '');
  const page = useRef(initial);
  const [isFilled, setIsFilled] = useState(() => hasContent(initial));
  const [created, setCreated] = useState<Task | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phones show one side at a time
  const [side, setSide] = useState<'details' | 'page'>('details');

  const formDraft = drafts[draftKey];
  const hasDraft = isFilled || !!(formDraft && Object.keys(formDraft).length) || pendingFiles(draftKey).length > 0;
  const liveTask = created ? tasks.find(t => t._id === created._id) || created : null;

  const onChange = (html: string) => {
    page.current = html;
    const isNowFilled = hasContent(html);
    if (isNowFilled) pageDrafts.set(draftKey, html);
    else pageDrafts.delete(draftKey);
    setIsFilled(isNowFilled);
  };
  const finish = (task: Task) => {
    pageDrafts.delete(draftKey);
    onCreated?.(task);
    onClose();
  };
  /** Puts the page on the task that was just created. */
  const savePage = async (task: Task) => {
    if (!hasContent(page.current)) return finish(task);
    setIsSaving(true);
    setError(null);
    const {status} = await pageApi.save(task._id, page.current).catch(() => ({status: 0}));
    if (status === 200) return finish(task);
    setIsSaving(false);
    setError(status ? pageError(status) : 'You seem to be offline.');
  };
  const tryClose = async () => {
    if (created && !(await askFirst({body: 'The task is there, but what you wrote on its page isn’t saved yet.', confirmLabel: 'Close without it', danger: true, title: 'Close without saving the page?'}))) return;
    onClose();
  };
  const discard = async () => {
    if (hasDraft && !(await askFirst({body: 'This clears the details and the page.', confirmLabel: 'Discard', danger: true, title: 'Discard this new task?'}))) return;
    setDraft(draftKey, null);
    pageDrafts.delete(draftKey);
    clearPendingFiles(draftKey);
    onClose();
  };
  // Reloading the browser would lose the page, so ask first
  useEffect(() => {
    if (!isFilled) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isFilled]);

  return (
    <Window
      {...LARGE}
      actions={
        <>
          <div aria-label="What to show" className={styles.sides} role="radiogroup">
            {(['details', 'page'] as const).map(key => (
              <button aria-checked={side === key} key={key} onClick={() => setSide(key)} role="radio" type="button">
                {key === 'details' ? 'Details' : 'Page'}
              </button>
            ))}
          </div>
          {!created && (
            <button className={ui.btn} data-tip="Clears the details and the page" onClick={() => void discard()} type="button">
              Discard
            </button>
          )}
        </>
      }
      isBusy={isSaving}
      label="New task"
      maxKey="TASK_PAGE_MAX"
      onClose={() => void tryClose()}
      subtitle={<span className={styles.hint}>Saved when you choose Create task. If you close this, your draft is kept.</span>}
      title={liveTask?.title || formDraft?.title?.trim() || 'New task'}>
      {created && (
        <div className={styles.notice} data-tone={isSaving ? undefined : 'error'} role="alert">
          <CircleAlert />
          <p>{isSaving ? 'Task created. Saving its page…' : `Task created, but its page isn’t saved. ${error || ''}`}</p>
          {!isSaving && (
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => void savePage(created)} type="button">
              Try again
            </button>
          )}
        </div>
      )}
      <div className={`${styles.body} ${styles.made}`} data-side={side}>
        <div className={styles.paper}>
          <div className={styles.editor}>
            <RichTextEditor docKey={draftKey} onChange={onChange} placeholder={HINT} title={formDraft?.title || 'New task'} value={initial} />
          </div>
        </div>
        <aside aria-label="Details" className={styles.details}>
          <div className={styles.form}>
            {liveTask ? (
              <TaskEditor hasHeading={false} key={liveTask._id} note={note} onClose={() => void tryClose()} task={liveTask} variant="panel" />
            ) : (
              <TaskEditor
                defaults={{...defaults, ...(isFilled ? {hasPage: true} : {})}}
                draftKey={draftKey}
                hasHeading={false}
                note={note}
                onClose={() => void tryClose()}
                onCreated={task => {
                  setCreated(task);
                  savePage(task).catch(() => notify('The page wasn’t saved. Try again.', {tone: 'error'}));
                }}
                variant="panel"
              />
            )}
          </div>
        </aside>
      </div>
    </Window>
  );
}
