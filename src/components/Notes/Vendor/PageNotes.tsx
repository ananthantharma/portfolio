'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the lines are memoized */
import {closestCenter, DndContext, DragEndEvent, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors} from '@dnd-kit/core';
import {arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {ArrowDownUp, CalendarPlus, ChevronDown, FileText, Gavel, GripVertical, ListCollapse, ListTodo, MoreHorizontal, Pin, Plus, Search, Tags, X} from 'lucide-react';
import React, {useCallback, useMemo, useRef, useState} from 'react';

import {placeToHash} from '@/lib/notes/place';
import {INoteClass} from '@/models/NoteCategory';
import {INotePage} from '@/models/NotePage';

import LinkTasks, {useNoteTaskCounts} from '../../Tasks/LinkTasks';
import {TaskVendor} from '../../Tasks/types';
import {followLink} from '../NotesHome';
import AskText from '../shell/AskText';
import {notify} from '../shell/feedback';
import {Anchor, Menu, MenuEntry, useMenu} from '../shell/Menu';
import {shortDate, timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import type {NotesActions, PageEntry} from '../useNotes';
import {usePageMenu} from '../usePageMenu';
import ClassWindow from './ClassWindow';
import {docHref} from './DecisionsCard';
import {meetingNoteHtml} from './meetingNotes';
import {CLASS_COLORS, classesOf, groupNotes, NOTE_SORTS, noteDateOf, noteSnippet,NoteSort} from './notes';
import styles from './page.module.css';
import {Bones, ChipMenu, InlineField} from './parts';
import PinButton from './PinButton';
import {dateInputToIso, isoToDateInput, ProjectDecision, VendorDocument} from './vendorApi';

interface Props {
  actions: NotesActions;
  classes: INoteClass[];
  decisions?: ProjectDecision[];
  documents: VendorDocument[];
  emptyText: string;
  loading: boolean;
  /** "Vendor meeting" makes notes like "Vendor meeting – Sep 26, 2026" */
  meetingPrefix: string;
  notebookId: string;
  onAddPage: (title: string, extra?: Partial<INotePage>) => void;
  /** Only where decisions are kept */
  onConvertToDecision?: (page: INotePage) => void;
  onMovePage: (page: PageEntry) => void;
  onOpenDecision?: (id: string) => void;
  onOpenPage: (id: string) => void;
  onReorderPages: (newOrder: INotePage[]) => void;
  onUpdateNotebook: (updates: {noteClasses?: INoteClass[]; noteSort?: string}) => Promise<INoteClass[] | void>;
  pages: INotePage[];
  sort: NoteSort;
  /** Whose notes these are; tasks linked from here join it too */
  vendor: TaskVendor;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const ALL = 'all';
const NONE = 'none';

interface LineProps {
  canDrag: boolean;
  classes: INoteClass[];
  decisions?: ProjectDecision[];
  document?: VendorDocument;
  href: string;
  isMenuOpen: boolean;
  isOut: boolean;
  on: {
    decision: (e: React.MouseEvent, page: INotePage) => void;
    label: (at: HTMLElement, page: INotePage) => void;
    menu: (e: React.MouseEvent, page: INotePage) => void;
    open: (e: React.MouseEvent, page: INotePage) => void;
    out: (page: INotePage) => void;
    pin: (page: INotePage) => void;
    tasks: (at: HTMLElement, page: INotePage) => void;
  };
  page: INotePage;
  tasks: number;
  /** What is shown under the line */
  children?: React.ReactNode;
}

const Line = React.memo(function Line({canDrag, children, classes, decisions, document: doc, href, isMenuOpen, isOut, on, page, tasks}: LineProps) {
  const id = String(page._id);
  const title = page.title || 'Untitled';
  const {attributes, isDragging, listeners, setActivatorNodeRef, setNodeRef, transform, transition} = useSortable({disabled: !canDrag, id});
  const names = classes.map(c => c.name).join(', ');
  return (
    <li
      className={styles.item}
      data-lifted={isDragging || undefined}
      data-menu={isMenuOpen || undefined}
      id={`note-${id}`}
      onContextMenu={e => on.menu(e, page)}
      ref={setNodeRef}
      style={{transform: CSS.Translate.toString(transform), transition}}>
      <div className={styles.line}>
        <span className={styles.mark}>
          {classes[0] && <i style={{background: classes[0].color}} />}
          {canDrag && (
            <button {...attributes} {...listeners} aria-label={`Move ${title}`} className={styles.grip} ref={setActivatorNodeRef} type="button">
              <GripVertical />
            </button>
          )}
        </span>
        <a className={styles.title} data-page-id={id} draggable={false} href={href} onClick={e => on.open(e, page)}>
          <strong className={styles.named}>
            <span>{title}</span>
            {page.isPinned && <Pin aria-label="Pinned" className={styles.pin} role="img" />}
          </strong>
          <small>
            {names && <span className={styles.narrowText}>{names} · </span>}
            {noteSnippet(page) || 'Empty note'}
          </small>
        </a>
        {!!decisions?.length && (
          <button aria-label={`${plural(decisions.length, 'decision')} from ${title}`} className={styles.stat} data-tip={decisions.length === 1 ? decisions[0].title : plural(decisions.length, 'decision')} onClick={e => on.decision(e, page)} type="button">
            <Gavel />
            {decisions.length}
          </button>
        )}
        {doc && (
          <a aria-label={`Document: ${doc.title}`} className={`${styles.stat} ${styles.wide}`} data-tip={doc.title} href={docHref(doc)} rel="noopener noreferrer" target="_blank">
            <FileText />
          </a>
        )}
        {tasks > 0 && (
          <button aria-label={`${plural(tasks, 'open task')} linked to ${title}`} className={styles.stat} data-tip={plural(tasks, 'open task')} onClick={e => on.tasks(e.currentTarget, page)} type="button">
            <ListTodo />
            {tasks}
          </button>
        )}
        <button aria-haspopup="menu" aria-label={`Classifications of ${title}`} className={`${styles.labels} ${styles.wide}`} data-empty={!names} onClick={e => on.label(e.currentTarget, page)} type="button">
          <span>{names || 'Classify'}</span>
        </button>
        <span className={styles.ends}>
          <span className={styles.when} data-tip={`Edited ${timeAgo(page.updatedAt)}`}>
            {shortDate(noteDateOf(page))}
          </span>
          <span className={styles.tools}>
            <PinButton className={styles.wide} label={title} onToggle={() => on.pin(page)} pinned={!!page.isPinned} tip="Pin to the top" />
            <button aria-expanded={isOut} aria-label={`Details of ${title}`} className={`${ui.iconBtn} ${styles.wide}`} data-tip="Date, document and more" onClick={() => on.out(page)} type="button">
              <ChevronDown data-turn />
            </button>
            <button aria-haspopup="menu" aria-label={`More for ${title}`} className={ui.iconBtn} onClick={e => on.menu(e, page)} type="button">
              <MoreHorizontal />
            </button>
          </span>
        </span>
      </div>
      {children}
    </li>
  );
});

/** Notes on a vendor, project or person: find, sort, label and arrange them. */
export default function PageNotes({
  actions,
  classes,
  decisions,
  documents,
  emptyText,
  loading,
  meetingPrefix,
  notebookId,
  onAddPage,
  onConvertToDecision,
  onMovePage,
  onOpenDecision,
  onOpenPage,
  onReorderPages,
  onUpdateNotebook,
  pages,
  sort,
  vendor,
}: Props) {
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState(ALL);
  const [opened, setOpened] = useState<string | null>(null);
  const [labelling, setLabelling] = useState<{anchor: HTMLElement; id: string} | null>(null);
  const [naming, setNaming] = useState<{anchor: HTMLElement; id: string} | null>(null);
  const [linking, setLinking] = useState<{anchor: Anchor; id: string} | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const {menu, open} = useMenu();
  const {elements, openId, openPageMenu} = usePageMenu({actions, notebookId, onMovePage});
  const tasks = useNoteTaskCounts();

  const known = useMemo(() => new Map(classes.map(c => [String(c._id), c])), [classes]);
  const labelsOf = useMemo(() => new Map(pages.map(p => [String(p._id), classesOf(p, known).map(id => known.get(id) as INoteClass)])), [known, pages]);
  const counts = useMemo(() => {
    const map: Record<string, number> = {[NONE]: 0};
    pages.forEach(p => {
      const own = classesOf(p, known);
      (own.length ? own : [NONE]).forEach(id => (map[id] = (map[id] || 0) + 1));
    });
    return map;
  }, [known, pages]);
  const madeFrom = useMemo(() => {
    const map = new Map<string, ProjectDecision[]>();
    decisions?.forEach(d => d.noteId && map.set(d.noteId, [...(map.get(d.noteId) || []), d]));
    return map;
  }, [decisions]);
  // A classification that was just taken away can't be the one that is shown
  const shown = only === ALL || only === NONE || known.has(only) ? only : ALL;
  const words = query.trim().toLowerCase();
  const {groups, ids} = useMemo(() => {
    const found = pages.filter(p => {
      const own = classesOf(p, known);
      if (shown === NONE ? own.length : shown !== ALL && !own.includes(shown)) return false;
      return !words || (p.title || '').toLowerCase().includes(words) || noteSnippet(p, 20_000).toLowerCase().includes(words);
    });
    const list = groupNotes(found, sort, classes, known);
    return {groups: list, ids: list.flatMap(g => g.pages.map(p => String(p._id)))};
  }, [classes, known, pages, shown, sort, words]);

  const canDrag = sort === 'custom' && !words && ids.length > 1;
  const sensors = useSensors(
    useSensor(MouseSensor, {activationConstraint: {distance: 4}}),
    useSensor(TouchSensor, {activationConstraint: {delay: 200, tolerance: 6}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  );
  const onDragEnd = ({active, over}: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const byId = new Map(pages.map(p => [String(p._id), p]));
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    // The places of the notes that aren't shown right now stay theirs
    const isMoved = new Set(ids);
    let next = 0;
    onReorderPages(pages.map(p => (isMoved.has(String(p._id)) ? (byId.get(moved[next++]) as INotePage) : p)));
  };

  // ─── What can be done with one ─────────────────────────────────────────────
  const update = (page: INotePage, changes: Partial<INotePage>) => void actions.updatePage(String(page._id), changes);
  const label = (page: INotePage, list: string[]) => update(page, {noteClass: list[0] || null, noteClasses: list});
  /** Adds a classification to the notebook. Answers with its id, or nothing when that failed. */
  const makeClass = async (name: string) => {
    const same = (c: INoteClass) => c.name.toLowerCase() === name.toLowerCase();
    const there = classes.find(same);
    if (there) return String(there._id);
    try {
      const saved = await onUpdateNotebook({noteClasses: [...classes, {color: CLASS_COLORS[classes.length % CLASS_COLORS.length], name}]});
      const made = (saved || []).find(same);
      return made && String(made._id);
    } catch {
      notify(`“${name}” couldn’t be added. Try again.`, {tone: 'error'});
      return undefined;
    }
  };

  const now = useRef({decisions: madeFrom, onOpenDecision, onOpenPage, open, pages, sort});
  now.current = {decisions: madeFrom, onOpenDecision, onOpenPage, open, pages, sort};
  const startLinking = useCallback((anchor: Anchor, page: INotePage) => setLinking(at => (at && at.anchor === anchor ? null : {anchor, id: String(page._id)})), []);
  const toggleOut = useCallback((page: INotePage) => setOpened(id => (id === String(page._id) ? null : String(page._id))), []);
  const more = (e: React.MouseEvent, page: INotePage) => {
    const anchor = e.currentTarget as HTMLElement;
    openPageMenu(e, page as PageEntry, {
      around: pages as PageEntry[],
      extra: [
        {Icon: Tags, label: 'Classifications', onSelect: () => setLabelling({anchor, id: String(page._id)})},
        {Icon: ListCollapse, label: 'Details', onSelect: () => toggleOut(page)},
        {Icon: ListTodo, label: 'Link tasks', onSelect: () => startLinking(anchor, page)},
        !!onConvertToDecision && {Icon: Gavel, label: 'Convert to decision', onSelect: () => onConvertToDecision(page)},
      ],
      isSorted: sort !== 'custom',
    });
  };
  const moreNow = useRef(more);
  moreNow.current = more;
  // These never change, so a line is only drawn again when its note does
  const on = useMemo<LineProps['on']>(
    () => ({
      decision: (e, page) => {
        const list = now.current.decisions.get(String(page._id)) || [];
        if (list.length === 1) now.current.onOpenDecision?.(list[0]._id);
        else now.current.open(e, list.map((d): MenuEntry => ({Icon: Gavel, label: d.title, onSelect: () => now.current.onOpenDecision?.(d._id)})), `Decisions from ${page.title}`, 'end');
      },
      label: (anchor, page) => setLabelling(at => (at?.anchor === anchor ? null : {anchor, id: String(page._id)})),
      menu: (e, page) => moreNow.current(e, page),
      open: (e, page) => followLink(e, () => now.current.onOpenPage(String(page._id))),
      out: toggleOut,
      pin: page => void actions.updatePage(String(page._id), {isPinned: !page.isPinned}),
      tasks: startLinking,
    }),
    [actions, startLinking, toggleOut],
  );

  // ─── New ones ──────────────────────────────────────────────────────────────
  const today = (options: Intl.DateTimeFormatOptions) => new Date().toLocaleDateString('en-US', {day: 'numeric', month: 'short', ...options});
  const addNote = () => {
    const under = known.get(shown);
    if (under) onAddPage(`${under.name} – ${today({})}`, {noteClass: shown, noteClasses: [shown]});
    else onAddPage('New note');
  };
  /** Dated, with headings to fill in, and filed under Meetings when there is such a thing. */
  const addMeeting = () => {
    const date = today({year: 'numeric'});
    const title = `${meetingPrefix} – ${date}`;
    const kind = classes.find(c => /meeting/i.test(c.name));
    onAddPage(title, {...(kind && {noteClass: String(kind._id), noteClasses: [String(kind._id)]}), noteDate: new Date(), tabs: [{content: meetingNoteHtml(title, date), order: 0, title: 'Meeting'}] as INotePage['tabs']});
  };

  const details = (page: INotePage) => {
    const doc = documents.find(d => d._id && d._id === page.relatedDocumentId);
    const made = madeFrom.get(String(page._id)) || [];
    return (
      <div className={styles.under}>
        <dl className={styles.facts}>
          <div>
            <dt>Date</dt>
            <dd>
              <InlineField display={shortDate(noteDateOf(page))} label="Date" onSave={day => update(page, {noteDate: (dateInputToIso(day) as unknown as Date) || null})} placeholder="Add a date" type="date" value={isoToDateInput(String(noteDateOf(page)))} />
            </dd>
          </div>
          {documents.some(d => d._id) && (
            <div>
              <dt>Document</dt>
              <dd>
                <ChipMenu
                  empty="Choose one"
                  label="Related document"
                  onChange={id => update(page, {relatedDocumentId: id || null})}
                  options={[...(doc ? [{id: '', label: 'None'}] : []), ...documents.filter(d => d._id).map(d => ({id: String(d._id), label: d.title}))]}
                  value={doc ? String(doc._id) : ''}
                />
              </dd>
            </div>
          )}
        </dl>
        {(doc || made.length > 0) && (
          <div className={styles.links}>
            {doc && (
              <a className={styles.related} href={docHref(doc)} rel="noopener noreferrer" target="_blank">
                <FileText />
                <span>{doc.title}</span>
              </a>
            )}
            {made.map(d => (
              <button className={styles.related} key={d._id} onClick={() => onOpenDecision?.(d._id)} type="button">
                <Gavel />
                <span>{d.title}</span>
              </button>
            ))}
          </div>
        )}
        <small>
          Created {shortDate(page.createdAt)} · edited {timeAgo(page.updatedAt)}
        </small>
      </div>
    );
  };

  const find = (id?: string) => pages.find(p => String(p._id) === id);
  const labelled = find(labelling?.id);
  const linked = find(linking?.id);
  const chip = (id: string, name: string, n: number, color?: string) => (
    <button aria-pressed={shown === id} key={id} onClick={() => setOnly(shown === id ? ALL : id)} type="button">
      {id !== ALL && <i style={color ? {background: color} : undefined} />}
      {name} <small>{n}</small>
    </button>
  );
  const order = NOTE_SORTS.find(s => s.id === sort) || NOTE_SORTS[0];

  return (
    <section aria-label="Notes" className={styles.part}>
      <div className={styles.bar}>
        <h2>
          Notes
          {pages.length > 0 && <small>{pages.length}</small>}
        </h2>
        <span className={styles.gap} />
        {pages.length > 1 && (
          <button
            aria-haspopup="menu"
            aria-label={`Sort notes: ${order.label}`}
            className={ui.btn}
            onClick={e => open(e, NOTE_SORTS.map(s => ({checked: s.id === order.id, label: s.label, onSelect: () => void onUpdateNotebook({noteSort: s.id}).catch(() => notify('The order couldn’t be saved.', {tone: 'error'}))})), 'Sort notes', 'end')}
            type="button">
            <ArrowDownUp />
            <span className={styles.wide}>{order.label}</span>
          </button>
        )}
        <button className={`${ui.btn} ${ui.outline}`} data-tip="Dated today, with headings to fill in" onClick={addMeeting} type="button">
          <CalendarPlus /> Meeting note
        </button>
        <button className={`${ui.btn} ${ui.primary}`} onClick={addNote} type="button">
          <Plus /> New note
        </button>
      </div>
      {(pages.length > 0 || classes.length > 0) && (
        <div className={styles.picks}>
          {classes.length > 0 && (
            <div aria-label="Show" className={styles.slide} role="group">
              {chip(ALL, 'All', pages.length)}
              {classes.map(c => chip(String(c._id), c.name, counts[String(c._id)] || 0, c.color))}
              {counts[NONE] > 0 && chip(NONE, 'Unclassified', counts[NONE])}
            </div>
          )}
          {classes.length > 0 ? (
            <button aria-label="Edit classifications" className={ui.iconBtn} data-tip="Edit classifications" onClick={() => setIsEditing(true)} type="button">
              <Tags />
            </button>
          ) : (
            <button className={ui.btn} onClick={() => setIsEditing(true)} type="button">
              <Tags /> Add classifications
            </button>
          )}
          {pages.length > 1 && (
            <label className={ui.search}>
              <Search />
              <input
                aria-label="Search these notes"
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape' && query) setQuery('');
                }}
                placeholder="Search these notes"
                type="search"
                value={query}
              />
              {query && (
                <button aria-label="Clear search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
                  <X />
                </button>
              )}
            </label>
          )}
        </div>
      )}
      {loading && !pages.length ? (
        <Bones label="Loading notes" />
      ) : !pages.length ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : !ids.length ? (
        <p className={styles.empty}>
          No notes match.{' '}
          <button
            className={styles.link}
            onClick={() => {
              setQuery('');
              setOnly(ALL);
            }}
            type="button">
            Show all notes
          </button>
        </p>
      ) : (
        <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd} sensors={sensors}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {groups.map(group => (
              <React.Fragment key={group.id}>
                {group.name && (
                  <h3 className={styles.group}>
                    <i style={group.class && {background: group.class.color}} />
                    {group.name} <small>{group.pages.length}</small>
                  </h3>
                )}
                <ul className={styles.items}>
                  {group.pages.map(page => {
                    const id = String(page._id);
                    return (
                      <Line
                        canDrag={canDrag}
                        classes={labelsOf.get(id) || []}
                        decisions={madeFrom.get(id)}
                        document={page.relatedDocumentId ? documents.find(d => d._id === page.relatedDocumentId) : undefined}
                        href={placeToHash({categoryId: notebookId, pageId: id, sectionId: vendor._id})}
                        isMenuOpen={openId === id || labelling?.id === id || linking?.id === id || naming?.id === id}
                        isOut={opened === id}
                        key={id}
                        on={on}
                        page={page}
                        tasks={tasks[id] || 0}>
                        {opened === id && details(page)}
                      </Line>
                    );
                  })}
                </ul>
              </React.Fragment>
            ))}
          </SortableContext>
        </DndContext>
      )}
      {menu}
      {elements}
      {labelling && labelled && (
        <Menu
          align="end"
          anchor={labelling.anchor}
          entries={[
            ...classes.map((c): MenuEntry => {
              const id = String(c._id);
              const own = classesOf(labelled, known);
              return {checked: own.includes(id), dot: c.color, label: c.name, onSelect: () => label(labelled, own.includes(id) ? own.filter(x => x !== id) : [...own, id]), stays: true};
            }),
            classes.length > 0 && {kind: 'separator'},
            {Icon: Plus, label: 'New classification…', onSelect: () => setNaming(labelling)},
            classes.length > 0 && {Icon: Tags, label: 'Edit classifications…', onSelect: () => setIsEditing(true)},
          ]}
          label={`Classifications of ${labelled.title || 'Untitled'}`}
          onClose={() => setLabelling(null)}
        />
      )}
      {naming && (
        <AskText
          align="end"
          anchor={naming.anchor}
          label="New classification"
          onClose={() => setNaming(null)}
          onDone={async name => {
            const id = await makeClass(name.slice(0, 40));
            const page = now.current.pages.find(p => String(p._id) === naming.id);
            if (!id || !page) return;
            const own = classesOf(page, new Map([...known, [id, {} as INoteClass]]));
            if (!own.includes(id)) label(page, [...own, id]);
          }}
          placeholder="Reviews, contracts, ideas…"
        />
      )}
      {linking && linked && <LinkTasks align="end" anchor={linking.anchor} note={{id: String(linked._id), title: linked.title || 'Untitled'}} onClose={() => setLinking(null)} vendor={vendor} />}
      {isEditing && <ClassWindow classes={classes} counts={counts} onClose={() => setIsEditing(false)} onSave={noteClasses => onUpdateNotebook({noteClasses})} />}
    </section>
  );
}
