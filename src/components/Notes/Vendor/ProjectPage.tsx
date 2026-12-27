'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one page at a time; its lists are short */
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {hasLink, hrefOf} from '@/lib/bookmarksClient';
import {INoteCategory, INoteClass} from '@/models/NoteCategory';
import {INotePage} from '@/models/NotePage';
import {INoteSection} from '@/models/NoteSection';

import {useTaskCollection} from '../../Tasks/TaskProvider';
import {isLinkedTo, statusOf, TaskVendor} from '../../Tasks/types';
import {useTicking} from '../../Tasks/useTicking';
import {useBookmarks} from '../Bookmarks/useBookmarks';
import type {NotesActions, PageEntry} from '../useNotes';
import ActivityView from './ActivityView';
import AttentionCard, {isOpenAttention, isSerious} from './AttentionCard';
import DecisionsCard, {docHref} from './DecisionsCard';
import DocumentsCard from './DocumentsCard';
import LinksCard from './LinksCard';
import NoteRecordModal, {NoteRecordRequest} from './NoteRecordModal';
import {noteSnippet,NoteSort} from './notes';
import styles from './page.module.css';
import PageContacts from './PageContacts';
import PageNotes from './PageNotes';
import PageOrgChart from './PageOrgChart';
import PageSaved from './PageSaved';
import PageTasks from './PageTasks';
import {Failed, notSaved, PageBones, TabInfo, Tabs} from './parts';
import ProjectHeader from './ProjectHeader';
import ProjectOverview, {ProjectTab, SinceVisit} from './ProjectOverview';
import ProjectSearchResults, {searchProject, SearchResult} from './ProjectSearch';
import {usePart, useRecent} from './usePart';
import {useProfile} from './useProfile';
import {ActivityItem, fetchActivity, PROJECT_DOC_TYPES, recordVisit, VENDOR_DOC_TYPES, VendorPatch} from './vendorApi';
import VendorHeader from './VendorHeader';

export interface ProjectPageProps {
  actions: NotesActions;
  /** Vendors have contacts and an org chart where projects have decisions */
  kind?: 'project' | 'vendor';
  loadingPages: boolean;
  notebook: INoteCategory;
  onAddPage: (title: string, extra?: Partial<INotePage>) => void;
  onMovePage: (page: PageEntry) => void;
  onOpenPage: (id: string) => void;
  onReorderPages: (newOrder: INotePage[]) => void;
  onUpdateNotebook: (id: string, updates: {noteClasses?: INoteClass[]; noteSort?: string}) => Promise<INoteClass[] | void>;
  pages: INotePage[];
  section: INoteSection;
}

/** What happened since, in a few words: "2 new notes", "3 tasks completed". */
function summarizeSince(items: ActivityItem[], noun: string) {
  const count = (type: ActivityItem['type'], ...actions: string[]) => items.filter(i => i.type === type && (!actions.length || actions.includes(i.action))).length;
  const said = (n: number, one: string, done = '') => (n ? [`${n} ${one}${n === 1 ? '' : 's'}${done}`] : []);
  return [
    ...said(count('note', 'created', 'meeting'), 'new note'),
    ...said(count('decision', 'created'), 'new decision'),
    ...said(count('task', 'created'), 'new task'),
    ...said(count('task', 'completed'), 'task', ' completed'),
    ...said(count('document', 'added'), 'document', ' added'),
    ...said(count('attention', 'created'), 'attention item', ' added'),
    ...said(count('attention', 'resolved'), 'attention item', ' resolved'),
    ...said(count('project'), `${noun} update`),
  ];
}

const newest = (...dates: (Date | string | null | undefined)[]) => Math.max(0, ...dates.map(d => (d ? new Date(d).getTime() : 0)));

/** Everything about one vendor or project: its notes, tasks, documents and people in one place. */
export default function ProjectPage({actions, kind, loadingPages, notebook, onAddPage, onMovePage, onOpenPage, onReorderPages, onUpdateNotebook, pages, section}: ProjectPageProps) {
  const isVendor = kind === 'vendor';
  const noun = isVendor ? 'vendor' : 'project';
  const {name} = section;
  const sectionId = String(section._id);
  const project: TaskVendor = useMemo(() => ({_id: sectionId, categoryId: String(section.categoryId), name}), [name, section.categoryId, sectionId]);
  const {error, profile, store, version} = useProfile(sectionId);
  const {inTurn, load, patch} = store;
  const {body, focusId, go, part, query, setQuery} = usePart<ProjectTab>('PROJECT_PAGE_TAB', sectionId, 'overview');
  const saved = useBookmarks(true, () => name, sectionId);
  const [sinceVisit, setSinceVisit] = useState<SinceVisit | null>(null);
  const [request, setRequest] = useState<{note: {id: string; title: string}; request: NoteRecordRequest} | null>(null);
  const {tasks: allTasks} = useTaskCollection();
  const {toggle} = useTicking();

  // What happened since the last visit, asked once each time the page is opened
  const hasVisited = useRef(false);
  useEffect(() => {
    if (hasVisited.current) return;
    hasVisited.current = true;
    recordVisit(sectionId)
      .then(async at => {
        const parts = at ? summarizeSince(await fetchActivity(sectionId, {limit: 200, since: at}), noun) : [];
        if (at && parts.length) setSinceVisit({at, parts});
      })
      .catch(() => undefined);
  }, [noun, sectionId]);

  const tasks = useMemo(() => allTasks.filter(t => isLinkedTo(t, sectionId) && !t.isArchived && !t.isTemplate), [allTasks, sectionId]);
  const recent = useRecent(sectionId, part === 'overview', `${version} ${pages.length} ${tasks.map(t => `${t._id}:${statusOf(t)}`).join()}`);
  const noteOptions = useMemo(() => pages.map(p => ({_id: String(p._id), title: p.title})), [pages]);

  if (!profile)
    return (
      <div className={styles.page}>
        {error ? (
          <>
            <div className={styles.names}>
              <h1>{name}</h1>
            </div>
            <Failed onRetry={load}>
              This {noun} couldn’t be loaded. {error}
            </Failed>
          </>
        ) : (
          <PageBones hasLogo={isVendor} label={`Loading ${name}`} name={name} />
        )}
      </div>
    );

  const {attention = [], documents, internalContacts = [], keyContacts, links} = profile;
  const decisions = isVendor ? [] : profile.decisions || [];
  const contacts = isVendor ? [...keyContacts, ...internalContacts] : keyContacts;
  const savedItems = (saved.items || []).filter(b => !b.pending);
  const tabs: TabInfo<ProjectTab>[] = [
    {id: 'overview', label: 'Overview'},
    {count: pages.length, id: 'notes', label: 'Notes'},
    {count: tasks.filter(t => statusOf(t) !== 'done').length, id: 'tasks', label: 'Tasks'},
    ...(isVendor ? [] : [{count: decisions.length, id: 'decisions' as const, label: 'Decisions'}]),
    {count: attention.filter(isOpenAttention).length, id: 'attention', label: 'Attention', warning: attention.some(isSerious) ? 'Some are serious' : undefined},
    {count: documents.length, id: 'documents', label: 'Documents'},
    {count: savedItems.length, id: 'saved', label: 'Saved'},
    {count: contacts.length, id: 'contacts', label: 'Contacts'},
    {id: 'activity', label: 'Activity'},
  ];
  const shown = tabs.find(t => t.id === part) || tabs[0];
  const isSearching = query.trim().length > 1;
  const results = isSearching ? searchProject(query, {attention, contacts, decisions, documents, links, notes: pages, saved: savedItems, tasks}) : [];

  const openOut = (href?: string) => {
    if (href) window.open(href, '_blank', 'noopener');
  };
  const openResult = ({id, kind: what}: SearchResult) => {
    if (what === 'note') return onOpenPage(id);
    if (what === 'link') return openOut(links.find(l => String(l._id) === id)?.url);
    if (what === 'document') openOut(docHref(documents.find(d => String(d._id) === id)));
    const item = what === 'saved' ? savedItems.find(b => b._id === id) : undefined;
    if (item && hasLink(item)) openOut(hrefOf(item.url));
    const [to, focus] = {attention: ['attention', 'attention'], contact: ['contacts', 'contact'], decision: ['decisions', 'decision'], document: ['documents', 'doc'], saved: ['saved', 'saved'], task: ['tasks', 'task']}[what];
    go(to as ProjectTab, `${focus}-${id}`);
  };
  const jump = ({refId, type}: ActivityItem) => {
    if (!refId) return;
    if (type === 'note' && pages.some(p => String(p._id) === refId)) return onOpenPage(refId);
    if (type === 'task') return go('tasks', `task-${refId}`);
    if (type === 'decision' && !isVendor) return go('decisions', `decision-${refId}`);
    if (type === 'attention') return go('attention', `attention-${refId}`);
    if (type === 'document') return go('documents', `doc-${refId}`);
  };

  const Header = isVendor ? VendorHeader : ProjectHeader;
  const changed = newest(profile.updatedAt, recent?.[0]?.createdAt, ...pages.map(p => p.updatedAt));
  return (
    <div className={styles.page}>
      <Header
        image={section.image}
        lastUpdated={changed ? new Date(changed).toISOString() : null}
        name={name}
        onEnter={() => results[0] && openResult(results[0])}
        onQuery={setQuery}
        onSave={(changes: VendorPatch) => void patch(changes).catch(notSaved)}
        profile={profile}
        query={query}
      />
      <Tabs label={isVendor ? 'Vendor sections' : 'Project sections'} onGo={go} tabs={tabs} value={isSearching ? null : shown.id} />
      <div aria-label={shown.label} className={styles.body} ref={body} role={isSearching ? undefined : 'tabpanel'}>
        {error && <Failed onRetry={load}>What you see may be out of date. {error}</Failed>}
        {isSearching ? (
          <ProjectSearchResults onOpen={openResult} query={query} results={results} />
        ) : shown.id === 'overview' ? (
          <ProjectOverview
            activity={recent}
            kind={isVendor ? 'vendor' : 'project'}
            notes={pages}
            onDismissSince={() => setSinceVisit(null)}
            onGo={go}
            onJumpActivity={jump}
            onOpenNote={onOpenPage}
            onPatch={patch}
            onToggleTask={toggle}
            profile={profile}
            sectionId={sectionId}
            sinceVisit={sinceVisit}
            tasks={tasks}
          />
        ) : shown.id === 'notes' ? (
          <PageNotes
            actions={actions}
            classes={notebook.noteClasses || []}
            decisions={isVendor ? undefined : decisions}
            documents={documents}
            emptyText={isVendor ? `Meeting notes, QBR prep, and updates about ${name} will show up here.` : `Meeting notes, decisions, and updates for ${name} will show up here.`}
            loading={loadingPages}
            meetingPrefix={isVendor ? 'Vendor meeting' : 'Project meeting'}
            notebookId={String(notebook._id)}
            onAddPage={onAddPage}
            onConvertToDecision={isVendor ? undefined : page => setRequest({note: {id: String(page._id), title: page.title}, request: {kind: 'decision', text: noteSnippet(page, 6000), title: page.title}})}
            onMovePage={onMovePage}
            onOpenDecision={isVendor ? undefined : id => go('decisions', `decision-${id}`)}
            onOpenPage={onOpenPage}
            onReorderPages={onReorderPages}
            onUpdateNotebook={updates => onUpdateNotebook(String(notebook._id), updates)}
            pages={pages}
            sort={(notebook.noteSort as NoteSort) || 'custom'}
            vendor={project}
          />
        ) : shown.id === 'tasks' ? (
          <PageTasks focusId={focusId} vendor={project} />
        ) : shown.id === 'decisions' ? (
          <DecisionsCard decisions={decisions} documents={documents} focusId={focusId} notes={noteOptions} onOpenNote={onOpenPage} sectionId={sectionId} store={store} />
        ) : shown.id === 'attention' ? (
          <AttentionCard focusId={focusId} items={attention} sectionId={sectionId} store={store} />
        ) : shown.id === 'documents' ? (
          <>
            <DocumentsCard documents={documents} focusId={focusId} store={store} types={isVendor ? VENDOR_DOC_TYPES : PROJECT_DOC_TYPES} />
            <LinksCard links={links} store={store} />
          </>
        ) : shown.id === 'saved' ? (
          <PageSaved actions={saved} kind={noun} name={name} sectionId={sectionId} />
        ) : shown.id === 'contacts' ? (
          <>
            <PageContacts isVendor={isVendor} name={name} profile={profile} sectionId={sectionId} store={store} />
            {isVendor && <PageOrgChart name={name} profile={profile} store={store} />}
          </>
        ) : (
          <ActivityView hasDecisions={!isVendor} onJump={jump} refreshKey={version} sectionId={sectionId} />
        )}
      </div>
      {request && (
        <NoteRecordModal {...request} onClose={() => setRequest(null)} onCreated={next => void (next && inTurn(async () => next))} project={project} />
      )}
    </div>
  );
}
