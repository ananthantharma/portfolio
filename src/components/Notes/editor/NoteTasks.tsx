'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one button; its panel is open now and then */
import {Check, Link2, ListTodo, Plus, Search, SlidersHorizontal, Unlink} from 'lucide-react';
import dynamic from 'next/dynamic';
import React, {useMemo, useState} from 'react';

import {api} from '../../Tasks/api';
import {saveTaskChanges} from '../../Tasks/taskActions';
import {useTaskCollection} from '../../Tasks/TaskProvider';
import {formatDue, isLinkedTo, parseQuickLine, smartCompare, statusOf, Task, TaskVendor, vendorIdOf} from '../../Tasks/types';
import {Popover} from '../shell/Menu';
import {dueText} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './note.module.css';

const NewTaskWindow = dynamic(() => import('../../Tasks/TaskPage').then(m => m.NewTaskWindow), {ssr: false});

export const noteIdOf = (task: Task) => (typeof task.sourcePageId === 'object' ? task.sourcePageId?._id : task.sourcePageId) || null;
const noteNameOf = (task: Task) => (typeof task.sourcePageId === 'object' && task.sourcePageId?.title) || 'another note';
const at5 = (day: string) => new Date(`${day}T17:00:00`).toISOString();

interface Props {
  /** The open tab, saved first if it is new, so a to-do can point at it */
  getTab: () => Promise<{id?: string; name: string}>;
  pageId: string;
  pageTitle: string;
  /** New to-dos and linked tasks of a vendor's or project's note belong to it as well */
  vendor?: TaskVendor | null;
}

/** The note's to-dos: add one, tick one off, or link a task that is already there. */
const NoteTasks = React.memo(function NoteTasks({getTab, pageId, pageTitle, vendor}: Props) {
  const {busy, run, tasks} = useTaskCollection();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState('');
  const [error, setError] = useState('');
  /** null: the list of this note; a text: looking for a task to link */
  const [query, setQuery] = useState<string | null>(null);
  const [full, setFull] = useState<Partial<Task> | null>(null);

  const live = useMemo(() => tasks.filter(task => !task.isTemplate && !task.isArchived), [tasks]);
  const linked = useMemo(() => live.filter(task => noteIdOf(task) === pageId).sort((a, b) => Number(statusOf(a) === 'done') - Number(statusOf(b) === 'done') || smartCompare(a, b)), [live, pageId]);
  const count = linked.filter(task => statusOf(task) !== 'done').length;
  const found = useMemo(() => {
    if (query === null) return [];
    const words = query.trim().toLowerCase();
    const isTheirs = (task: Task) => (vendor && isLinkedTo(task, vendor._id) ? 0 : 1);
    return live
      .filter(task => noteIdOf(task) !== pageId && statusOf(task) !== 'done' && `${task.title} ${task.category || ''} ${(task.tags || []).join(' ')}`.toLowerCase().includes(words))
      .sort((a, b) => isTheirs(a) - isTheirs(b) || smartCompare(a, b))
      .slice(0, 60);
  }, [live, pageId, query, vendor]);

  const close = () => {
    setAnchor(null);
    setQuery(null);
    setError('');
  };
  const act = async (key: string, action: () => Promise<unknown>) => {
    setError('');
    try {
      await run(key, action);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      return false;
    }
  };
  const place = async () => {
    const tab = await getTab();
    return {sourcePageId: pageId, tabId: tab.id, tabName: tab.name, ...(vendor ? {vendorSectionId: vendor._id} : {})};
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const typed = title.trim();
    if (!typed || busy.includes('note-todo')) return;
    const parsed = parseQuickLine(typed);
    const isAdded = await act('note-todo', async () =>
      api.create({
        ...(await place()),
        dueDate: day ? at5(day) : parsed.dueDate,
        priority: parsed.priority,
        status: 'todo',
        title: parsed.title || typed,
        ...(parsed.tags.length ? {tags: parsed.tags} : {}),
      }),
    );
    if (!isAdded) return;
    setTitle('');
    setDay('');
  };
  const link = (task: Task) =>
    act(task._id, () => api.update(task._id, {sourcePageId: pageId, ...(vendor && !vendorIdOf(task) ? {vendorSectionId: vendor._id} : {})})).then(isLinked => isLinked && setQuery(null));

  return (
    <>
      <button
        aria-expanded={!!anchor}
        aria-haspopup="dialog"
        aria-label={`Tasks for this note${count ? `, ${count} open` : ''}`}
        className={`${ui.btn} ${styles.tool}`}
        data-tip={anchor ? undefined : 'To-dos of this note'}
        onClick={e => (anchor ? close() : setAnchor(e.currentTarget))}
        type="button">
        <ListTodo />
        <span>Tasks</span>
        {count > 0 && <b>{count}</b>}
      </button>
      {anchor && (
        <Popover align="end" anchor={anchor} label="Tasks for this note" onClose={close} width={348}>
          <div className={styles.tasks}>
            {query === null ? (
              <>
                <form onSubmit={e => void add(e)}>
                  <input aria-label="New to-do" autoComplete="off" autoFocus className={ui.field} onChange={e => setTitle(e.target.value)} placeholder="Add a to-do, like “Call Sam friday”" type="text" value={title} />
                  <label className={styles.day} data-set={!!day} data-tip={day ? undefined : 'Due date'}>
                    <span>{day ? dueText(at5(day)).text : 'Date'}</span>
                    <input aria-label="Due date" onChange={e => setDay(e.target.value)} onClick={e => e.currentTarget.showPicker?.()} type="date" value={day} />
                  </label>
                  <button aria-label="Add the to-do" className={`${ui.iconBtn} ${styles.addTask}`} disabled={!title.trim() || busy.includes('note-todo')} type="submit">
                    <Plus />
                  </button>
                </form>
                {linked.length ? (
                  <ul>
                    {linked.map(task => {
                      const isDone = statusOf(task) === 'done';
                      const due = dueText(task.dueDate);
                      return (
                        <li data-done={isDone} key={task._id}>
                          <button
                            aria-checked={isDone}
                            aria-label={task.title}
                            className={styles.tick}
                            disabled={busy.includes(task._id)}
                            onClick={() => void act(task._id, () => saveTaskChanges(task, {status: isDone ? 'todo' : 'done'}))}
                            role="checkbox"
                            type="button">
                            {isDone && <Check />}
                          </button>
                          <span title={task.title}>{task.title}</span>
                          {task.tabName && !isDone && <small>{task.tabName}</small>}
                          {task.dueDate && !isDone && <small data-late={due.late}>{due.text}</small>}
                          <button aria-label={`Unlink ${task.title}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Unlink from this note. The task stays." disabled={busy.includes(task._id)} onClick={() => void act(task._id, () => api.update(task._id, {sourcePageId: null}))} type="button">
                            <Unlink />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p>No to-dos in this note yet. Add one above, or link a task you already have.</p>
                )}
                <footer>
                  <button className={ui.btn} onClick={() => setQuery('')} type="button">
                    <Link2 />
                    Link existing
                  </button>
                  <button
                    className={ui.btn}
                    onClick={() => {
                      void place().then(({vendorSectionId, ...where}) => {
                        setFull({...where, ...(vendorSectionId && vendor ? {vendorSectionId: vendor} : {}), ...(title.trim() ? {title: title.trim()} : {}), ...(day ? {dueDate: at5(day)} : {})} as Partial<Task>);
                        close();
                      });
                    }}
                    type="button">
                    <SlidersHorizontal />
                    More options
                  </button>
                </footer>
              </>
            ) : (
              <>
                <label className={ui.search}>
                  <Search />
                  <input
                    aria-label="Find a task to link"
                    autoFocus
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && found.length) void link(found[0]);
                    }}
                    placeholder="Find an open task"
                    type="search"
                    value={query}
                  />
                </label>
                <div className={styles.found}>
                  {found.map(task => (
                    <button disabled={busy.includes(task._id)} key={task._id} onClick={() => void link(task)} type="button">
                      <span>{task.title}</span>
                      <small>
                        {[task.dueDate && formatDue(task.dueDate), noteIdOf(task) && `Moves from ${noteNameOf(task)}`, vendor && isLinkedTo(task, vendor._id) && `On ${vendor.name}`].filter(Boolean).join(' · ')}
                      </small>
                    </button>
                  ))}
                  {!found.length && <p>{query ? 'No open task matches.' : 'Every open task is linked here already.'}</p>}
                </div>
                <footer>
                  <button className={ui.btn} onClick={() => setQuery(null)} type="button">
                    ← Back
                  </button>
                </footer>
              </>
            )}
            {error && (
              <p className={styles.problem} role="alert">
                {error}
              </p>
            )}
          </div>
        </Popover>
      )}
      {full && <NewTaskWindow defaults={full} draftKey={`note-${pageId}`} note={{id: pageId, title: pageTitle}} onClose={() => setFull(null)} onCreated={() => setTitle('')} />}
    </>
  );
});
export default NoteTasks;
