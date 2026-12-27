'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- rows are memoized; the rest is drawn once per change */
import {closestCenter, CollisionDetection, DndContext, DragEndEvent, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDroppable, useSensor, useSensors} from '@dnd-kit/core';
import {arrayMove, SortableContext, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {
  BarsArrowDownIcon,
  ChevronRightIcon,
  ClipboardDocumentCheckIcon,
  DocumentPlusIcon,
  EllipsisHorizontalIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {ArrowDown, ArrowUp, Pin} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {Place, placeToHash} from '@/lib/notes/place';
import {server} from '@/lib/notes/server';
import type {INoteCategory} from '@/models/NoteCategory';
import type {INoteSection} from '@/models/NoteSection';

import {DueDot, NoteStat, useNoteStats, useSectionTasks} from './openTasks';
import list from './SectionPageList.module.css';
import ItemEditor from './shell/ItemEditor';
import {Glyph, Tile} from './shell/ItemIcon';
import {Anchor, MenuEntry, useMenu} from './shell/Menu';
import styles from './shell/rows.module.css';
import {timeAgo} from './shell/time';
import ui from './shell/ui.module.css';
import {stopClickAfterDrag} from './stopClickAfterDrag';
import {idOf, ListKey, NotesActions, PageEntry} from './useNotes';
import {treeOf, usePageMenu, withPageMoved} from './usePageMenu';

/** What a section is called in this kind of notebook. */
export const nounOf = (kind?: string) =>
  kind === 'vendor' ? {many: 'vendors', one: 'vendor'} : kind === 'project' ? {many: 'projects', one: 'project'} : kind === 'people' ? {many: 'people', one: 'person'} : {many: 'sections', one: 'section'};
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const readFlag = (key: string, other: boolean) => {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? other : saved === 'true';
  } catch {
    return other;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
};
const byName = (a: INoteSection, b: INoteSection) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'});
const level = (n: number) => ({'--level': n}) as React.CSSProperties;
/** Leave new tabs and windows to the browser. */
const isPlainClick = (e: React.MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

// ─── Rows ────────────────────────────────────────────────────────────────────

interface PageRowProps {
  childCount?: number;
  dragId?: string;
  href: string;
  isExpanded?: boolean;
  isMenuOpen: boolean;
  isOn: boolean;
  nest: number;
  onMenu: (event: React.MouseEvent, page: PageEntry) => void;
  onOpen: (event: React.MouseEvent, page: PageEntry) => void;
  onToggle?: (id: string) => void;
  page: PageEntry;
  stat?: NoteStat;
}

const PageRow = React.memo(function PageRow({childCount = 0, dragId, href, isExpanded = false, isMenuOpen, isOn, nest, onMenu, onOpen, onToggle, page, stat}: PageRowProps) {
  const id = String(page._id);
  const title = page.title || 'Untitled';
  const {isDragging, listeners, setNodeRef, transform, transition} = useSortable({disabled: !dragId, id: dragId || `fixed:${id}`});
  return (
    <li className={isDragging ? styles.moving : undefined} ref={setNodeRef} style={{transform: CSS.Translate.toString(transform), transition}}>
      <div className={styles.row} data-menu={isMenuOpen} data-off={!!page.isInactive} data-on={isOn} onContextMenu={e => onMenu(e, page)} style={level(nest)}>
        <a
          aria-current={isOn ? 'page' : undefined}
          className={styles.link}
          data-page-id={id}
          draggable={false}
          href={href}
          onClick={e => onOpen(e, page)}
          title={page.updatedAt ? `${title}\nEdited ${timeAgo(page.updatedAt)}` : title}
          {...listeners}>
          <Glyph fallback="FileText" item={page} />
          <span className={styles.name}>{title}</span>
          <span className={styles.meta}>
            <DueDot stat={stat} />
            {page.isPinned && <Pin aria-label="Pinned" className={styles.pinned} fill="currentColor" strokeWidth={1.6} />}
          </span>
        </a>
        {childCount > 0 && (
          <button
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Fold' : 'Unfold'} ${title}`}
            className={`${styles.fold} ${list.inner}`}
            data-tip={isExpanded ? 'Hide grouped pages' : `Show ${childCount} grouped page${childCount === 1 ? '' : 's'}`}
            onClick={() => onToggle?.(id)}
            type="button">
            <ChevronRightIcon />
          </button>
        )}
        <button aria-haspopup="menu" aria-label={`Options for ${title}`} className={styles.more} onClick={e => onMenu(e, page)} type="button">
          <EllipsisHorizontalIcon />
        </button>
      </div>
    </li>
  );
});

interface SectionRowProps {
  children?: React.ReactNode;
  dragId?: string;
  href: string;
  isDropTarget: boolean;
  isMenuOpen: boolean;
  isOn: boolean;
  isOpen: boolean;
  isWithin: boolean;
  kind?: string;
  onMenu: (event: React.MouseEvent, section: INoteSection) => void;
  onOpen: (event: React.MouseEvent, section: INoteSection) => void;
  onToggle: (id: string, open: boolean) => void;
  section: INoteSection;
  stat?: NoteStat;
  tasks?: number;
}

function SectionRow({children, dragId, href, isDropTarget, isMenuOpen, isOn, isOpen, isWithin, kind, onMenu, onOpen, onToggle, section, stat, tasks = 0}: SectionRowProps) {
  const id = String(section._id);
  const {isDragging, listeners, setNodeRef, transform, transition} = useSortable({disabled: {draggable: !dragId}, id: dragId || `sec:${id}`});
  const special = kind === 'vendor' || kind === 'project' || kind === 'people';
  return (
    <li className={isDragging ? styles.moving : undefined} ref={setNodeRef} style={{transform: CSS.Translate.toString(transform), transition}}>
      <div className={styles.row} data-drop={isDropTarget} data-menu={isMenuOpen} data-on={isOn} data-within={isWithin} onContextMenu={e => onMenu(e, section)}>
        <button aria-expanded={isOpen} aria-label={`${isOpen ? 'Fold' : 'Unfold'} ${section.name}`} className={styles.fold} onClick={() => onToggle(id, !isOpen)} type="button">
          <ChevronRightIcon />
        </button>
        <a aria-current={isOn ? 'page' : undefined} className={styles.link} draggable={false} href={href} onClick={e => onOpen(e, section)} title={section.name} {...listeners}>
          {special ? <Tile item={section} person={kind === 'people'} size={20} /> : <Glyph fallback="Folder" item={section} />}
          <span className={styles.name}>{section.name}</span>
          <span className={styles.meta}>
            {tasks > 0 && (
              <span className={styles.tasks} data-tip={`${tasks} open task${tasks === 1 ? '' : 's'}`}>
                <ClipboardDocumentCheckIcon />
                {tasks}
              </span>
            )}
            <DueDot stat={stat} />
          </span>
        </a>
        <button aria-haspopup="menu" aria-label={`Options for ${section.name}`} className={styles.more} onClick={e => onMenu(e, section)} type="button">
          <EllipsisHorizontalIcon />
        </button>
      </div>
      {isOpen && children}
    </li>
  );
}

function RootDrop({children, isActive}: {children: React.ReactNode; isActive: boolean}) {
  const {isOver, setNodeRef} = useDroppable({id: 'catroot'});
  return (
    <div className={list.root} data-drop={isActive && isOver} ref={setNodeRef}>
      {children}
    </div>
  );
}

const Waiting = ({nest = 0, rows}: {nest?: number; rows: number[]}) => (
  <div aria-label="Loading" className={styles.waiting} role="status">
    {rows.map(width => (
      <span className={styles.wait} key={width} style={{'--w': `${width}%`, marginLeft: nest * 14} as React.CSSProperties} />
    ))}
  </div>
);

type Editing = {anchor: Anchor; section?: INoteSection};

/** The open notebook: its own pages, then its sections with their pages inside. */
const SectionPageList = React.memo(function SectionPageList({
  actions,
  failed,
  notebook,
  onMovePage,
  onOpened,
  onSearch,
  pages,
  place,
  rootPages,
  sections,
}: {
  actions: NotesActions;
  failed: Partial<Record<ListKey, boolean>>;
  notebook: INoteCategory;
  onMovePage: (page: PageEntry) => void;
  /** Something was opened (closes the list on phones) */
  onOpened?: () => void;
  onSearch: (query: string) => void;
  pages: Record<string, PageEntry[] | undefined>;
  place: Place;
  rootPages?: PageEntry[];
  sections?: INoteSection[];
}) {
  const notebookId = String(notebook._id);
  const {kind} = notebook;
  const noun = nounOf(kind);
  const stats = useNoteStats();
  const sectionTasks = useSectionTasks();

  // ── What is folded, sorted and filtered ────────────────────────────────────
  // The section you're in is open; others open and fold with their arrow
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const isSectionOpen = (id: string) => manual[id] ?? id === place.sectionId;
  const [isRootOpen, setIsRootOpen] = useState(() => readFlag('NOTES_ROOT_PAGES_OPEN', true));
  const [isAlpha, setIsAlpha] = useState(() => readFlag('NOTES_SECTIONS_SORT_ALPHA', false));
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem('NOTES_EXPANDED_PARENTS') || '[]'));
    } catch {
      return new Set<string>();
    }
  });
  const setExpandedFor = useCallback((id: string, open?: boolean) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      store('NOTES_EXPANDED_PARENTS', JSON.stringify([...next]));
      return next;
    });
  }, []);
  const toggleSection = useCallback(
    (id: string, open: boolean) => {
      setManual(prev => ({...prev, [id]: open}));
      if (open) void actions.loadPages(id);
    },
    [actions],
  );

  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  // Pages of sections that haven't been opened yet are found by the server
  const [found, setFound] = useState<{hits: PageEntry[]; words: string} | null>(null);
  useEffect(() => {
    if (words.length < 2) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      server
        .get<PageEntry[]>(`/api/notes/pages?search=${encodeURIComponent(words)}&searchPageTitlesOnly=true&summary=titles`)
        .then(hits => isCurrent && setFound({hits, words}))
        .catch(() => undefined);
    }, 180);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [words]);

  const ordered = useMemo(() => (isAlpha ? [...(sections || [])].sort(byName) : sections || []), [isAlpha, sections]);
  const matches = useMemo(() => {
    if (!words) return null;
    const has = (text?: string) => (text || '').toLowerCase().includes(words);
    const result: Array<{pages: PageEntry[]; section: INoteSection}> = [];
    ordered.forEach(section => {
      const id = String(section._id);
      const known = pages[id];
      const hits = known ? known.filter(page => has(page.title)) : (found?.hits || []).filter(page => idOf(page.sectionId) === id && has(page.title));
      if (hits.length || has(section.name)) result.push({pages: hits, section});
    });
    return {root: (rootPages || []).filter(page => has(page.title)), sections: result};
  }, [found, ordered, pages, rootPages, words]);

  // ── Opening things ─────────────────────────────────────────────────────────
  const hrefOf = (page: PageEntry, sectionId: string | null) => placeToHash({categoryId: notebookId, pageId: String(page._id), sectionId});
  const onOpenPage = useCallback(
    (event: React.MouseEvent, page: PageEntry) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      actions.go({categoryId: notebookId, pageId: String(page._id), sectionId: idOf(page.sectionId)});
      onOpened?.();
    },
    [actions, notebookId, onOpened],
  );
  const onOpenSection = useCallback(
    (event: React.MouseEvent, section: INoteSection) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      const id = String(section._id);
      setManual(prev => {
        const next = {...prev};
        delete next[id];
        return next;
      });
      actions.go({categoryId: notebookId, pageId: null, sectionId: id});
      onOpened?.();
    },
    [actions, notebookId, onOpened],
  );

  // ── Changing order ─────────────────────────────────────────────────────────
  const [dragging, setDragging] = useState<{id: string; name: string; type: string} | null>(null);
  const [overSection, setOverSection] = useState<string | null>(null);
  const movePageTo = (sectionId: string | null, pageId: string, targetId: string) => {
    const next = withPageMoved((sectionId ? pages[sectionId] : rootPages) || [], pageId, targetId);
    if (next) void (sectionId ? actions.reorderPages(sectionId, next) : actions.reorderRootPages(notebookId, next));
  };
  const moveSectionTo = (id: string, targetId: string) => {
    const from = ordered.findIndex(section => section._id === id);
    const to = ordered.findIndex(section => section._id === targetId);
    if (from !== -1 && to !== -1) void actions.reorderSections(notebookId, arrayMove(ordered, from, to));
  };

  const sensors = useSensors(useSensor(MouseSensor, {activationConstraint: {distance: 8}}), useSensor(TouchSensor, {activationConstraint: {delay: 250, tolerance: 8}}));
  const collisionDetection = useCallback<CollisionDetection>(args => {
    const isSection = String(args.active.id).startsWith('sec:');
    const scoped = {...args, droppableContainers: args.droppableContainers.filter(box => !String(box.id).startsWith('fixed:') && (!isSection || String(box.id).startsWith('sec:')))};
    if (isSection) return closestCenter(scoped);
    // A page lands on the row under the pointer: another page first, then a section, then the notebook
    const under = pointerWithin(scoped);
    const rank = (id: string) => (id.startsWith('page:') ? 0 : id.startsWith('sec:') ? 1 : 2);
    return under.length ? [...under].sort((a, b) => rank(String(a.id)) - rank(String(b.id))) : closestCenter(scoped);
  }, []);
  // Ids carry what they are: "sec:<section>", "page:<section or root>:<page>", "catroot"
  const parse = (id: string | number) => {
    const [type, first, second] = String(id).split(':');
    return type === 'page' ? {home: first === 'root' ? null : first, id: second, type} : {home: null, id: first, type};
  };
  const onDragEnd = ({active, over}: DragEndEvent) => {
    setDragging(null);
    setOverSection(null);
    if (!over || active.id === over.id) return;
    const from = parse(active.id);
    const to = parse(over.id);
    if (from.type === 'sec') {
      if (to.type === 'sec' && !isAlpha) moveSectionTo(from.id, to.id);
      return;
    }
    if (to.type === 'page' && to.home === from.home) movePageTo(from.home, from.id, to.id);
    else {
      const sectionId = to.type === 'sec' ? to.id : to.type === 'page' ? to.home : null;
      if (sectionId !== from.home) void actions.movePage(from.id, {categoryId: notebookId, sectionId});
    }
  };

  // ── Menus ──────────────────────────────────────────────────────────────────
  const {anchor, menu, open} = useMenu();
  const pageMenu = usePageMenu({actions, notebookId, onMovePage});
  const {openPageMenu} = pageMenu;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const sectionEntries = (section: INoteSection, target: HTMLElement): MenuEntry[] => {
    const id = String(section._id);
    const at = ordered.findIndex(other => other._id === id);
    return [
      {label: kind && kind !== 'standard' ? 'New note here' : 'New page here', Icon: DocumentPlusIcon, onSelect: () => addPageIn(id)},
      {label: 'Rename, icon and colour', Icon: PencilSquareIcon, onSelect: () => setEditing({anchor: target, section})},
      !isAlpha && at > 0 && {label: 'Move up', Icon: ArrowUp, onSelect: () => moveSectionTo(id, String(ordered[at - 1]._id))},
      !isAlpha && at < ordered.length - 1 && {label: 'Move down', Icon: ArrowDown, onSelect: () => moveSectionTo(id, String(ordered[at + 1]._id))},
      {kind: 'separator'},
      {label: 'Delete', Icon: TrashIcon, danger: true, onSelect: () => void actions.removeSection(section)},
    ];
  };
  const addPageIn = (sectionId: string | null) => {
    onOpened?.();
    void actions.addPage({categoryId: notebookId, sectionId}, {title: 'New Page'});
  };

  // Rows get the same two functions forever; these look up what is current when a menu opens
  const now = useRef({dragging, pages, rootPages, sectionEntries});
  now.current = {dragging, pages, rootPages, sectionEntries};
  const onPageMenu = useCallback(
    (event: React.MouseEvent, page: PageEntry) => {
      // A long press on a phone starts a drag, and the browser reports it as a right-click too
      if (now.current.dragging) {
        event.preventDefault();
        return;
      }
      const sectionId = idOf(page.sectionId);
      openPageMenu(event, page, {around: (sectionId ? now.current.pages[sectionId] : now.current.rootPages) || [page], onGrouped: parentId => setExpandedFor(parentId, true)});
    },
    [openPageMenu, setExpandedFor],
  );
  const onSectionMenu = useCallback(
    (event: React.MouseEvent, section: INoteSection) => {
      if (now.current.dragging) {
        event.preventDefault();
        return;
      }
      setMenuFor(String(section._id));
      open(event, now.current.sectionEntries(section, event.currentTarget as HTMLElement), `Options for ${section.name}`);
    },
    [open],
  );

  // ── Drawing ────────────────────────────────────────────────────────────────
  const row = (page: PageEntry, sectionId: string | null, nest: number, options: {canDrag?: boolean; children?: number} = {}) => {
    const id = String(page._id);
    return (
      <PageRow
        childCount={options.children}
        dragId={options.canDrag ? `page:${sectionId || 'root'}:${id}` : undefined}
        href={hrefOf(page, sectionId)}
        isExpanded={expanded.has(id)}
        isMenuOpen={pageMenu.openId === id}
        isOn={place.pageId === id}
        key={id}
        nest={nest}
        onMenu={onPageMenu}
        onOpen={onOpenPage}
        onToggle={setExpandedFor}
        page={page}
        stat={stats.pages[id]}
      />
    );
  };
  const tree = (items: PageEntry[], sectionId: string | null, nest: number) => {
    const {children, others, pinned} = treeOf(items);
    const withChildren = (page: PageEntry, canDrag: boolean) => {
      const inside = children[String(page._id)] || [];
      return (
        <React.Fragment key={String(page._id)}>
          {row(page, sectionId, nest, {canDrag, children: inside.length})}
          {expanded.has(String(page._id)) && inside.map(child => row(child, sectionId, nest + 1))}
        </React.Fragment>
      );
    };
    return (
      <SortableContext items={others.map(page => `page:${sectionId || 'root'}:${page._id}`)} strategy={verticalListSortingStrategy}>
        <ul className={styles.list}>
          {pinned.map(page => withChildren(page, false))}
          {others.map(page => withChildren(page, true))}
        </ul>
      </SortableContext>
    );
  };
  const sectionRow = (section: INoteSection, isOpen: boolean, children: React.ReactNode) => {
    const id = String(section._id);
    return (
      <SectionRow
        dragId={!isAlpha && !words ? `sec:${id}` : undefined}
        href={placeToHash({categoryId: notebookId, pageId: null, sectionId: id})}
        isDropTarget={overSection === id}
        isMenuOpen={!!anchor && menuFor === id}
        isOn={place.sectionId === id && !place.pageId}
        isOpen={isOpen}
        isWithin={place.sectionId === id && !!place.pageId}
        key={id}
        kind={kind}
        onMenu={onSectionMenu}
        onOpen={onOpenSection}
        onToggle={toggleSection}
        section={section}
        stat={stats.sections[id]}
        tasks={sectionTasks[id]}>
        {children}
      </SectionRow>
    );
  };
  const pagesIn = (section: INoteSection) => {
    const id = String(section._id);
    const items = pages[id];
    if (!items)
      return failed[`pages:${id}`] ? (
        <p className={styles.note}>
          These pages couldn’t be loaded.{' '}
          <button onClick={() => actions.retry(`pages:${id}`)} type="button">
            Try again
          </button>
        </p>
      ) : (
        <Waiting nest={1.5} rows={[70, 52, 61]} />
      );
    return (
      <>
        {tree(items, id, 1.5)}
        <button className={styles.add} onClick={() => addPageIn(id)} style={level(1.5)} type="button">
          <PlusIcon />
          {kind && kind !== 'standard' ? 'New note' : 'New page'}
        </button>
      </>
    );
  };

  const isEmpty = sections && rootPages && !sections.length && !rootPages.length;
  const newSection = (e: React.MouseEvent) => setEditing({anchor: e.currentTarget as HTMLElement});
  const edited = editing?.section;

  return (
    <nav aria-label="Sections and pages" className={list.panel}>
      <div className={list.top}>
        <label className={ui.search}>
          <MagnifyingGlassIcon />
          <input
            aria-label="Filter sections and pages"
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                setQuery('');
              }
            }}
            placeholder={`Filter ${notebook.name}`}
            type="search"
            value={query}
          />
          {query && (
            <button aria-label="Clear the filter" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <XMarkIcon />
            </button>
          )}
        </label>
      </div>
      <div className={list.scroll}>
        {matches ? (
          <>
            {!!matches.root.length && <ul className={styles.list}>{matches.root.map(page => row(page, null, 0))}</ul>}
            {/* Two contexts with keys: as one, dragging would stay switched off after a filter */}
            <DndContext key="found">
              <ul className={styles.list}>
                {matches.sections.map(({pages: hits, section}) =>
                  sectionRow(section, !!hits.length, <ul className={styles.list}>{hits.map(page => row(page, String(section._id), 1.5))}</ul>),
                )}
              </ul>
            </DndContext>
            {!matches.root.length && !matches.sections.length && <p className={styles.note}>Nothing in this notebook has “{query.trim()}” in its name.</p>}
            <button className={styles.add} onClick={() => onSearch(query.trim())} type="button">
              <MagnifyingGlassIcon />
              Search every note for “{query.trim()}”
            </button>
          </>
        ) : (
          <DndContext
            collisionDetection={collisionDetection}
            key="all"
            onDragCancel={() => {
              setDragging(null);
              setOverSection(null);
            }}
            onDragEnd={onDragEnd}
            onDragOver={({active, over}) => {
              const target = over && parse(over.id);
              setOverSection(!String(active.id).startsWith('sec:') && target?.type === 'sec' && target.id !== parse(active.id).home ? target.id : null);
            }}
            onDragStart={({active}) => {
              stopClickAfterDrag();
              const item = parse(active.id);
              const name =
                item.type === 'sec'
                  ? ordered.find(section => section._id === item.id)?.name
                  : ((item.home ? pages[item.home] : rootPages) || []).find(page => page._id === item.id)?.title;
              setDragging({id: item.id, name: name || 'Untitled', type: item.type});
            }}
            sensors={sensors}>
            <RootDrop isActive={dragging?.type === 'page'}>
              <div className={styles.head}>
                <button
                  aria-expanded={isRootOpen}
                  onClick={() => {
                    store('NOTES_ROOT_PAGES_OPEN', String(!isRootOpen));
                    setIsRootOpen(!isRootOpen);
                  }}
                  type="button">
                  Pages{!isRootOpen && rootPages?.length ? ` (${rootPages.length})` : ''}
                </button>
                <button aria-label="New page in this notebook" className={`${ui.iconBtn} ${ui.small}`} data-tip="New page in this notebook" onClick={() => addPageIn(null)} type="button">
                  <PlusIcon />
                </button>
              </div>
              {isRootOpen &&
                (rootPages ? (
                  tree(rootPages, null, 0)
                ) : failed[`root:${notebookId}`] ? (
                  <p className={styles.note}>
                    These pages couldn’t be loaded.{' '}
                    <button onClick={() => actions.retry(`root:${notebookId}`)} type="button">
                      Try again
                    </button>
                  </p>
                ) : (
                  <Waiting rows={[66, 50]} />
                ))}
            </RootDrop>
            <div className={styles.head}>
              <span>{capital(noun.many)}</span>
              <button
                aria-label={isAlpha ? 'Back to your own order' : `Sort ${noun.many} A to Z`}
                aria-pressed={isAlpha}
                className={`${ui.iconBtn} ${ui.small}`}
                data-tip={isAlpha ? 'Back to your own order' : 'Sort A to Z'}
                onClick={() => {
                  store('NOTES_SECTIONS_SORT_ALPHA', String(!isAlpha));
                  setIsAlpha(!isAlpha);
                }}
                type="button">
                <BarsArrowDownIcon />
              </button>
              <button aria-label={`New ${noun.one}`} className={`${ui.iconBtn} ${ui.small}`} data-tip={`New ${noun.one}`} onClick={newSection} type="button">
                <PlusIcon />
              </button>
            </div>
            {sections ? (
              <SortableContext items={ordered.map(section => `sec:${section._id}`)} strategy={verticalListSortingStrategy}>
                <ul className={styles.list}>{ordered.map(section => sectionRow(section, isSectionOpen(String(section._id)), pagesIn(section)))}</ul>
              </SortableContext>
            ) : failed[`sections:${notebookId}`] ? (
              <p className={styles.note}>
                This notebook couldn’t be loaded.{' '}
                <button onClick={() => actions.retry(`sections:${notebookId}`)} type="button">
                  Try again
                </button>
              </p>
            ) : (
              <Waiting rows={[58, 74, 46, 63]} />
            )}
            {isEmpty && (
              <p className={styles.note}>
                {kind && kind !== 'standard' ? `No ${noun.many} yet. ` : 'Sections group related pages. '}
                <button onClick={newSection} type="button">
                  Add the first {noun.one}
                </button>
              </p>
            )}
            <DragOverlay dropAnimation={null}>{dragging && <span className={styles.ghost}>{dragging.name}</span>}</DragOverlay>
          </DndContext>
        )}
      </div>

      {menu}
      {pageMenu.elements}
      {editing && (
        <ItemEditor
          anchor={editing.anchor}
          initial={edited && {color: edited.color || '#000000', icon: edited.icon || 'Folder', image: edited.image || null, name: edited.name}}
          onClose={() => setEditing(null)}
          onSubmit={({color, icon, image, name}) => {
            if (edited) void actions.updateSection(edited, {color, icon, image, name});
            else void actions.addSection(notebookId, {color, icon, image, name}).then(added => added && onOpened?.());
          }}
          placeholder={`${capital(noun.one)} name`}
          submitLabel={edited ? 'Save' : 'Create'}
          title={edited ? `Edit ${noun.one}` : `New ${noun.one}`}
        />
      )}
    </nav>
  );
});

export default SectionPageList;
