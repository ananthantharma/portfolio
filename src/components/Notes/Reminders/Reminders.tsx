'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open; its lines and cards are memoized */
import {AlarmClock, LayoutList, MailPlus, Plus, Search, SlidersHorizontal, SquareKanban, Star, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import type {Task} from '../../Tasks/types';
import {notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import type {Anchor} from '../shell/Menu';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {CloseButton, type FrameControls, MaxButton, useBeforeClose, useIsOnTop} from '../shell/Window';
import {useMedia} from '../useMedia';
import Board from './Board';
import {type Draft, draftOf, fieldsOf, newDraft} from './draft';
import EmailPane from './EmailPane';
import {create} from './files';
import {itemsIn} from './keys';
import List from './List';
import {useMenus} from './menus';
import {type Group, grouped, isDone, lastDone, type Line, matches, noteOf, type NoteRef, priorityOf, sorted, tabOf} from './model';
import {Empty, Failed, Loading} from './notices';
import QuickLine, {NOTHING_TYPED, read, type Typed} from './QuickLine';
import ReminderForm, {filesOf, type FormHandle} from './ReminderForm';
import styles from './Reminders.module.css';
import type {Reminders as All} from './useReminders';
import {useView} from './useView';
import ViewOptions, {Filters} from './ViewOptions';

type Tab = 'done' | 'open';
type Pane = {files?: File[]; from?: 'email' | 'line'; key: number; start: Draft; task?: Task; what: 'form'} | {what: 'email'};
interface Props {
  email: string;
  frame: FrameControls;
  onEmail: (text: string) => void;
  onNavigate: (note: NoteRef, tab?: string) => void;
  onTyped: (typed: Typed) => void;
  reminders: All;
  typed: Typed;
}
const NO_TASKS: Task[] = [];
const NO_FILTERS = {category: '', onlyStarred: false, priority: '' as const};
let forms = 0;

/** What is in the window: the line to add one, the list or the board, and a pane with the form beside it. */
export default function Reminders({email, frame, onEmail, onNavigate, onTyped, reminders, typed}: Props) {
  const {actions, error, items, load, older, showOlder, starred, unfolded, waiting} = reminders;
  const [view, setView] = useView();
  const [tab, setTab] = useState<Tab>('open');
  const [query, setQuery] = useState('');
  const [pane, setPane] = useState<Pane | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const isPhone = useMedia('(max-width: 760px)');
  const isCoarse = useMedia('(pointer: coarse)');
  const isTouch = isPhone || isCoarse;
  const isOnTop = useIsOnTop();
  const search = useRef<HTMLInputElement>(null);
  const quick = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const form = useRef<FormHandle>(null);
  /** The one the keyboard goes back to once the pane is gone */
  const last = useRef<string | null>(null);
  useBeforeClose(async () => pane?.what !== 'form' || !!(await form.current?.leave()));

  // ─── What there is, and what of it is shown ────────────────────────────────
  const all = items || NO_TASKS;
  const layout = tab === 'done' ? 'done' : view.layout || (isPhone ? 'list' : 'board');
  const inTab = useMemo(() => all.filter(task => isDone(task) === (tab === 'done')), [all, tab]);
  const passes = useMemo(() => {
    const [words, stars] = [query.toLowerCase().split(/\s+/).filter(Boolean), new Set(starred)];
    const {category, onlyStarred, priority} = view;
    return (task: Task) =>
      (!priority || priorityOf(task.priority) === priority) && (!category || (category === '-' ? !task.category : task.category === category)) && (!onlyStarred || stars.has(task._id)) && matches(task, words);
  }, [query, starred, view]);
  const shown = useMemo(() => inTab.filter(passes), [inTab, passes]);
  const groups = useMemo<Group[]>(
    () => (tab === 'done' ? [{key: 'done', label: '', list: [...shown].sort(lastDone)}] : grouped(sorted(shown, view.sort, view.isTurned), view.group, view.sort, view.isTurned)),
    [shown, tab, view.group, view.isTurned, view.sort],
  );
  const isFiltered = !!view.priority || !!view.category || view.onlyStarred;
  const showAll = () => {
    setView(NO_FILTERS);
    setQuery('');
  };

  // ─── What can be done ──────────────────────────────────────────────────────
  /** Opens something else in the pane, once a form that is being filled in agrees to go. */
  const go = async (next: Pane | null) => {
    if (pane?.what === 'form' && !(await form.current?.leave())) return false;
    setPane(next);
    return true;
  };
  const openForm = (with_: Omit<Extract<Pane, {what: 'form'}>, 'key' | 'what'>) => go({...with_, key: (forms += 1), what: 'form'});
  const edit = (task: Task) => {
    if (pane?.what === 'form' && pane.task?._id === task._id) return;
    last.current = task._id;
    void openForm({start: draftOf(task), task});
  };
  const add = (files?: File[]) => {
    last.current = null;
    void openForm({files, start: newDraft()});
  };
  const addFromLine = () => {
    last.current = null;
    const {day, priority, title} = read(typed);
    void openForm({from: 'line', start: newDraft({day, priority, title})});
  };
  /** A new one must be seen, or it seems lost. */
  const welcome = (made: Task) => {
    setTab('open');
    if (!passes(made)) notify(`Added “${made.title}”. What you search or filter hides it.`, {action: {label: 'Show all', run: showAll}});
  };
  const onSaved = (task: Task) => {
    if (pane?.what !== 'form') return;
    if (!pane.task) {
      last.current = task._id;
      if (pane.from === 'line') onTyped(NOTHING_TYPED);
      if (pane.from === 'email') onEmail('');
      welcome(task);
    }
    setPane(null);
  };
  const remove = (task: Task) => {
    if (pane?.what === 'form' && pane.task?._id === task._id) setPane(null);
    actions.remove(task);
  };
  const openNote = async (task: Task) => {
    const note = noteOf(task);
    if (note && (await frame.close())) onNavigate(note, tabOf(task));
  };
  const {menu, on} = useMenus({actions: {...actions, remove}, edit, isTouch, openNote: task => void openNote(task), starred, waiting});

  // ─── Keys ──────────────────────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    const at = e.target instanceof Element ? e.target : null;
    if (e.defaultPrevented || !isOnTop() || at?.closest('dialog, [data-n-pop]')) return;
    const isIn = isTyping(at);
    const item = at?.closest('[data-id]')?.querySelector<HTMLElement>('[data-row], [data-card]');
    if (e.key === 'Escape') {
      if (at === quick.current) list.current?.focus({preventScroll: true});
      else if (isIn && item) item.focus({preventScroll: true});
      else if (pane?.what === 'form') void form.current?.leave();
      else if (pane) setPane(null);
      else if (query) setQuery('');
      else return;
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !item && (!isIn || at === search.current) && !at?.closest('form, [role="radiogroup"], [role="separator"]')) itemsIn(list.current)[0]?.focus();
    else if (isIn || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === '/') search.current?.focus();
    else if (e.key.toLowerCase() === 'n') quick.current?.focus();
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  // When the pane that had the keyboard is gone, it goes back to the line it came from
  useEffect(() => {
    if (pane || document.activeElement !== document.body) return;
    const item = list.current?.querySelector<HTMLElement>(`[data-id="${last.current}"] :is([data-row], [data-card])`);
    (item || list.current)?.focus({preventScroll: true});
  }, [pane]);

  const pressStar = () => setView({onlyStarred: !view.onlyStarred});
  const nothing = !!items && !shown.length;
  const current = pane?.what === 'form' ? pane.task?._id : undefined;
  return (
    <div
      className={styles.window}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={e => {
        const files = filesOf(e.dataTransfer);
        if (!files.length) return;
        e.preventDefault();
        if (pane?.what === 'form') form.current?.addFiles(files);
        else add(files);
      }}>
      <header className={`${lib.head} ${styles.head}`}>
        <div>
          <h2>
            <AlarmClock /> Note reminders
          </h2>
          <p>
            Every task in Tasks<span>, with the note it came from</span>
          </p>
        </div>
        <label className={ui.search}>
          <Search />
          <input aria-label="Search reminders" onChange={e => setQuery(e.target.value)} placeholder="Search titles, notes, steps and files" ref={search} type="search" value={query} />
          {query ? (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          ) : (
            !isTouch && <kbd className={ui.kbd}>/</kbd>
          )}
        </label>
        <div className={lib.ends}>
          <button aria-label="From an email" aria-pressed={pane?.what === 'email'} className={isPhone ? ui.iconBtn : ui.btn} data-tip="Paste an email, and AI fills in the form" onClick={() => void go(pane?.what === 'email' ? null : {what: 'email'})} type="button">
            <MailPlus /> {!isPhone && 'From an email'}
          </button>
          <button aria-label="New reminder" className={`${ui.btn} ${ui.primary} ${styles.new}`} data-tip="Everything about it at once" onClick={() => add()} type="button">
            <Plus /> New{!isPhone && ' reminder'}
          </button>
          {!isPhone && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
          <CloseButton onClose={() => void frame.close()} />
        </div>
      </header>

      <div className={lib.body}>
        <main className={lib.main}>
          <div className={`${lib.bar} ${styles.bar}`}>
            <QuickLine input={quick} onAdd={async ({day, priority, title}: Line) => welcome(await create(fieldsOf(newDraft({day, priority, title})), [], new Map()))} onForm={addFromLine} onType={onTyped} typed={typed} />
            <Segments
              label="Show"
              onChange={setTab}
              options={[
                {count: tab === 'open' ? inTab.length : all.length - inTab.length, id: 'open', label: 'Open'},
                {count: tab === 'done' ? inTab.length : all.length - inTab.length, id: 'done', label: 'Done'},
              ]}
              value={tab}
            />
            {!isPhone && (
              <>
                <Filters onChange={setView} view={view} />
                <button aria-label="Starred" aria-pressed={view.onlyStarred} className={ui.iconBtn} data-tip="Only the starred ones" onClick={pressStar} type="button">
                  <Star />
                </button>
              </>
            )}
            {isFiltered && (
              <button className={ui.btn} onClick={() => setView(NO_FILTERS)} type="button">
                Clear filters
              </button>
            )}
            <span className={lib.gap} />
            {tab === 'open' && (
              <Segments
                label="Layout"
                onChange={next => setView({layout: next})}
                options={[
                  {Icon: LayoutList, id: 'list', label: 'List'},
                  {Icon: SquareKanban, id: 'board', label: 'Board'},
                ]}
                value={layout === 'board' ? 'board' : 'list'}
              />
            )}
            <button aria-expanded={!!anchor} className={ui.btn} onClick={e => setAnchor(anchor ? null : e.currentTarget)} type="button">
              <SlidersHorizontal /> View
            </button>
          </div>

          {error && items && <Failed isSmall onAgain={() => void load()} words={error} />}
          <div className={layout === 'board' && !nothing ? styles.board : `${lib.scroll} ${styles.scroll}`} ref={list} tabIndex={-1}>
            {error && !items && <Failed onAgain={() => void load()} words={error} />}
            {!items && !error && <Loading layout={layout} />}
            {nothing && <Empty isDone={tab === 'done'} isEmpty={!inTab.length} onAdd={() => quick.current?.focus()} onShowAll={showAll} />}
            {!!shown.length && layout === 'board' && <Board current={current} isTouch={isTouch} on={on} starred={starred} tasks={shown} unfolded={unfolded} waiting={waiting} />}
            {!!shown.length && layout !== 'board' && (
              <List
                by={tab === 'done' ? 'none' : view.group}
                current={current}
                folded={view.folded}
                groups={groups}
                isTouch={isTouch}
                on={on}
                onFold={key => setView({folded: view.folded.includes(key) ? view.folded.filter(each => each !== key) : [...view.folded, key]})}
                starred={starred}
                unfolded={unfolded}
                waiting={waiting}
              />
            )}
            {tab === 'done' && older > 0 && (
              <button className={`${ui.btn} ${ui.outline} ${styles.older}`} onClick={() => void showOlder()} type="button">
                Show the {older} older {older === 1 ? 'one' : 'ones'}
              </button>
            )}
          </div>
        </main>
        {pane?.what === 'form' && (
          <ReminderForm
            files={pane.files}
            isFilled={pane.from === 'email'}
            key={pane.key}
            onClose={() => setPane(null)}
            onDelete={remove}
            onOpenNote={task => void openNote(task)}
            onSaved={onSaved}
            ref={form}
            save={(task, patch) => actions.save(all.find(each => each._id === task._id) || task, patch)}
            start={pane.start}
            task={pane.task}
          />
        )}
        {pane?.what === 'email' && <EmailPane onClose={() => setPane(null)} onFound={start => void openForm({from: 'email', start})} onText={onEmail} text={email} />}
      </div>
      {menu}
      {anchor && <ViewOptions anchor={anchor} hasFilters={isPhone} layout={layout} onChange={setView} onClose={() => setAnchor(null)} onFoldAll={isFolded => void actions.foldAll(inTab, isFolded)} view={view} />}
    </div>
  );
}
