'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the frame of the view; its rows, cards, lists and fields are memoized */
import {ChartNoAxesColumn, ExternalLink, FolderKanban, Layers, Pencil} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {useLayer} from '../../Notes/shell/backCloses';
import {notify} from '../../Notes/shell/feedback';
import lazyPart from '../../Notes/shell/lazyPart';
import type {Anchor, MenuEntry} from '../../Notes/shell/Menu';
import ui from '../../Notes/shell/ui.module.css';
import {FrameControls, useIsOnTop} from '../../Notes/shell/Window';
import {useMedia} from '../../Notes/useMedia';
import {PageBones, RowBones} from '../bones';
import type {CaptureSeed} from '../CaptureModal';
import QuickAdd from '../QuickAdd';
import type {NoteContext} from '../TaskForm';
import {Task, TASK_BUCKETS} from '../types';
import {Board, ListColumns} from './Group';
import Header from './Header';
import {scopeId, SmartKey} from './model';
import Rail, {SMART_ICONS} from './Rail';
import TaskLine, {TaskCard} from './TaskLine';
import {TasksView as View, useTasksView} from './useTasksView';
import styles from './view.module.css';

// Loaded when first opened: most visits only read and tick
const TaskPageView = lazyPart(() => import('../TaskPage').then(m => m.TaskPageView), PageBones);
const NewTaskWindow = lazyPart(() => import('../TaskPage').then(m => m.NewTaskWindow));
const AssignWorkWindow = lazyPart(() => import('../../Notes/AssignWorkWindow'));
const CaptureModal = lazyPart(() => import('../CaptureModal'));
const TaskQuickMenu = lazyPart(() => import('../TaskQuickMenu'));
const CategoryListWindow = lazyPart(() => import('../ListEditors').then(m => m.CategoryListWindow));
const GroupListWindow = lazyPart(() => import('../ListEditors').then(m => m.GroupListWindow));

const FIELDS = 'input, textarea, select, [contenteditable="true"]';
const EMPTY: Record<SmartKey, string> = {
  archive: 'Archived tasks show up here.',
  done: 'Tasks you complete show up here.',
  open: 'No open tasks. Add one above.',
  today: 'Nothing due today or overdue.',
  waiting: 'Tasks you assign to someone show up here, so you can follow up.',
};
type Extra = 'assign' | 'categories' | 'groups' | 'new' | null;

/** Which categories show: one of yours, or all of them. */
function Categories({onEdit, view}: {onEdit: () => void; view: View}) {
  const {category, counts, setCategory} = view;
  const tab = (key: string, label: string, color?: string) => (
    <button aria-selected={category === key} key={key} onClick={() => setCategory(key)} role="tab" type="button">
      {color && <i className={styles.dot} style={{background: color}} />}
      {label}
      {!!counts[`category:${key}`] && <small>{counts[`category:${key}`]}</small>}
    </button>
  );
  return (
    <div className={styles.tabs}>
      <div aria-label="Task categories" role="tablist">
        {TASK_BUCKETS.map(c => tab(c.key, c.label, c.color))}
        {tab('all', 'All')}
      </div>
      <button aria-label="Edit categories" className={`${ui.iconBtn} ${ui.small}`} data-tip="Add, rename, recolour or reorder categories" onClick={onEdit} type="button">
        <Pencil />
      </button>
    </div>
  );
}

interface Props {
  /** The window it is in, when it is the pop-out */
  frame?: FrameControls;
  /** Off while something else of the page is in front: no shortcuts, nothing worked out */
  isActive?: boolean;
  /** The Tasks view of the notes page: it comes back as you left it */
  isTab?: boolean;
  note?: NoteContext;
  onAdvanced?: () => void;
}

/**
 * Tasks at full width: the lists on the left, then the tasks of the chosen one as a list in columns or
 * as a board. A task opens over the list, with the lists still there to jump elsewhere.
 */
export default function TasksView({frame, isActive = true, isTab = false, note, onAdvanced}: Props) {
  const isPhone = useMedia('(max-width: 600px)');
  const isTouch = useMedia('(pointer: coarse)');
  const isOnTop = useIsOnTop();
  const view = useTasksView({isActive, isPhone, isTab});
  const {actions, busy, category, drafts, groupBy, mode, newDefaults, scope, tasks} = view;

  const [openId, setOpenId] = useState<string | null>(null);
  const [extra, setExtra] = useState<Extra>(null);
  const [capture, setCapture] = useState<{fields: Partial<Task>; seed: CaptureSeed} | null>(null);
  const [menu, setMenu] = useState<{at: Anchor; task: Task} | null>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const addField = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const open = useCallback((task: Task) => setOpenId(task._id), []);
  const openMenu = useCallback((task: Task, at: Anchor) => setMenu(now => (now?.task._id === task._id && now.at === at ? null : {at, task})), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closeExtra = useCallback(() => setExtra(null), []);
  useLayer(() => setOpenId(null), isActive && !!openId);
  // Another list or category: back from the open task to its tasks
  const here = `${scopeId(scope)} ${category}`;
  useEffect(() => setOpenId(null), [here]);

  // ─── Keys ───
  const onKey = useRef((_: KeyboardEvent) => undefined as void);
  onKey.current = e => {
    if (!isActive || e.defaultPrevented || e.isComposing || !isOnTop()) return;
    const from = e.target instanceof Element ? e.target : null;
    if (from?.closest('dialog, [role="menu"]')) return;
    const field = from?.closest<HTMLElement>(FIELDS);
    if (e.key === 'Escape') {
      if (field && root.current?.contains(field)) field.blur();
      else if (openId) setOpenId(null);
      else return;
      e.preventDefault();
      return;
    }
    if (field || openId || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.key === '/' ? searchField.current : e.key.toLowerCase() === 'n' ? addField.current : null;
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  // ─── The tasks ───
  const by = mode === 'list' ? groupBy : view.boardBy;
  const shows = {showsCategory: category === 'all' && by !== 'category', showsPlace: by !== 'project' && scope.kind !== 'group', showsStatus: by !== 'status'};
  const foldedKeys = useMemo(() => new Set(view.folded), [view.folded]);
  const checklists = useMemo(() => new Set(view.openChecklists), [view.openChecklists]);
  const renderTask = (task: Task) => {
    const props = {...shows, hasDraft: !!drafts[task._id], isBusy: busy.includes(task._id), isMenuOpen: menu?.task._id === task._id, isTouch, names: view.names, onMenu: openMenu, onOpen: open, onToggle: actions.toggle, task};
    if (mode === 'board') return <TaskCard key={task._id} {...props} />;
    return <TaskLine key={task._id} {...props} isChecklistOpen={checklists.has(task._id)} onChecklist={actions.toggleChecklist} />;
  };
  const startCapture = useCallback((seed: CaptureSeed, fields: Partial<Task> = {}) => setCapture({fields, seed}), []);
  const group = {addLine: actions.addLine, canAdd: !view.isDone, names: view.names, onDrop: actions.drop, onPasted: startCapture, renderTask};
  const hasTasks = mode === 'board' ? view.board.length > 0 : view.columns.some(column => column.lanes.length);

  const EmptyIcon = scope.kind === 'smart' ? SMART_ICONS[scope.key] : FolderKanban;
  const content = view.isLoading ? (
    <div className={styles.loading}>
      <RowBones count={12} />
    </div>
  ) : view.error && !tasks.length ? (
    <div className={styles.empty} role="alert">
      <p>{view.error}</p>
      <button className={`${ui.btn} ${ui.outline}`} onClick={() => void view.refresh()} type="button">
        Try again
      </button>
    </div>
  ) : !hasTasks ? (
    <div className={styles.empty}>
      <EmptyIcon />
      <p>{view.query.trim() ? 'Nothing matches that search.' : scope.kind === 'smart' ? EMPTY[scope.key] : 'No open tasks here yet. Add one above.'}</p>
      {!!view.query.trim() && (
        <button className={`${ui.btn} ${ui.outline}`} onClick={() => view.setTyped('')} type="button">
          Clear the search
        </button>
      )}
    </div>
  ) : mode === 'board' ? (
    <Board {...group} by={view.boardBy} foldKeyOf={view.boardFold} foldedKeys={foldedKeys} lanes={view.board} onFold={actions.toggleFold} />
  ) : (
    <ListColumns
      {...group}
      by={groupBy}
      canMove={!isTouch && groupBy !== 'none' && (view.layout.count > 0 || scope.kind === 'smart')}
      columns={view.columns}
      foldKeyOf={view.listFold}
      foldedKeys={foldedKeys}
      isCustom={view.layout.count > 1}
      onFold={actions.toggleFold}
      onMove={actions.move}
    />
  );

  const more: MenuEntry[] = [
    {Icon: Layers, label: 'Edit categories', onSelect: () => setExtra('categories')},
    {Icon: FolderKanban, label: 'Edit your groups', onSelect: () => setExtra('groups')},
    isTab && {kind: 'separator'},
    onAdvanced && {Icon: ChartNoAxesColumn, label: 'Calendar, insights and templates', onSelect: onAdvanced},
    isTab && {Icon: ExternalLink, label: 'Open the Tasks page', onSelect: () => window.location.assign('/tasks')},
  ];

  return (
    <div aria-label={frame ? undefined : 'Tasks'} className={styles.view} data-window={!!frame} ref={root} role={frame ? undefined : 'region'}>
      {!isPhone && <Rail counts={view.counts} groups={view.groups} onDrop={actions.drop} onEditGroups={() => setExtra('groups')} onScope={view.setScope} scope={scope} />}
      <div className={styles.sheet}>
        <div className={styles.lists} data-away={!!openId}>
          <Header frame={frame} isPhone={isPhone} more={more} onAssign={() => setExtra('assign')} onCapture={() => startCapture({})} onNew={() => setExtra('new')} searchField={searchField} view={view} />
          <Categories onEdit={() => setExtra('categories')} view={view} />
          <div className={styles.addRow} data-empty={view.isDone && !view.focusCounts.length}>
            {!view.isDone && <QuickAdd field={addField} label={`Add a task to ${view.title}`} onAdd={view.addHere} onPasted={startCapture} placeholder={scope.kind === 'group' ? `Add a task to ${view.title}` : 'Add a task'} />}
            {view.focusCounts.length > 0 && (
              <div aria-label="Narrow the list" className={styles.chips} role="group">
                {view.focusCounts.map(f => (
                  <button aria-pressed={view.narrowed === f.key} data-tone={f.tone} key={f.key} onClick={() => view.setFocus(view.narrowed === f.key ? null : f.key)} type="button">
                    {f.label}
                    <small>{f.count}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className={styles.scroll} data-mode={hasTasks ? mode : undefined}>
            {content}
            {view.olderDone > 0 && !view.isLoading && (
              <button className={`${ui.btn} ${ui.outline} ${styles.older}`} disabled={busy.includes('older-done')} onClick={actions.loadOlder} type="button">
                {busy.includes('older-done') ? 'Loading…' : `Load ${view.olderDone} older completed`}
              </button>
            )}
          </div>
        </div>
        {openId && (
          <section aria-label="Task" className={styles.page}>
            <TaskPageView backLabel={view.title} key={openId} note={note} onClose={() => setOpenId(null)} taskId={openId} />
          </section>
        )}
      </div>

      {menu && <TaskQuickMenu anchor={menu.at} onClose={closeMenu} task={tasks.find(t => t._id === menu.task._id) || menu.task} />}
      {extra === 'assign' && <AssignWorkWindow onClose={closeExtra} />}
      {extra === 'categories' && <CategoryListWindow onClose={closeExtra} />}
      {extra === 'groups' && <GroupListWindow onClose={closeExtra} />}
      {extra === 'new' && <NewTaskWindow defaults={newDefaults} draftKey={`window-new-${scopeId(scope)}`} key={scopeId(scope)} note={note} onClose={closeExtra} onCreated={task => notify(`Created “${task.title}”`)} />}
      {capture && (
        <CaptureModal
          defaults={{...newDefaults, ...capture.fields}}
          onClose={() => setCapture(null)}
          onCreated={task => {
            setCapture(null);
            setOpenId(task._id);
            notify('AI task added');
          }}
          seed={capture.seed}
        />
      )}
    </div>
  );
}
