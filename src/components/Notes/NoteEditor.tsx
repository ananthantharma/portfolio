'use client';
/* eslint-disable react-memo/require-memo -- the open note; one at a time */
import {AlertTriangle, Flag, History, MoreHorizontal, Plus} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';

import type {INotePage} from '@/models/NotePage';

import type {TaskVendor} from '../Tasks/types';
import styles from './editor/note.module.css';
import NoteAi from './editor/NoteAi';
import NoteFiles, {NoteFilesHandle} from './editor/NoteFiles';
import {NoteTitle, SaveProblem, SaveStatus} from './editor/NoteHeader';
import {ClashChoice, NoteTab, openNoteStore, SaveBody} from './editor/noteStore';
import NoteTabs, {hasTabRow} from './editor/NoteTabs';
import NoteTasks, {noteIdOf} from './editor/NoteTasks';
import {useOpenTasks} from './openTasks';
import RichTextEditor, {RichTextEditorProps, RichTextHandle} from './RichTextEditor';
import type {MenuEntry} from './shell/Menu';
import ui from './shell/ui.module.css';
import {useMedia} from './useMedia';
import type {NotesActions, PageEntry} from './useNotes';
import {usePageMenu} from './usePageMenu';
import ProjectNoteActions from './Vendor/ProjectNoteActions';

export interface NoteEditorProps {
  actions: NotesActions;
  /** The pages of the list this note is in */
  around: PageEntry[];
  /** Open it at this tab: its id or its name */
  initialTabId?: string;
  isAdmin: boolean;
  /** Made a moment ago: its title is ready to be typed */
  isFresh: boolean;
  notebookId: string;
  onMovePage: (page: PageEntry) => void;
  page: INotePage & {previousUpdatedAt?: unknown};
  /** The vendor or project this note belongs to */
  project?: TaskVendor | null;
  projectKind?: 'project' | 'vendor';
}

const lastTabKey = (pageId: string) => `last_tab_${pageId}`;
const readLastTab = (pageId: string) => {
  try {
    return localStorage.getItem(lastTabKey(pageId)) || undefined;
  } catch {
    return undefined;
  }
};
const findTab = (tabs: NoteTab[], idOrName?: string) => (idOrName ? tabs.find(tab => tab.id === idOrName) || tabs.find(tab => tab.title === idOrName) : undefined);

async function sendNote(pageId: string, body: SaveBody, leaving: boolean) {
  const res = await fetch(`/api/notes/pages/${pageId}`, {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, keepalive: leaving, method: 'PATCH'});
  const answer = await res.json().catch(() => null);
  return {data: answer?.data as INotePage | undefined, status: res.status};
}

/** The open note: its name, tabs and tools, and the text itself. It saves by itself. */
export default function NoteEditor({actions, around, initialTabId, isAdmin, isFresh, notebookId, onMovePage, page, project, projectKind}: NoteEditorProps) {
  const pageId = String(page._id);
  const [store] = useState(() => openNoteStore(page, {onSaved: actions.noteSaved, send: (body, leaving) => sendNote(pageId, body, leaving)}));
  const snapshot = useSyncExternalStore(store.subscribe, store.read, store.read);
  const {tabs} = snapshot;
  const text = useRef<RichTextHandle>(null);
  const files = useRef<NoteFilesHandle>(null);

  useEffect(() => {
    store.collect = () => text.current?.flush();
    store.open();
    return () => {
      // The editor hands over its last words while it closes, just before this
      store.collect = null;
      void store.close();
    };
  }, [store]);

  // The note came in again (changed on another device, or read afresh), or only its details changed
  const known = useRef(page.tabs);
  useEffect(() => {
    if (page.tabs === known.current) store.follow(page.previousUpdatedAt, page.updatedAt);
    else store.receive(page);
    known.current = page.tabs;
  }, [page, store]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((!e.ctrlKey && !e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      void store.save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  // ─── Tabs ──────────────────────────────────────────────────────────────────
  const [activeKey, setActiveKey] = useState(() => (findTab(tabs, initialTabId) || findTab(tabs, readLastTab(pageId)) || tabs[0]).key);
  // Its tab may have been deleted on another device
  const tab = tabs.find(item => item.key === activeKey) || tabs[0];
  const active = useRef(tab);
  active.current = tab;
  const wanted = useRef(initialTabId);
  useEffect(() => {
    if (initialTabId === wanted.current) return;
    wanted.current = initialTabId;
    const target = findTab(store.read().tabs, initialTabId);
    if (target) setActiveKey(target.key);
  }, [initialTabId, store]);
  useEffect(() => {
    try {
      localStorage.setItem(lastTabKey(pageId), tab.id || tab.title);
    } catch {
      // storage unavailable
    }
  }, [pageId, tab.id, tab.title]);
  const addTab = useCallback(() => setActiveKey(store.add()), [store]);
  /** A to-do points at its tab, which needs to be stored for that */
  const getTab = useCallback(async () => {
    if (!active.current.id) await store.save();
    const now = store.read().tabs.find(item => item.key === active.current.key) || active.current;
    return {id: now.id, name: now.title};
  }, [store]);

  const openTasks = useOpenTasks();
  const tasks = useMemo(() => openTasks.filter(task => noteIdOf(task) === pageId), [openTasks, pageId]);

  // ─── Its name and its menu ─────────────────────────────────────────────────
  const title = page.title || '';
  const rename = useCallback((next: string) => void actions.updatePage(pageId, {title: next}), [actions, pageId]);
  const toText = useCallback(() => text.current?.focus('start'), []);
  const {elements, openId, openPageMenu} = usePageMenu({actions, notebookId, onMovePage});
  const isNarrow = useMedia('(max-width: 600px)');
  const isRowShown = hasTabRow(tabs, title);
  const mark = (what: 'isFlagged' | 'isImportant') => store.update(tab.key, {[what]: !tab[what]});
  // Text from before there were tabs, unless a tab holds it already
  const older = page.tabs?.length && page.content?.replace(/<[^>]*>/g, '').trim() ? page.content : null;
  const openMenu = (event: React.MouseEvent) => {
    const extra: MenuEntry[] = [
      {Icon: Plus, label: 'Add a tab', onSelect: addTab},
      isNarrow && {Icon: AlertTriangle, label: tab.isImportant ? 'Not important' : 'Mark important', onSelect: () => mark('isImportant')},
      isNarrow && {Icon: Flag, label: tab.isFlagged ? 'Remove the flag' : 'Flag', onSelect: () => mark('isFlagged')},
      !!older && !tabs.some(item => item.content === older) && {Icon: History, label: 'Bring back older text', onSelect: () => setActiveKey(store.add({color: '#fee2e2', content: older, title: 'Recovered'}))},
    ];
    // The list's own entry when there is one: it knows the page's place in the list
    openPageMenu(event, around.find(item => item._id === pageId) || (page as PageEntry), {around, extra});
  };

  // ─── The text ──────────────────────────────────────────────────────────────
  const onChange = useCallback<RichTextEditorProps['onChange']>((html, _delta, _source, _editor, key) => store.write(key, html), [store]);
  const onAttach = useCallback(() => files.current?.pick(), []);
  const onFiles = useCallback((dropped: File[]) => files.current?.add(dropped), []);
  const footer = useMemo(() => <NoteFiles pageId={pageId} ref={files} />, [pageId]);
  const settle = useCallback((choice: ClashChoice) => store.settle(choice), [store]);
  const retry = useCallback(() => void store.save(), [store]);
  const projectNote = useMemo(() => ({id: pageId, title: title || 'this note'}), [pageId, title]);

  return (
    <article aria-label={title || 'Note'} className={styles.note}>
      <header className={styles.head}>
        <NoteTitle isFresh={isFresh} onDone={toText} onRename={rename} title={title} />
        <SaveStatus state={snapshot.state} updatedAt={page.updatedAt} />
        <div aria-label="Note" className={styles.tools} role="toolbar">
          {!isRowShown && !isNarrow && (
            <button aria-label="Add a tab" className={ui.iconBtn} data-tip="Add a tab" onClick={addTab} type="button">
              <Plus />
            </button>
          )}
          <NoteTasks getTab={getTab} pageId={pageId} pageTitle={title || 'this note'} vendor={project} />
          <NoteAi isAdmin={isAdmin} note={text} />
          {project && <ProjectNoteActions allowDecisions={projectKind !== 'vendor'} note={projectNote} project={project} text={text} />}
          {!isNarrow && (
            <>
              <button aria-label="Important" aria-pressed={tab.isImportant} className={`${ui.iconBtn} ${tab.isImportant ? styles.important : ''}`} data-tip={tab.isImportant ? 'Not important' : 'Mark important'} onClick={() => mark('isImportant')} type="button">
                <AlertTriangle />
              </button>
              <button aria-label="Flag" aria-pressed={tab.isFlagged} className={`${ui.iconBtn} ${tab.isFlagged ? styles.flagged : ''}`} data-tip={tab.isFlagged ? 'Remove the flag' : 'Flag'} onClick={() => mark('isFlagged')} type="button">
                <Flag />
              </button>
            </>
          )}
          <button aria-expanded={!!openId} aria-haspopup="menu" aria-label="More for this note" className={ui.iconBtn} data-tip={openId ? undefined : 'Pin, move, delete…'} onClick={openMenu} type="button">
            <MoreHorizontal />
          </button>
        </div>
      </header>
      {isRowShown && <NoteTabs activeKey={tab.key} onOpen={setActiveKey} store={store} tabs={tabs} tasks={tasks} />}
      <SaveProblem onRetry={retry} onSettle={settle} snapshot={snapshot} tabTitle={tabs.find(item => item.key === snapshot.clash?.key)?.title || 'This tab'} />
      {elements}
      <div>
        <RichTextEditor docKey={tab.key} footer={footer} onAttach={onAttach} onChange={onChange} onFiles={onFiles} onTyping={store.typing} ref={text} title={tabs.length > 1 ? `${title} - ${tab.title}` : title} value={tab.content} />
      </div>
    </article>
  );
}
