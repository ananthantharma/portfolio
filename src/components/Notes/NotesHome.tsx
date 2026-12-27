'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, drawn while home is open */
import {BookOpenIcon, DocumentPlusIcon, DocumentTextIcon, LightBulbIcon, PlusIcon} from '@heroicons/react/24/outline';
import axios from 'axios';
import dynamic from 'next/dynamic';
import React, {useMemo, useState} from 'react';

import {NOWHERE, Place, placeToHash} from '@/lib/notes/place';
import type {INoteCategory} from '@/models/NoteCategory';

import {DueDot, useNoteStats, useOpenTasks} from './openTasks';
import styles from './pages.module.css';
import type {RecentPage} from './recents';
import {notify} from './shell/feedback';
import {Tile} from './shell/ItemIcon';
import {dueText, timeAgo} from './shell/time';
import type {ToolId} from './shell/tools';
import ui from './shell/ui.module.css';
import type {NotesActions} from './useNotes';

const TaskPageWindow = dynamic(() => import('../Tasks/TaskPage'), {ssr: false});

/** Follow a row's link inside the page; new tabs stay with the browser. */
export const followLink = (event: React.MouseEvent, go: () => void) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go();
};

/** One line to park a thought: Enter, done. */
function RememberField({onOpenTool}: {onOpenTool: (id: ToolId) => void}) {
  const [text, setText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const thought = text.trim();
    if (!thought || isSaving) return;
    setIsSaving(true);
    try {
      await axios.post('/api/remember', {text: thought});
      setText('');
      notify('Saved to Remember', {action: {label: 'Open', run: () => onOpenTool('remember')}});
    } catch {
      notify('That couldn’t be saved. Try again.', {tone: 'error'});
    } finally {
      setIsSaving(false);
    }
  };
  return (
    <form className={styles.remember} onSubmit={save}>
      <LightBulbIcon />
      <input aria-label="Remember something" autoComplete="off" maxLength={20000} onChange={e => setText(e.target.value)} placeholder="Remember something…" type="text" value={text} />
      {text.trim() && (
        <button className={`${ui.btn} ${ui.primary}`} disabled={isSaving} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      )}
    </form>
  );
}

/** Open tasks that are late or due within a week. */
function DueTasks({onShowTasks}: {onShowTasks: () => void}) {
  const open = useOpenTasks();
  const [taskId, setTaskId] = useState<string | null>(null);
  const due = useMemo(() => {
    const soon = Date.now() + 7 * 86_400_000;
    return open
      .filter(task => task.dueDate && new Date(task.dueDate).getTime() < soon)
      .sort((a, b) => new Date(a.dueDate || 0).getTime() - new Date(b.dueDate || 0).getTime());
  }, [open]);
  if (!due.length && !taskId) return null;
  return (
    <section aria-label="Due soon" className={styles.block}>
      <header>
        <h2>
          Due soon <small>{due.length}</small>
        </h2>
        <button className={ui.btn} onClick={onShowTasks} type="button">
          All tasks
        </button>
      </header>
      <ul className={styles.rows}>
        {due.slice(0, 6).map(task => {
          const {late, text} = dueText(task.dueDate);
          return (
            <li key={task._id}>
              <button className={styles.row} onClick={() => setTaskId(task._id)} style={{width: '100%', textAlign: 'left'}} type="button">
                <strong>{task.title}</strong>
                <span className={styles.where} />
                <span className={styles.when} data-late={late}>
                  {text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {taskId && <TaskPageWindow onClose={() => setTaskId(null)} taskId={taskId} />}
    </section>
  );
}

function OpenTaskWords() {
  const count = useOpenTasks().length;
  return count ? <> · {count === 1 ? '1 open task' : `${count} open tasks`}</> : null;
}

/** What you see before anything is open: capture, carry on, or pick a notebook. */
const NotesHome = React.memo(function NotesHome({
  actions,
  areTasksShown,
  categories,
  hasFailed,
  onNewNotebook,
  onOpenTool,
  recents,
}: {
  actions: NotesActions;
  /** The tasks panel is beside this page, so due tasks needn't be repeated here */
  areTasksShown: boolean;
  categories?: INoteCategory[];
  hasFailed?: boolean;
  onNewNotebook: (event: React.MouseEvent) => void;
  onOpenTool: (id: ToolId) => void;
  recents: RecentPage[];
}) {
  const stats = useNoteStats().categories;
  const today = new Date().toLocaleDateString('en-US', {day: 'numeric', month: 'long', weekday: 'long'});
  const isNew = categories && !categories.length;
  const link = (place: Place) => ({href: placeToHash(place), onClick: (e: React.MouseEvent) => followLink(e, () => actions.go(place))});
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1>{today}</h1>
          <p>
            {categories ? (categories.length === 1 ? '1 notebook' : `${categories.length} notebooks`) : 'Opening your notebooks'}
            <OpenTaskWords />
          </p>
        </div>
      </header>
      <RememberField onOpenTool={onOpenTool} />

      {isNew ? (
        <div className={styles.empty}>
          <p>Notes live in notebooks: one for work, one for home, one per vendor or project. Inside a notebook, sections group related pages.</p>
          <div className={styles.actions}>
            <button className={`${ui.btn} ${ui.primary}`} onClick={onNewNotebook} type="button">
              <BookOpenIcon />
              Make a notebook
            </button>
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => void actions.quickNote()} type="button">
              <DocumentPlusIcon />
              Just write a note
            </button>
          </div>
        </div>
      ) : (
        <>
          <section aria-label="Recently opened" className={styles.block}>
            <header>
              <h2>Recently opened</h2>
            </header>
            {recents.length ? (
              <ul className={styles.rows}>
                {recents.slice(0, 6).map(page => (
                  <li key={page.id}>
                    <a className={styles.row} data-page-id={page.id} {...link({categoryId: page.categoryId, pageId: page.id, sectionId: page.sectionId || null})}>
                      <DocumentTextIcon />
                      <strong>{page.title}</strong>
                      <span className={styles.where}>{[page.categoryName, page.sectionName].filter(Boolean).join(' › ')}</span>
                      <span className={styles.when}>{timeAgo(page.timestamp)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={styles.empty}>
                <p>Notes you open show up here, so you can carry on where you stopped.</p>
                <div className={styles.actions}>
                  <button className={`${ui.btn} ${ui.outline}`} onClick={() => void actions.quickNote()} type="button">
                    <DocumentPlusIcon />
                    Quick note
                  </button>
                </div>
              </div>
            )}
          </section>
          {!areTasksShown && <DueTasks onShowTasks={actions.showTasks} />}
          <section aria-label="All notebooks" className={styles.block}>
            <header>
              <h2>Notebooks</h2>
              <button className={ui.btn} onClick={onNewNotebook} type="button">
                <PlusIcon />
                New
              </button>
            </header>
            {categories ? (
              <ul className={styles.columns}>
                {categories.map(notebook => (
                  <li key={String(notebook._id)}>
                    <a className={styles.row} {...link({...NOWHERE, categoryId: String(notebook._id)})}>
                      <Tile item={notebook} size={24} />
                      <strong>{notebook.name}</strong>
                      <DueDot stat={stats[String(notebook._id)]} />
                    </a>
                  </li>
                ))}
              </ul>
            ) : hasFailed ? (
              <div className={styles.empty}>
                <p>Your notebooks couldn’t be loaded.</p>
                <div className={styles.actions}>
                  <button className={`${ui.btn} ${ui.outline}`} onClick={() => actions.retry('categories')} type="button">
                    Try again
                  </button>
                </div>
              </div>
            ) : (
              <div aria-label="Loading" className={styles.bones} role="status">
                <span style={{width: '70%'}} />
                <span style={{width: '55%'}} />
                <span style={{width: '63%'}} />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
});

export default NotesHome;
