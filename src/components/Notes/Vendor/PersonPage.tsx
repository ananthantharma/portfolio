'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one page at a time; its lists are short */
import React, {useEffect, useMemo, useState} from 'react';

import {hasLink, hrefOf} from '@/lib/bookmarksClient';
import {readPaste} from '@/lib/pasted';
import {INotePage} from '@/models/NotePage';

import {isAssignedTo, reloadStaffList, useStaffList} from '../../Tasks/TaskExtras';
import {useTaskCollection} from '../../Tasks/TaskProvider';
import {isLinkedTo, statusOf, Task, TaskVendor} from '../../Tasks/types';
import {useTicking} from '../../Tasks/useTicking';
import {useBookmarks} from '../Bookmarks/useBookmarks';
import {toHeadshot} from '../Contacts/people';
import ActivityView from './ActivityView';
import {docHref} from './DecisionsCard';
import DocumentsCard from './DocumentsCard';
import LinksCard from './LinksCard';
import type {NoteSort} from './notes';
import styles from './page.module.css';
import PageNotes from './PageNotes';
import PageSaved from './PageSaved';
import PageTasks from './PageTasks';
import {Failed, notSaved, PageBones, TabInfo, Tabs} from './parts';
import PersonHeader from './PersonHeader';
import PersonOverview, {checkInOf, PersonTab} from './PersonOverview';
import type {ProjectPageProps} from './ProjectPage';
import ProjectSearchResults, {searchProject, SearchResult} from './ProjectSearch';
import {usePagePaste} from './usePagePaste';
import {usePart, useRecent} from './usePart';
import {useProfile} from './useProfile';
import {ActivityItem, NOBODY, PEOPLE_DOC_TYPES, PersonInfo} from './vendorApi';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A note for a talk: its date, the open points as the agenda, and room for the rest. */
function conversationNote(title: string, date: string, points: string[]) {
  const list = (items: string[]) => `<ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
  return [
    `<h1>${escapeHtml(title)}</h1>`,
    `<p><strong>Date:</strong> ${escapeHtml(date)}</p>`,
    `<h2>Purpose / Agenda</h2>${list(points.length ? points : ['Agenda item'])}`,
    '<h2>Discussion Notes</h2><p>Key points discussed…</p>',
    `<h2>Action Items</h2>${list(['Action – owner – due date'])}`,
    `<h2>Follow-Ups</h2>${list(['Follow-up'])}`,
  ].join('');
}

/** Someone in a People notebook: who they are, what they are doing for you, and your conversations. */
export default function PersonPage({actions, loadingPages, notebook, onAddPage, onMovePage, onOpenPage, onReorderPages, onUpdateNotebook, pages, section}: Omit<ProjectPageProps, 'kind'>) {
  const {name} = section;
  const sectionId = String(section._id);
  const first = name.trim().split(/\s+/)[0] || name;
  const page: TaskVendor = useMemo(() => ({_id: sectionId, categoryId: String(section.categoryId), name}), [name, section.categoryId, sectionId]);
  const {error, profile, store, version} = useProfile(sectionId);
  const {load, patch} = store;
  const {body, focusId, go, part, query, setQuery} = usePart<PersonTab>('PERSON_PAGE_TAB', sectionId, 'overview');
  const saved = useBookmarks(true, () => name, sectionId);
  const {tasks} = useTaskCollection();
  const {toggle} = useTicking();
  // Who they are under "Assigned to": the server adds them the first time that list is loaded after they were
  const staff = useStaffList();
  const me = staff?.find(s => s.sectionId === sectionId) || null;
  useEffect(() => {
    void reloadStaffList();
  }, [name, sectionId]);

  const live = useMemo(() => tasks.filter(t => !t.isArchived && !t.isTemplate), [tasks]);
  const assigned = useMemo(() => (me ? live.filter(t => isAssignedTo(t, me)) : []), [live, me]);
  const about = useMemo(() => live.filter(t => isLinkedTo(t, sectionId)), [live, sectionId]);
  const theirs = useMemo(() => [...assigned, ...about.filter(t => !assigned.includes(t))], [about, assigned]);
  const recent = useRecent(sectionId, part === 'overview', `${version} ${pages.length} ${about.map(t => `${t._id}:${statusOf(t)}`).join()}`);

  const [isBusy, setIsBusy] = useState(false);
  const takePhoto = async (file: File) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await patch({person: {photo: await toHeadshot(file)}});
    } catch (cause) {
      notSaved(cause);
    } finally {
      setIsBusy(false);
    }
  };
  usePagePaste(e => {
    const file = part === 'overview' ? readPaste(e.clipboardData).files.find(f => f.type.startsWith('image/')) : null;
    if (!file || !profile) return;
    e.preventDefault();
    void takePhoto(file);
  });

  if (!profile)
    return (
      <div className={styles.page}>
        {error ? (
          <>
            <div className={styles.names}>
              <h1>{name}</h1>
            </div>
            <Failed onRetry={load}>This page couldn’t be loaded. {error}</Failed>
          </>
        ) : (
          <PageBones hasLogo label={`Loading ${name}`} name={name} />
        )}
      </div>
    );

  const person: PersonInfo = {...NOBODY, ...profile.person};
  const save = (fields: Partial<PersonInfo>) =>
    void patch({person: fields}).then(() => {
      // "Assigned to" has a copy of these
      if ('email' in fields || 'title' in fields) void reloadStaffList();
    }, notSaved);

  // A dated note with the open points as its agenda; today is also when you last talked
  const logConversation = () => {
    const now = new Date();
    const date = now.toLocaleDateString('en-US', {day: 'numeric', month: 'short', year: 'numeric'});
    const title = `1:1 with ${first} – ${date}`;
    const open = (profile.talkingPoints || []).filter(p => !p.done).map(p => p.text);
    const kind = (notebook.noteClasses || []).find(c => /1:1|meeting/i.test(c.name));
    save({lastContactedAt: now.toISOString()});
    onAddPage(title, {
      ...(kind && {noteClass: String(kind._id), noteClasses: [String(kind._id)]}),
      noteDate: now,
      tabs: [{content: conversationNote(title, date, open), order: 0, title: 'Conversation'}] as INotePage['tabs'],
    });
  };

  const {documents, links} = profile;
  const savedItems = (saved.items || []).filter(b => !b.pending);
  const tabs: TabInfo<PersonTab>[] = [
    {id: 'overview', label: 'Overview'},
    {count: pages.length, id: 'notes', label: 'Notes'},
    {count: theirs.filter(t => statusOf(t) !== 'done').length, id: 'tasks', label: 'Tasks'},
    {count: documents.length + links.length, id: 'documents', label: 'Documents'},
    {count: savedItems.length, id: 'saved', label: 'Saved'},
    {id: 'activity', label: 'Activity'},
  ];
  const shown = tabs.find(t => t.id === part) || tabs[0];
  const isSearching = query.trim().length > 1;
  const results = isSearching ? searchProject(query, {attention: [], contacts: [], decisions: [], documents, links, notes: pages, saved: savedItems, tasks: theirs}) : [];

  const openOut = (href?: string) => {
    if (href) window.open(href, '_blank', 'noopener');
  };
  const openResult = ({id, kind}: SearchResult) => {
    if (kind === 'note') return onOpenPage(id);
    if (kind === 'link') return openOut(links.find(l => String(l._id) === id)?.url);
    if (kind === 'task') return go('tasks', `task-${id}`);
    if (kind === 'document') {
      openOut(docHref(documents.find(d => String(d._id) === id)));
      return go('documents', `doc-${id}`);
    }
    const item = savedItems.find(b => b._id === id);
    if (item && hasLink(item)) openOut(hrefOf(item.url));
    go('saved', `saved-${id}`);
  };
  const jump = ({refId, type}: ActivityItem) => {
    if (!refId) return;
    if (type === 'note' && pages.some(p => String(p._id) === refId)) return onOpenPage(refId);
    if (type === 'task') return go('tasks', `task-${refId}`);
    if (type === 'document') return go('documents', `doc-${refId}`);
  };

  return (
    <div className={styles.page}>
      <PersonHeader
        isDue={checkInOf(person).isDue}
        name={name}
        onDue={() => go('overview', 'keep-in-touch')}
        onEnter={() => results[0] && openResult(results[0])}
        onPhoto={file => void takePhoto(file)}
        onQuery={setQuery}
        onSave={save}
        person={person}
        query={query}
      />
      <Tabs label="Person sections" onGo={go} tabs={tabs} value={isSearching ? null : shown.id} />
      <div aria-label={shown.label} className={styles.body} ref={body} role={isSearching ? undefined : 'tabpanel'}>
        {error && <Failed onRetry={load}>What you see may be out of date. {error}</Failed>}
        {isSearching ? (
          <ProjectSearchResults onOpen={openResult} query={query} results={results} />
        ) : shown.id === 'overview' ? (
          <PersonOverview
            about={(task: Task) => (assigned.includes(task) ? `Assigned to ${first}` : `About ${first}`)}
            activity={recent}
            first={first}
            notes={pages}
            onGo={go}
            onJumpActivity={jump}
            onLog={logConversation}
            onOpenNote={onOpenPage}
            onToggleTask={toggle}
            person={person}
            profile={profile}
            save={save}
            sectionId={sectionId}
            store={store}
            tasks={theirs}
          />
        ) : shown.id === 'notes' ? (
          <PageNotes
            actions={actions}
            classes={notebook.noteClasses || []}
            documents={documents}
            emptyText={`1:1s, feedback, and anything else about ${first} will show up here.`}
            loading={loadingPages}
            meetingPrefix={`1:1 with ${first}`}
            notebookId={String(notebook._id)}
            onAddPage={onAddPage}
            onMovePage={onMovePage}
            onOpenPage={onOpenPage}
            onReorderPages={onReorderPages}
            onUpdateNotebook={updates => onUpdateNotebook(String(notebook._id), updates)}
            pages={pages}
            sort={(notebook.noteSort as NoteSort) || 'custom'}
            vendor={page}
          />
        ) : shown.id === 'tasks' ? (
          <>
            {me ? (
              <PageTasks assignee={{email: me.email || '', name: me.name, staffId: me._id}} canFold focusId={focusId} title={`Assigned to ${first}`} vendor={page} />
            ) : (
              <p className={styles.empty}>Getting {first} ready for “Assigned to”…</p>
            )}
            <PageTasks canFold focusId={focusId} isAbove={me ? t => isAssignedTo(t, me) : undefined} title={`About ${first}`} vendor={page} />
          </>
        ) : shown.id === 'documents' ? (
          <>
            <DocumentsCard documents={documents} focusId={focusId} store={store} types={PEOPLE_DOC_TYPES} />
            <LinksCard links={links} store={store} />
          </>
        ) : shown.id === 'saved' ? (
          <PageSaved actions={saved} kind="person" name={name} sectionId={sectionId} />
        ) : (
          <ActivityView onJump={jump} refreshKey={version} sectionId={sectionId} />
        )}
      </div>
    </div>
  );
}
