'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, drawn while a notebook is open */
import {ClipboardDocumentCheckIcon, DocumentPlusIcon, EllipsisHorizontalIcon, PlusIcon} from '@heroicons/react/24/outline';
import {Pin} from 'lucide-react';
import React from 'react';

import {placeToHash} from '@/lib/notes/place';
import type {INoteCategory} from '@/models/NoteCategory';
import type {INoteSection} from '@/models/NoteSection';

import {followLink} from './NotesHome';
import {DueDot, useNoteStats, useSectionTasks} from './openTasks';
import styles from './pages.module.css';
import {capital, nounOf} from './SectionPageList';
import {NOTEBOOK_KINDS, NotebookKind} from './shell/ItemEditor';
import {Glyph, Tile} from './shell/ItemIcon';
import lazyPart from './shell/lazyPart';
import {timeAgo} from './shell/time';
import ui from './shell/ui.module.css';
import type {ListKey, NotesActions, PageEntry} from './useNotes';
import {usePageMenu} from './usePageMenu';

const PeopleImport = lazyPart(() => import('./Vendor/PeopleImport'));

const Bones = () => (
  <div aria-label="Loading" className={styles.bones} role="status">
    <span style={{width: '62%'}} />
    <span style={{width: '48%'}} />
    <span style={{width: '56%'}} />
  </div>
);

/** An open notebook with nothing chosen in it yet: its own pages, then its sections. */
const NotebookOverview = React.memo(function NotebookOverview({
  actions,
  failed,
  notebook,
  onMovePage,
  onNewSection,
  rootPages,
  sections,
}: {
  actions: NotesActions;
  failed: Partial<Record<ListKey, boolean>>;
  notebook: INoteCategory;
  onMovePage: (page: PageEntry) => void;
  onNewSection: (event: React.MouseEvent) => void;
  rootPages?: PageEntry[];
  sections?: INoteSection[];
}) {
  const id = String(notebook._id);
  const kind = notebook.kind || 'standard';
  const noun = nounOf(kind);
  const stats = useNoteStats();
  const tasks = useSectionTasks();
  const {elements, openId, openPageMenu} = usePageMenu({actions, notebookId: id, onMovePage});
  const newPage = () => void actions.addPage({categoryId: id, sectionId: null}, {title: 'New Page'});
  const counts = [
    rootPages && !!rootPages.length && `${rootPages.length} ${rootPages.length === 1 ? 'page' : 'pages'}`,
    sections && `${sections.length} ${sections.length === 1 ? noun.one : noun.many}`,
  ].filter(Boolean);
  const failure = (key: ListKey) => (
    <p className={styles.empty}>
      This couldn’t be loaded.{' '}
      <button className={`${ui.btn} ${ui.outline}`} onClick={() => actions.retry(key)} type="button">
        Try again
      </button>
    </p>
  );
  return (
    <div className={styles.page}>
      <header className={styles.head} data-named-above>
        <Tile item={notebook} size={36} />
        <div>
          <h1>{notebook.name}</h1>
          <p>{counts.join(' · ') || 'Loading…'}</p>
        </div>
        <div className={styles.actions}>
          <label className={styles.kind}>
            Type
            <select aria-label="Notebook type" className={ui.field} onChange={e => void actions.changeKind(notebook, e.target.value as NotebookKind)} value={kind}>
              {NOTEBOOK_KINDS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button className={`${ui.btn} ${ui.outline} ${styles.onlyWide}`} onClick={newPage} type="button">
            <DocumentPlusIcon />
            New page
          </button>
          <button className={`${ui.btn} ${ui.outline}`} onClick={onNewSection} type="button">
            <PlusIcon />
            New {noun.one}
          </button>
        </div>
      </header>

      {kind === 'people' && sections && (
        <PeopleImport categoryId={id} existingNames={sections.map(section => section.name)} onAdded={added => actions.sectionsAdded(id, added)} />
      )}

      {(!rootPages || !!rootPages.length) && (
        <section aria-label="Pages of this notebook" className={styles.block}>
          <header>
            <h2>Pages</h2>
          </header>
          {rootPages ? (
            <ul className={styles.rows}>
              {rootPages.map(page => {
                const pageId = String(page._id);
                const place = {categoryId: id, pageId, sectionId: null};
                return (
                  <li className={styles.item} data-menu={openId === pageId} data-off={!!page.isInactive} key={pageId} onContextMenu={e => openPageMenu(e, page, {around: rootPages})}>
                    <a className={styles.row} data-page-id={pageId} href={placeToHash(place)} onClick={e => followLink(e, () => actions.go(place))} style={{flex: 1, minWidth: 0}}>
                      <Glyph fallback="FileText" item={page} />
                      <strong>{page.title || 'Untitled'}</strong>
                      {page.isPinned && <Pin aria-label="Pinned" className={styles.pin} fill="currentColor" strokeWidth={1.6} />}
                      <span className={styles.where}>{page.description || page.text?.slice(0, 140)}</span>
                      <DueDot stat={stats.pages[pageId]} />
                      <span className={styles.when}>{timeAgo(page.updatedAt)}</span>
                    </a>
                    <button aria-haspopup="menu" aria-label={`Options for ${page.title || 'Untitled'}`} className={`${ui.iconBtn} ${ui.small} ${styles.more}`} onClick={e => openPageMenu(e, page, {around: rootPages})} type="button">
                      <EllipsisHorizontalIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : failed[`root:${id}`] ? (
            failure(`root:${id}`)
          ) : (
            <Bones />
          )}
        </section>
      )}

      <section aria-label={capital(noun.many)} className={styles.block}>
        <header>
          <h2>{capital(noun.many)}</h2>
        </header>
        {sections ? (
          sections.length ? (
            <ul className={styles.columns}>
              {sections.map(section => {
                const sectionId = String(section._id);
                const place = {categoryId: id, pageId: null, sectionId};
                const open = tasks[sectionId] || 0;
                return (
                  <li key={sectionId}>
                    <a className={styles.row} href={placeToHash(place)} onClick={e => followLink(e, () => actions.go(place))}>
                      {kind === 'standard' ? <Glyph fallback="Folder" item={section} /> : <Tile item={section} person={kind === 'people'} size={24} />}
                      <strong>{section.name}</strong>
                      <DueDot stat={stats.sections[sectionId]} />
                      {open > 0 && (
                        <span className={styles.stat} data-tip={`${open} open task${open === 1 ? '' : 's'}`}>
                          <ClipboardDocumentCheckIcon />
                          {open}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.empty}>
              <p>
                {kind === 'vendor'
                  ? 'Add a vendor to keep its org chart, contacts, tasks, links, agreements and notes in one place.'
                  : kind === 'project'
                    ? 'Add a project to keep its contacts, tasks, links, agreements and meeting notes together.'
                    : kind === 'people'
                      ? 'Add a person to keep their details, the tasks you assign them, talking points and 1:1 notes together.'
                      : 'Sections group related pages, like “Weekly meetings” or “Policies”.'}
              </p>
              <div className={styles.actions}>
                <button className={`${ui.btn} ${ui.primary}`} onClick={onNewSection} type="button">
                  <PlusIcon />
                  Add the first {noun.one}
                </button>
              </div>
            </div>
          )
        ) : failed[`sections:${id}`] ? (
          failure(`sections:${id}`)
        ) : (
          <Bones />
        )}
      </section>
      {elements}
    </div>
  );
});

export default NotebookOverview;
