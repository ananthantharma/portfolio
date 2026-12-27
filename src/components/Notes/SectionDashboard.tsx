'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- rows are memoized */
import {ChevronRightIcon, DocumentPlusIcon, EllipsisHorizontalIcon, PencilSquareIcon, StarIcon} from '@heroicons/react/24/outline';
import {StarIcon as StarSolid} from '@heroicons/react/24/solid';
import {Pin} from 'lucide-react';
import React, {useCallback, useMemo, useRef, useState} from 'react';

import {placeToHash} from '@/lib/notes/place';
import type {INoteCategory} from '@/models/NoteCategory';
import type {INoteSection} from '@/models/NoteSection';

import {followLink} from './NotesHome';
import {DueDot, NoteStat, useNoteStats} from './openTasks';
import styles from './pages.module.css';
import {shortDate, timeAgo} from './shell/time';
import ui from './shell/ui.module.css';
import type {NotesActions, PageEntry} from './useNotes';
import {usePageMenu} from './usePageMenu';

const SORTS = [
  {key: 'own', label: 'Your order'},
  {key: 'edited', label: 'Last edited'},
  {key: 'created', label: 'Newest first'},
  {key: 'title', label: 'A to Z'},
] as const;
type Sort = (typeof SORTS)[number]['key'];
const SORT_KEY = 'NOTES_SECTION_SORT';
const time = (value: unknown) => (value ? new Date(value as string).getTime() : 0);

function sorted(pages: PageEntry[], sort: Sort) {
  if (sort === 'own') return pages;
  const compare = {
    created: (a: PageEntry, b: PageEntry) => time(b.createdAt) - time(a.createdAt),
    edited: (a: PageEntry, b: PageEntry) => time(b.updatedAt) - time(a.updatedAt),
    title: (a: PageEntry, b: PageEntry) => (a.title || '').localeCompare(b.title || '', undefined, {numeric: true, sensitivity: 'base'}),
  }[sort];
  return [...pages].sort(compare);
}

interface ItemProps {
  actions: NotesActions;
  isDescribing: boolean;
  isMenuOpen: boolean;
  onDescribe: (id: string | null) => void;
  onMenu: (event: React.MouseEvent, page: PageEntry) => void;
  page: PageEntry;
  place: {categoryId: string; sectionId: string};
  stat?: NoteStat;
}

/** One or two lines on what a page is for. Enter or leaving the field saves, Esc doesn't. */
function DescriptionField({initial, label, onDone}: {initial: string; label: string; onDone: (text: string | null) => void}) {
  const [draft, setDraft] = useState(initial);
  const isDone = useRef(false);
  const finish = (text: string | null) => {
    // Closing the field also blurs it: only the first answer counts
    if (isDone.current) return;
    isDone.current = true;
    onDone(text);
  };
  return (
    <div className={styles.describe}>
      <textarea
        aria-label={label}
        autoFocus
        className={ui.field}
        onBlur={() => finish(draft.trim())}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            finish(null);
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            finish(draft.trim());
          }
        }}
        placeholder="What this page is for"
        rows={2}
        value={draft}
      />
    </div>
  );
}

const Item = React.memo(function Item({actions, isDescribing, isMenuOpen, onDescribe, onMenu, page, place, stat}: ItemProps) {
  const id = String(page._id);
  const title = page.title || 'Untitled';
  const [isOpen, setIsOpen] = useState(false);
  const tabs = useMemo(() => [...(page.tabs || [])].sort((a, b) => a.order - b.order), [page.tabs]);
  const to = {...place, pageId: id};
  const preview = page.description || page.text?.slice(0, 200) || '';
  const marked = tabs.some(tab => tab.isImportant || tab.isFlagged);
  return (
    <li onContextMenu={e => onMenu(e, page)}>
      <div className={styles.item} data-menu={isMenuOpen} data-off={!!page.isInactive}>
        <button
          aria-label={page.isStarred ? `Remove the star from ${title}` : `Star ${title}`}
          aria-pressed={!!page.isStarred}
          className={styles.star}
          onClick={() => void actions.updatePage(id, {isStarred: !page.isStarred})}
          type="button">
          {page.isStarred ? <StarSolid /> : <StarIcon />}
        </button>
        <a
          className={styles.open}
          data-page-id={id}
          href={placeToHash(to)}
          onClick={e => followLink(e, () => actions.go(to))}
          title={[page.createdAt && `Created ${shortDate(page.createdAt)}`, page.updatedAt && `Edited ${shortDate(page.updatedAt)}`].filter(Boolean).join('\n')}>
          <strong>
            <span>{title}</span>
            {page.isPinned && <Pin aria-label="Pinned" fill="currentColor" strokeWidth={1.6} />}
          </strong>
          <small data-own={!!page.description}>{preview || 'Empty page'}</small>
        </a>
        <span className={styles.due}>
          <DueDot stat={stat} />
        </span>
        {(tabs.length > 1 || marked) && (
          <button aria-expanded={isOpen} aria-label={`${tabs.length} tabs of ${title}`} className={styles.tabs} onClick={() => setIsOpen(!isOpen)} type="button">
            {tabs.length} {tabs.length === 1 ? 'tab' : 'tabs'}
            <ChevronRightIcon />
          </button>
        )}
        <span className={styles.when}>{timeAgo(page.updatedAt)}</span>
        <button aria-haspopup="menu" aria-label={`Options for ${title}`} className={`${ui.iconBtn} ${ui.small} ${styles.more}`} onClick={e => onMenu(e, page)} type="button">
          <EllipsisHorizontalIcon />
        </button>
      </div>
      {isDescribing && (
        <DescriptionField
          initial={page.description || ''}
          label={`Description of ${title}`}
          onDone={text => {
            onDescribe(null);
            if (text !== null && text !== (page.description || '')) void actions.updatePage(id, {description: text});
          }}
        />
      )}
      {isOpen && (
        <ul className={styles.tabList}>
          {tabs.map(tab => (
            <li key={tab._id}>
              <a href={placeToHash(to)} onClick={e => followLink(e, () => actions.go(to, {tabId: tab._id}))}>
                {tab.isImportant && <i aria-label="Important" data-tip="Important" />}
                {tab.isFlagged && <i aria-label="Flagged" data-flag data-tip="Flagged" />}
                <span>{tab.title || 'Untitled tab'}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
});

/** A section with no page open: its pages, one row each, ready to open. */
const SectionDashboard = React.memo(function SectionDashboard({
  actions,
  hasFailed,
  notebook,
  onMovePage,
  pages,
  section,
}: {
  actions: NotesActions;
  hasFailed?: boolean;
  notebook: INoteCategory;
  onMovePage: (page: PageEntry) => void;
  pages?: PageEntry[];
  section: INoteSection;
}) {
  const id = String(section._id);
  const notebookId = String(notebook._id);
  const stats = useNoteStats().pages;
  const {elements, openId, openPageMenu} = usePageMenu({actions, notebookId, onMovePage});
  const [describing, setDescribing] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>(() => {
    try {
      const saved = localStorage.getItem(SORT_KEY);
      return SORTS.find(option => option.key === saved)?.key || 'own';
    } catch {
      return 'own';
    }
  });
  const place = useMemo(() => ({categoryId: notebookId, sectionId: id}), [id, notebookId]);
  const groups = useMemo(() => {
    const all = sorted(pages || [], sort);
    const pinned = all.filter(page => page.isPinned);
    const starred = all.filter(page => page.isStarred && !page.isPinned);
    const rest = all.filter(page => !page.isPinned && !page.isStarred);
    return [
      {label: 'Pinned', pages: pinned},
      {label: 'Starred', pages: starred},
      {label: pinned.length || starred.length ? 'More pages' : '', pages: rest},
    ].filter(group => group.pages.length);
  }, [pages, sort]);
  const toDos = (pages || []).reduce((sum, page) => sum + (stats[String(page._id)]?.todo.count || 0), 0);

  const now = useRef({pages, sort});
  now.current = {pages, sort};
  const onMenu = useCallback(
    (event: React.MouseEvent, page: PageEntry) =>
      openPageMenu(event, page, {
        around: now.current.pages || [page],
        extra: [{label: page.description ? 'Edit the description' : 'Add a description', Icon: PencilSquareIcon, onSelect: () => setDescribing(String(page._id))}],
        isSorted: now.current.sort !== 'own',
      }),
    [openPageMenu],
  );
  const newPage = () => void actions.addPage({categoryId: notebookId, sectionId: id}, {title: 'New Page'});

  return (
    <div className={styles.page}>
      <header className={styles.head} data-named-above>
        <div>
          <h1>{section.name}</h1>
          <p>
            {pages ? (pages.length === 1 ? '1 page' : `${pages.length} pages`) : 'Loading…'}
            {toDos > 0 && ` · ${toDos === 1 ? '1 to-do' : `${toDos} to-dos`}`}
          </p>
        </div>
        {!!pages?.length && (
          <div className={styles.actions}>
            <label className={styles.kind}>
              Sort
              <select
                aria-label="Sort pages"
                className={ui.field}
                onChange={e => {
                  setSort(e.target.value as Sort);
                  try {
                    localStorage.setItem(SORT_KEY, e.target.value);
                  } catch {
                    // storage unavailable
                  }
                }}
                value={sort}>
                {SORTS.map(option => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button className={`${ui.btn} ${ui.outline} ${styles.onlyWide}`} onClick={newPage} type="button">
              <DocumentPlusIcon />
              New page
            </button>
          </div>
        )}
      </header>
      {pages ? (
        pages.length ? (
          groups.map(group => (
            <section aria-label={group.label || 'Pages'} className={styles.group} key={group.label}>
              {group.label && <h2>{group.label}</h2>}
              <ul className={styles.rows}>
                {group.pages.map(page => (
                  <Item
                    actions={actions}
                    isDescribing={describing === page._id}
                    isMenuOpen={openId === page._id}
                    key={String(page._id)}
                    onDescribe={setDescribing}
                    onMenu={onMenu}
                    page={page}
                    place={place}
                    stat={stats[String(page._id)]}
                  />
                ))}
              </ul>
            </section>
          ))
        ) : (
          <div className={styles.empty}>
            <p>No pages in {section.name} yet.</p>
            <div className={styles.actions}>
              <button className={`${ui.btn} ${ui.primary}`} onClick={newPage} type="button">
                <DocumentPlusIcon />
                Write the first page
              </button>
            </div>
          </div>
        )
      ) : hasFailed ? (
        <div className={styles.empty}>
          <p>These pages couldn’t be loaded.</p>
          <div className={styles.actions}>
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => actions.retry(`pages:${id}`)} type="button">
              Try again
            </button>
          </div>
        </div>
      ) : (
        <div aria-label="Loading" className={styles.bones} role="status">
          {['64%', '48%', '71%', '55%'].map(width => (
            <span key={width} style={{width}} />
          ))}
        </div>
      )}
      {elements}
    </div>
  );
});

export default SectionDashboard;
