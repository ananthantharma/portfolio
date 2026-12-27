'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the lines are memoized */
import {ListTodo, Plus, Unlink} from 'lucide-react';
import React, {useCallback, useMemo, useState} from 'react';

import {api} from '../../Tasks/api';
import type {CaptureSeed} from '../../Tasks/CaptureModal';
import QuickAdd from '../../Tasks/QuickAdd';
import {addFromLine} from '../../Tasks/taskActions';
import {isAssignedTo, useTaskGroups, useVendorOptions} from '../../Tasks/TaskExtras';
import {useTaskCollection} from '../../Tasks/TaskProvider';
import TaskQuickMenu from '../../Tasks/TaskQuickMenu';
import {completedTime, extraLinksOf, formatDue, isLinkedTo, smartCompare, statusOf, Task, TaskAssignee, TaskVendor, vendorIdOf, vendorOf} from '../../Tasks/types';
import {useTicking} from '../../Tasks/useTicking';
import {namesFrom} from '../../Tasks/view/model';
import TaskLine from '../../Tasks/view/TaskLine';
import view from '../../Tasks/view/view.module.css';
import {notify} from '../shell/feedback';
import lazyPart from '../shell/lazyPart';
import type {Anchor} from '../shell/Menu';
import Picker from '../shell/Picker';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './page.module.css';
import {Bones, ListBar, useFold} from './parts';
import {focusedOn} from './usePart';

// Loaded when first opened: most visits only read and tick
const CaptureModal = lazyPart(() => import('../../Tasks/CaptureModal'));
const NewTaskWindow = lazyPart(() => import('../../Tasks/TaskPage').then(m => m.NewTaskWindow));
const TaskPageWindow = lazyPart(() => import('../../Tasks/TaskPage'));

interface Props {
  /** The tasks given to this person, instead of the ones that belong to the page */
  assignee?: TaskAssignee & {staffId: string};
  /** Several lists on one tab: each can be put away */
  canFold?: boolean;
  /** Asked for from somewhere else */
  focusId?: string;
  /** Tasks that are in a list above this one too */
  isAbove?: (task: Task) => boolean;
  title?: string;
  vendor: TaskVendor;
}

/** The tasks of a vendor, project or person: add, tick off, open, and link the ones there already are. */
export default function PageTasks({assignee, canFold, focusId, isAbove, title = 'Tasks', vendor}: Props) {
  const {busy, drafts, loadOlderDone, loading, olderDone, tasks} = useTaskCollection();
  const {execute, toggle} = useTicking();
  const links = useVendorOptions();
  const groups = useTaskGroups();
  const names = useMemo(() => namesFrom(links, groups), [groups, links]);
  const isTouch = useMedia('(pointer: coarse)');
  const [openChecklists, setOpenChecklists] = useState<string[]>([]);
  const [menu, setMenu] = useState<{at: Anchor; id: string} | null>(null);
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [seed, setSeed] = useState<CaptureSeed | null>(null);

  const who = assignee?.name.trim().split(/\s+/)[0] || vendor.name;
  /** What makes a task one of these */
  const tie = assignee ? {assignedTo: {email: assignee.email || '', name: assignee.name, staffId: assignee.staffId}} : {vendorSectionId: vendor};
  const {here, others} = useMemo(() => {
    const live = tasks.filter(t => !t.isTemplate && !t.isArchived);
    const isHere = (t: Task) => (assignee ? isAssignedTo(t, {_id: assignee.staffId, name: assignee.name}) : isLinkedTo(t, vendor._id));
    return {here: live.filter(isHere), others: live.filter(t => !isHere(t) && statusOf(t) !== 'done').sort(smartCompare)};
  }, [assignee, tasks, vendor._id]);
  const open = here.filter(t => statusOf(t) !== 'done').sort(smartCompare);
  const done = here.filter(t => statusOf(t) === 'done').sort((a, b) => completedTime(b) - completedTime(a));
  const asked = focusedOn('task', focusId);
  const fold = useFold(assignee ? 'VENDOR_CARD_COLLAPSED_assigned' : 'VENDOR_CARD_COLLAPSED_tasks', !!asked && here.some(t => t._id === asked));
  const [part, setPart] = useState<'done' | 'open'>(() => (done.some(t => t._id === asked) ? 'done' : 'open'));
  const shown = part === 'done' ? done : open;

  const add = useCallback(
    (line: string) => {
      const fields = assignee ? {assignedTo: {email: assignee.email || '', name: assignee.name, staffId: assignee.staffId}} : {vendorSectionId: vendor._id};
      setPart('open');
      return execute(`quick-${Date.now()}`, async () => notify(await addFromLine(line, fields as Partial<Task>, assignee ? `${who}’s tasks` : who)));
    },
    [assignee, execute, vendor._id, who],
  );
  /** Something that belongs elsewhere already keeps that: this page is added to it. */
  const link = (id: string) => {
    setPicker(null);
    const task = others.find(t => t._id === id);
    if (!task) return;
    const isFree = !vendorIdOf(task);
    setPart('open');
    void execute(id, () => api.change(task, assignee ? tie : isFree ? {vendorSectionId: vendor._id} : {alsoLinkedTo: [...extraLinksOf(task).map(v => v._id), vendor._id]}));
  };
  const unlink = (task: Task) => {
    const extras = extraLinksOf(task).map(v => v._id);
    const before = assignee ? {assignedTo: task.assignedTo} : {alsoLinkedTo: extras, vendorSectionId: vendorIdOf(task)};
    // Without its main page, the next one becomes that
    const patch = assignee
      ? {assignedTo: null}
      : vendorIdOf(task) === vendor._id
        ? {alsoLinkedTo: extras.slice(1), vendorSectionId: extras[0] || null}
        : {alsoLinkedTo: extras.filter(id => id !== vendor._id)};
    void execute(task._id, async () => {
      const now = await api.change(task, patch);
      notify(assignee ? `No longer assigned to ${who}` : `Unlinked from ${vendor.name}`, {action: {label: 'Undo', run: () => void execute(task._id, () => api.change(now, before))}});
    });
  };

  // These never change, so a line is only drawn again when its task does
  const onMenu = useCallback((task: Task, at: Anchor) => setMenu(now => (now && now.at === at ? null : {at, id: task._id})), []);
  const onOpen = useCallback((task: Task) => setOpened(task._id), []);
  const onChecklist = useCallback((id: string) => setOpenChecklists(now => (now.includes(id) ? now.filter(x => x !== id) : [...now, id])), []);
  const menuTask = menu && here.find(t => t._id === menu.id);

  return (
    <section aria-label={title} className={styles.part}>
      <ListBar count={canFold ? open.length : undefined} fold={canFold ? fold : undefined} title={title}>
        <Segments
          label="Open or done"
          onChange={setPart}
          options={[
            {id: 'open', label: 'Open'},
            {count: done.length, id: 'done', label: 'Done'},
          ]}
          value={part}
        />
        <button aria-expanded={!!picker} aria-haspopup="dialog" className={`${ui.btn} ${ui.outline}`} onClick={e => setPicker(picker ? null : e.currentTarget)} type="button">
          <ListTodo /> {assignee ? 'Assign a task' : 'Link a task'}
        </button>
        <button className={`${ui.btn} ${ui.primary}`} onClick={() => setIsNew(true)} type="button">
          <Plus /> New task
        </button>
      </ListBar>
      {!(canFold && fold.isFolded) && (
        <>
          {part === 'open' && (
            <QuickAdd label={assignee ? `Give ${who} a task` : `Add a task to ${who}`} onAdd={add} onPasted={setSeed} placeholder={assignee ? `Give ${who} a task` : `Add a task to ${who}`} />
          )}
          {loading && !tasks.length ? (
            <Bones label="Loading tasks" />
          ) : !shown.length ? (
            <p className={styles.empty}>
              {part === 'done'
                ? assignee
                  ? `Work ${who} has finished will show up here.`
                  : `Finished tasks for ${who} will show up here.`
                : assignee
                  ? `Nothing assigned to ${who} right now. Write a task above, or assign one you already have.`
                  : `No open tasks for ${who}. Write one above, or link one you already have.`}
            </p>
          ) : (
            <div className={`${view.column} ${styles.tasks}`}>
              {shown.map(task => (
                <TaskLine
                  hasDraft={!!drafts[task._id]}
                  id={isAbove?.(task) ? undefined : `task-${task._id}`}
                  isBusy={busy.includes(task._id)}
                  isChecklistOpen={openChecklists.includes(task._id)}
                  isMenuOpen={menu?.id === task._id}
                  isTouch={isTouch}
                  key={task._id}
                  names={names}
                  onChecklist={onChecklist}
                  onMenu={onMenu}
                  onOpen={onOpen}
                  onToggle={toggle}
                  showsCategory={false}
                  showsPerson={!assignee}
                  showsPlace={!!assignee || vendorIdOf(task) !== vendor._id}
                  showsStatus
                  task={task}
                />
              ))}
            </div>
          )}
          {part === 'done' && !olderDone.loaded && olderDone.hidden > 0 && (
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => void execute('older-done', loadOlderDone)} type="button">
              Show older ones too
            </button>
          )}
        </>
      )}
      {picker && (
        <Picker
          align="end"
          anchor={picker}
          choices={others.map(t => ({
            detail: [t.dueDate && formatDue(t.dueDate), assignee ? t.assignedTo?.name && `Now with ${t.assignedTo.name}` : vendorOf(t)?.name && `Also on ${vendorOf(t)?.name}`].filter(Boolean).join(' · ') || 'No date',
            id: t._id,
            label: t.title,
            words: `${t.category || ''} ${(t.tags || []).join(' ')}`,
          }))}
          empty={assignee ? `Every open task is already assigned to ${who}.` : 'Every open task is already linked here.'}
          label={assignee ? 'Assign a task' : 'Link a task'}
          onClose={() => setPicker(null)}
          onPick={link}
          placeholder="Search your open tasks"
        />
      )}
      {menu && menuTask && (
        <TaskQuickMenu
          anchor={menu.at}
          extra={{Icon: Unlink, label: assignee ? `Take back from ${who}` : `Unlink from ${vendor.name}`, onSelect: () => unlink(menuTask)}}
          onClose={() => setMenu(null)}
          task={menuTask}
        />
      )}
      {opened && <TaskPageWindow onClose={() => setOpened(null)} taskId={opened} />}
      {isNew && <NewTaskWindow defaults={tie as Partial<Task>} draftKey={`${assignee ? 'assigned' : 'vendor'}-new-${vendor._id}`} onClose={() => setIsNew(false)} />}
      {seed && (
        <CaptureModal
          defaults={assignee ? tie : {vendorSectionId: vendor._id}}
          onClose={() => setSeed(null)}
          onCreated={task => {
            setSeed(null);
            setPart('open');
            setOpened(task._id);
          }}
          seed={seed}
        />
      )}
    </section>
  );
}
