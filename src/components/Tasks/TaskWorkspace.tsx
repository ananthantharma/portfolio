'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one list on a page; its rows are memoized */
import {ArrowLeft, Building2, Check, ChevronRight, ChevronsRight, FolderKanban, Inbox, Layers, Maximize2, Pencil, Plus, Search, Send, SlidersHorizontal, Sparkles, SquareArrowOutUpRight, Tag, Trash2, Undo2, UserRound, X} from 'lucide-react';
import dynamic from 'next/dynamic';
import React, {useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';

import {askFirst} from '../Notes/shell/feedback';
import type {Anchor} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import {FormBones, RowBones} from './bones';
import type {CaptureSeed} from './CaptureModal';
import QuickAdd from './QuickAdd';
import {addFromLine, saveTaskChanges, undoCompletion} from './taskActions';
import {taskGroupsApi, useTaskCategories, useTaskGroups, useVendorOptions} from './TaskExtras';
import type {NoteContext} from './TaskForm';
import {useTaskCollection} from './TaskProvider';
import TaskRow from './TaskRow';
import styles from './TaskWorkspace.module.css';
import {bucketOf, categoryOf, defaultBucket, smartCompare, statusOf, Task, TASK_BUCKETS, TaskBucket, vendorIdOf, vendorOf} from './types';
import {OpenVendorContext} from './WorkspaceNavigation';

export type {NoteContext} from './TaskForm';

// Loaded when first opened: most visits only read and tick
const TaskEditor = dynamic(() => import('./TaskForm'), {loading: () => <FormBones />, ssr: false});
const TaskPageWindow = dynamic(() => import('./TaskPage'), {ssr: false});
const AssignWorkWindow = dynamic(() => import('../Notes/AssignWorkWindow'), {ssr: false});
const CaptureModal = dynamic(() => import('./CaptureModal'), {ssr: false});
const TaskQuickMenu = dynamic(() => import('./TaskQuickMenu'), {ssr: false});

const BUCKET_KEY = 'TASKS_BUCKET';
type BucketTab = TaskBucket | 'all';

type GroupKind = 'project' | 'vendor' | 'people' | 'mine' | 'none';
type TaskGroupView = {id: string; key: string; kind: GroupKind; name: string; notebookId?: string; tasks: Task[]};
const KINDS: Record<GroupKind, {Icon: typeof Tag; label: string; rank: number}> = {
  mine: {Icon: Tag, label: 'My group', rank: 3},
  none: {Icon: Inbox, label: '', rank: 4},
  people: {Icon: UserRound, label: 'Person', rank: 2},
  project: {Icon: FolderKanban, label: 'Project', rank: 0},
  vendor: {Icon: Building2, label: 'Vendor', rank: 1},
};
const fieldsOf = (group: TaskGroupView): Partial<Task> => (group.kind === 'mine' ? {taskGroupId: group.id} : group.kind === 'none' ? {} : {vendorSectionId: group.id});

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
};

/** The open tasks, in one column beside a note. Done, Archive and the rest are in the larger window. */
export default function TaskWorkspace({note, onCollapse, onExpand}: {note?: NoteContext; onCollapse: () => void; onExpand: () => void}) {
  const {busy, drafts, error, loading, refresh, run, tasks} = useTaskCollection();
  const [bucketState, setBucket] = useState<BucketTab>('work');
  const categories = useTaskCategories();
  // A tab whose category was deleted falls back to the first one
  const bucket: BucketTab = bucketState === 'all' || categoryOf(bucketState) ? bucketState : defaultBucket();
  const [query, setQuery] = useState('');
  // The search takes the place of the heading while it's used
  const [isFinding, setIsFinding] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  // Tasks ticked off in this visit (newest last), so an accidental tick can be taken back
  const [undoStack, setUndoStack] = useState<{task: Task; nextId: string | null}[]>([]);
  // The undo bar shows for a while after each tick; the footer keeps an Undo link after that
  const [hasUndoBar, setHasUndoBar] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // AI capture: null = closed; an object (possibly empty) = open, seeded with what was pasted
  const [capture, setCapture] = useState<CaptureSeed | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  // The task whose private page is open
  const [pageTaskId, setPageTaskId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{at: Anchor; id: string} | null>(null);
  // Group the list by the project or vendor each task is linked to (remembered in this browser)
  const [isGrouped, setIsGrouped] = useState(true);
  const [folded, setFolded] = useState<string[]>([]);
  const vendorOptions = useVendorOptions();
  const taskGroups = useTaskGroups();
  const openVendor = useContext(OpenVendorContext);
  // A new task started from a group lands in that group
  const [newDefaults, setNewDefaults] = useState<{key: string; fields: Partial<Task>}>({fields: {}, key: ''});
  // The group with an add line open under its name
  const [addingTo, setAddingTo] = useState<string | null>(null);
  // Creating / renaming your own groups inline: null = idle, id '' = creating, an id = renaming
  const [groupForm, setGroupForm] = useState<{id: string; name: string} | null>(null);
  const isGroupFormOff = useRef(false);

  useEffect(() => {
    try {
      setIsGrouped(localStorage.getItem('TASKS_GROUPED') !== 'false');
      setFolded(JSON.parse(localStorage.getItem('TASKS_COLLAPSED_GROUPS') || '[]'));
      const savedBucket = localStorage.getItem(BUCKET_KEY) as BucketTab | null;
      // Checked when shown: your own categories may not have loaded yet
      if (savedBucket) setBucket(savedBucket);
    } catch {
      // storage unavailable
    }
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Keep the chosen category in view when the strip scrolls sideways
  const tabs = useRef<HTMLDivElement>(null);
  const isTabTapped = useRef(false);
  useEffect(() => {
    const strip = tabs.current;
    const active = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!active || !strip || strip.scrollWidth <= strip.clientWidth) return;
    // Smooth when you tap one; at once when restoring the last tab
    strip.scrollTo({behavior: isTabTapped.current ? 'smooth' : 'auto', left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2});
    isTabTapped.current = false;
  }, [bucket, loading]);
  const chooseBucket = (next: BucketTab) => {
    isTabTapped.current = true;
    setBucket(next);
    remember(BUCKET_KEY, next);
  };
  const toggleGrouped = () => {
    setIsGrouped(!isGrouped);
    remember('TASKS_GROUPED', String(!isGrouped));
  };
  const setGroupFolds = (next: string[]) => {
    setFolded(next);
    remember('TASKS_COLLAPSED_GROUPS', JSON.stringify(next));
  };

  // New tasks go into the open category tab ("All" files them under the first one)
  const newBucket: TaskBucket = bucket === 'all' ? defaultBucket() : bucket;
  const bucketLabel = categoryOf(newBucket)?.label || '';

  const open = useMemo(() => tasks.filter(task => !task.isTemplate && !task.isArchived && statusOf(task) !== 'done').sort(smartCompare), [tasks]);
  const openCounts = useMemo(() => {
    const counts: Record<string, number> = {all: open.length};
    open.forEach(task => {
      counts[bucketOf(task)] = (counts[bucketOf(task)] || 0) + 1;
    });
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- categories: bucketOf reads the live list
  }, [categories, open]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return open.filter(task => (bucket === 'all' || bucketOf(task) === bucket) && (!q || `${task.title} ${task.category || ''} ${(task.tags || []).join(' ')}`.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- categories: bucketOf reads the live list
  }, [bucket, categories, open, query]);

  const selectedTask = tasks.find(task => task._id === selected);
  const execute = async (key: string, action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await run(key, action);
      return true;
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not save. Try again.');
      return false;
    }
  };
  const toggle = (task: Task) =>
    void execute(task._id, async () => {
      const isDone = statusOf(task) !== 'done';
      const result = await saveTaskChanges(task, {isCompleted: isDone, status: isDone ? 'done' : 'todo'});
      if (result.warning) setActionError(result.warning);
      setUndoStack(stack => {
        const rest = stack.filter(entry => entry.task._id !== task._id);
        return isDone ? [...rest.slice(-9), {nextId: result.created?._id || null, task}] : rest;
      });
      if (!isDone) return setNotice('Task reopened');
      setHasUndoBar(true);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setHasUndoBar(false), 12000);
    });
  const lastDone = undoStack[undoStack.length - 1];
  // Puts the most recently ticked task back the way it was (and drops the repeat a recurring task created)
  const undoLastDone = () => {
    if (!lastDone || busy.includes(lastDone.task._id)) return;
    setUndoStack(stack => stack.slice(0, -1));
    setHasUndoBar(false);
    void execute(lastDone.task._id, async () => {
      await undoCompletion(lastDone.task, lastDone.nextId).catch(cause => {
        setUndoStack(stack => [...stack, lastDone]);
        throw cause;
      });
      setNotice(`“${lastDone.task.title}” is back`);
    });
  };
  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );
  // Ctrl+Z / Cmd+Z while the undo bar is showing (and you're not typing somewhere)
  const undoNow = useRef(undoLastDone);
  undoNow.current = undoLastDone;
  useEffect(() => {
    if (!hasUndoBar) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      undoNow.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasUndoBar]);

  // Projects, vendors, people, then your own groups, each A–Z; tasks keep the list's order inside; the rest last
  const groups = useMemo(() => {
    const map = new Map<string, TaskGroupView>();
    const mine = new Map((taskGroups || []).map(g => [g._id, g.name]));
    const kindOf = (id: string): GroupKind => {
      const kind = vendorOptions?.find(v => v._id === id)?.kind;
      return kind === 'person' ? 'people' : kind || 'vendor';
    };
    // Your groups show even when empty, so a new group is somewhere to add tasks
    if (!query.trim()) mine.forEach((name, id) => map.set(`g:${id}`, {id, key: `g:${id}`, kind: 'mine', name, tasks: []}));
    visible.forEach(task => {
      const vendorId = vendorIdOf(task);
      const groupId = !vendorId && task.taskGroupId && mine.has(task.taskGroupId) ? task.taskGroupId : null;
      const key = vendorId || (groupId ? `g:${groupId}` : 'none');
      let group = map.get(key);
      if (!group) {
        const known = vendorOf(task);
        group = vendorId
          ? {id: vendorId, key, kind: kindOf(vendorId), name: known?.name || 'Linked', notebookId: known?.categoryId, tasks: []}
          : groupId
            ? {id: groupId, key, kind: 'mine', name: mine.get(groupId)!, tasks: []}
            : {id: '', key, kind: 'none', name: 'No group', tasks: []};
        map.set(key, group);
      }
      group.tasks.push(task);
    });
    return [...map.values()].sort((a, b) => KINDS[a.kind].rank - KINDS[b.kind].rank || a.name.localeCompare(b.name));
  }, [visible, vendorOptions, taskGroups, query]);

  // The rows get functions that never change, so only the rows that change are drawn again
  const handlers = useRef({toggle});
  handlers.current = {toggle};
  const onToggle = useCallback((task: Task) => handlers.current.toggle(task), []);
  const onOpen = useCallback((task: Task) => setPageTaskId(task._id), []);
  const onMenu = useCallback((task: Task, at: Anchor) => setMenu(open => (open && open.at === at ? null : {at, id: task._id})), []);
  const menuTask = menu && tasks.find(task => task._id === menu.id);

  const renderRow = (task: Task) => (
    <TaskRow
      hasDraft={!!drafts[task._id]}
      isBusy={busy.includes(task._id)}
      isMenuOpen={menu?.id === task._id}
      key={task._id}
      onMenu={onMenu}
      onOpen={onOpen}
      onToggle={onToggle}
      task={task}
    />
  );

  const addQuick = (line: string, fields: Partial<Task> = {}, where = bucketLabel) =>
    execute(`quick-${Date.now()}`, async () => setNotice(await addFromLine(line, {bucket: newBucket, ...fields}, where)));
  const startNew = (key = '', fields: Partial<Task> = {}) => {
    setNewDefaults({fields, key});
    setAddingTo(null);
    setSelected('new');
  };
  const closeForm = () => {
    if (selected === 'new') {
      closeSearch();
      setNewDefaults({fields: {}, key: ''});
    }
    setSelected(null);
  };
  const closeSearch = () => {
    setQuery('');
    setIsFinding(false);
  };

  const saveGroupForm = async () => {
    if (!groupForm || isGroupFormOff.current) return;
    // Enter saves and closes the field, which also leaves it: once is enough
    isGroupFormOff.current = true;
    const name = groupForm.name.trim();
    setGroupForm(null);
    if (!name) return;
    const isSaved = await execute('group-form', async () => {
      if (groupForm.id) await taskGroupsApi.rename(groupForm.id, name);
      else await taskGroupsApi.create(name);
      setNotice(groupForm.id ? 'Group renamed' : `Group “${name}” created`);
    });
    if (!isSaved) openGroupForm(groupForm.id, name);
  };
  const openGroupForm = (id: string, name: string) => {
    isGroupFormOff.current = false;
    setGroupForm({id, name});
  };
  const deleteGroup = async (group: TaskGroupView) => {
    const count = group.tasks.length;
    const isSure = await askFirst({
      body: count ? `Its ${count} task${count === 1 ? '' : 's'} will stay, just without a group.` : undefined,
      confirmLabel: 'Delete group',
      danger: true,
      title: `Delete the group “${group.name}”?`,
    });
    if (!isSure) return;
    await execute(`group-${group.id}`, async () => {
      await taskGroupsApi.remove(group.id);
      setNotice('Group deleted');
    });
  };
  const nameField = (label: string) =>
    groupForm && (
      <form
        className={styles.nameForm}
        onSubmit={e => {
          e.preventDefault();
          void saveGroupForm();
        }}>
        <input
          aria-label={label}
          autoFocus
          className={ui.field}
          maxLength={80}
          onBlur={() => void saveGroupForm()}
          onChange={e => setGroupForm({...groupForm, name: e.target.value})}
          onFocus={e => e.target.select()}
          onKeyDown={e => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            isGroupFormOff.current = true;
            setGroupForm(null);
          }}
          placeholder="Group name"
          value={groupForm.name}
        />
      </form>
    );

  const iconButton = (label: string, Icon: typeof Tag, onClick: (e: React.MouseEvent) => void, extra: React.ButtonHTMLAttributes<HTMLButtonElement> & {isSmall?: boolean} = {}) => {
    const {isSmall, ...rest} = extra;
    return (
      <button aria-label={label} className={`${ui.iconBtn} ${isSmall ? ui.small : ''}`} data-tip={label} onClick={onClick} type="button" {...rest}>
        <Icon />
      </button>
    );
  };

  const renderGroups = () => (
    <>
      {groups.map(group => {
        const {Icon, label} = KINDS[group.kind];
        const isFolded = folded.includes(group.key);
        const isRenaming = group.kind === 'mine' && groupForm?.id === group.id;
        return (
          <div className={styles.group} data-kind={group.kind} key={group.key}>
            <div className={styles.groupHead}>
              {isRenaming ? (
                nameField('Group name')
              ) : (
                <>
                  <button
                    aria-expanded={!isFolded}
                    className={styles.groupToggle}
                    onClick={() => setGroupFolds(isFolded ? folded.filter(k => k !== group.key) : [...folded, group.key])}
                    title={label ? `${label}: ${group.name}` : undefined}
                    type="button">
                    <ChevronRight className={styles.chevron} />
                    <Icon />
                    <span>{group.name}</span>
                    <small>{group.tasks.length}</small>
                  </button>
                  <span className={styles.groupTools}>
                    {group.kind === 'mine' && (
                      <>
                        {iconButton(`Rename ${group.name}`, Pencil, () => openGroupForm(group.id, group.name), {isSmall: true})}
                        {iconButton(`Delete ${group.name}`, Trash2, () => void deleteGroup(group), {disabled: busy.includes(`group-${group.id}`), isSmall: true})}
                      </>
                    )}
                    {group.kind !== 'mine' && group.kind !== 'none' && openVendor && iconButton(`Open ${group.name}`, SquareArrowOutUpRight, () => openVendor(group.id, group.notebookId), {isSmall: true})}
                    {iconButton(
                      `Add a task to ${group.name}`,
                      Plus,
                      () => {
                        if (isFolded) setGroupFolds(folded.filter(k => k !== group.key));
                        setAddingTo(addingTo === group.key ? null : group.key);
                      },
                      {isSmall: true},
                    )}
                  </span>
                </>
              )}
            </div>
            {addingTo === group.key && (
              <QuickAdd autoFocus label={`New task in ${group.name}`} onAdd={line => addQuick(line, fieldsOf(group), group.name)} onLeave={() => setAddingTo(null)} onPasted={setCapture} placeholder={`Add to ${group.name}`}>
                {() => iconButton('More options', SlidersHorizontal, () => startNew(group.key, fieldsOf(group)), {isSmall: true})}
              </QuickAdd>
            )}
            {!isFolded && group.tasks.map(renderRow)}
            {!isFolded && !group.tasks.length && addingTo !== group.key && <p className={styles.groupEmpty}>Nothing open here</p>}
          </div>
        );
      })}
      {groupForm && !groupForm.id ? (
        nameField('New group name')
      ) : (
        <button className={styles.newGroup} onClick={() => openGroupForm('', '')} type="button">
          <Plus size={14} /> New group
        </button>
      )}
    </>
  );

  const form =
    selected === 'new' || selectedTask ? (
      <TaskEditor
        defaults={{bucket: newBucket, ...newDefaults.fields}}
        draftKey={`new-${newBucket}${newDefaults.key ? `-${newDefaults.key}` : ''}`}
        key={selected === 'new' ? `new-${newBucket}-${newDefaults.key}` : selected}
        note={note}
        onClose={closeForm}
        task={selectedTask}
      />
    ) : null;

  const search = (
    <div className={`${ui.search} ${styles.search}`}>
      <Search />
      <input
        aria-label="Search tasks"
        autoFocus
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          closeSearch();
        }}
        placeholder="Find a task"
        value={query}
      />
      <button aria-label="Clear task search" onClick={closeSearch} type="button">
        <X />
      </button>
    </div>
  );
  const hasFooterUndo = !hasUndoBar && !!lastDone;

  return (
    <section aria-label="Task sidebar" className={styles.panel} data-editing={!!form}>
      <header className={styles.header}>
        {isFinding ? (
          search
        ) : (
          <>
            <h2>
              Tasks<span>{openCounts.all || ''}</span>
            </h2>
            {iconButton('Find a task', Search, () => setIsFinding(true))}
            {iconButton(isGrouped ? 'Show one list' : 'Group by project or vendor', Layers, toggleGrouped, {'aria-pressed': isGrouped})}
            {iconButton('Open tasks in a larger window', Maximize2, onExpand)}
            {iconButton('Hide tasks', ChevronsRight, onCollapse)}
          </>
        )}
      </header>

      <div aria-label="Task categories" className={styles.tabs} ref={tabs} role="tablist">
        {[...TASK_BUCKETS.map(b => ({key: b.key as BucketTab, label: b.short, title: b.label})), {key: 'all' as BucketTab, label: 'All', title: 'All categories'}].map(tab => (
          <button aria-selected={bucket === tab.key} key={tab.key} onClick={() => chooseBucket(tab.key)} role="tab" title={tab.title} type="button">
            {tab.label}
            {(openCounts[tab.key] || 0) > 0 && <span>{openCounts[tab.key]}</span>}
          </button>
        ))}
      </div>

      {!form && (
        <QuickAdd label="Quick add task" onAdd={addQuick} onPasted={setCapture} placeholder={`Add to ${bucketLabel}, or paste an email`}>
          {() => (
            <>
              {iconButton('Create a task from pasted email or notes with AI', Sparkles, () => setCapture({}))}
              {iconButton('Assign work to someone', Send, () => setIsAssigning(true))}
              {iconButton(`New ${bucketLabel} task, with all its details`, SlidersHorizontal, () => startNew())}
            </>
          )}
        </QuickAdd>
      )}

      {(error || actionError) && (
        <div className={styles.error} role="alert">
          {error || actionError}
          {error && (
            <button onClick={() => void refresh()} type="button">
              Try again
            </button>
          )}
        </div>
      )}

      <div className={styles.list}>
        {form ? (
          <div className={styles.editing}>
            <button className={styles.back} onClick={() => setSelected(null)} type="button">
              <ArrowLeft size={14} />
              Back to list
            </button>
            {form}
          </div>
        ) : loading && !tasks.length ? (
          <RowBones />
        ) : (
          <>
            {!visible.length && !(isGrouped && groups.length) && (
              <div className={styles.empty}>
                <strong>{query ? 'No matches' : 'No open tasks'}</strong>
                <p>{query ? 'Try another word from the title or a tag.' : `Type above to add one to ${bucketLabel}.`}</p>
              </div>
            )}
            {isGrouped ? renderGroups() : visible.map(renderRow)}
          </>
        )}
      </div>

      {hasUndoBar && lastDone && (
        <div className={styles.undo} role="status">
          <Check size={14} />
          <span>Completed “{lastDone.task.title}”</span>
          <button onClick={undoLastDone} type="button">
            <Undo2 size={14} />
            Undo
          </button>
          <button aria-label="Hide" onClick={() => setHasUndoBar(false)} type="button">
            <X size={14} />
          </button>
        </div>
      )}
      {/* Only there when it has something to say */}
      <footer className={styles.footer} data-quiet={!notice && !hasFooterUndo}>
        <span role="status">{notice}</span>
        {hasFooterUndo && (
          <button onClick={undoLastDone} title={`Bring back “${lastDone.task.title}”`} type="button">
            <Undo2 size={13} />
            Undo last completed
          </button>
        )}
      </footer>

      {menu && menuTask && <TaskQuickMenu anchor={menu.at} onClose={() => setMenu(null)} onNotice={setNotice} task={menuTask} />}
      {isAssigning && <AssignWorkWindow onClose={() => setIsAssigning(false)} />}
      {pageTaskId && <TaskPageWindow note={note} onClose={() => setPageTaskId(null)} taskId={pageTaskId} />}
      {capture && (
        <CaptureModal
          defaults={{bucket: newBucket}}
          onClose={() => setCapture(null)}
          onCreated={task => {
            setCapture(null);
            closeSearch();
            setSelected(task._id);
            setNotice(`AI task added to ${bucketLabel}`);
          }}
          seed={capture}
        />
      )}
    </section>
  );
}
