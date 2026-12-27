'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one short list, drawn only while open */
import {ArrowUturnLeftIcon, BookOpenIcon, ClockIcon, DocumentPlusIcon, DocumentTextIcon, FolderIcon, HomeIcon, MagnifyingGlassIcon, PlusIcon, SparklesIcon, XMarkIcon} from '@heroicons/react/24/outline';
import React, {useEffect, useId, useMemo, useRef, useState} from 'react';

import {NOWHERE} from '@/lib/notes/place';
import {server} from '@/lib/notes/server';
import type {INoteCategory} from '@/models/NoteCategory';
import type {INotePage} from '@/models/NotePage';

import {askAI, DEFAULT_MODEL} from './ai/ask';
import styles from './NotesSearch.module.css';
import type {RecentPage} from './recents';
import {useLayer} from './shell/backCloses';
import {IconType} from './shell/Menu';
import {timeAgo} from './shell/time';
import {matchesTool, ToolId, TOOLS} from './shell/tools';
import ui from './shell/ui.module.css';
import {idOf, NotesActions} from './useNotes';

interface Row {
  Icon: IconType;
  hint?: string;
  key: string;
  label: string;
  run: () => void;
  /** Stays open after choosing it */
  stays?: boolean;
  where?: string;
}

const has = (text: string, query: string) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => text.toLowerCase().includes(word));

/** The matched letters stand out. */
function Marked({query, text}: {query: string; text: string}) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text}</>;
  const pattern = new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

/** Search everything by typing: notes, sections, notebooks, tools and actions. */
export default function NotesSearch({
  actions,
  categories,
  initialQuery = '',
  isAdmin,
  note,
  onClose,
  onNewTask,
  onOpenTool,
  recents,
}: {
  actions: NotesActions;
  categories: INoteCategory[];
  initialQuery?: string;
  isAdmin: boolean;
  /** The open note, for "Summarize this note" */
  note?: INotePage;
  onClose: () => void;
  onNewTask: () => void;
  onOpenTool: (id: ToolId) => void;
  recents: RecentPage[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{items: INotePage[]; query: string} | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [summary, setSummary] = useState<{isLoading: boolean; text: string} | null>(null);
  const words = query.trim();

  useLayer(onClose);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    if (!words) {
      setIsSearching(false);
      return;
    }
    const stop = new AbortController();
    setIsSearching(true);
    const timer = setTimeout(() => {
      server
        .get<INotePage[]>(`/api/notes/pages?search=${encodeURIComponent(words)}&summary=titles`, {signal: stop.signal})
        .then(items => {
          setFound({items, query: words});
          setHasFailed(false);
          setIsSearching(false);
        })
        .catch(() => {
          if (stop.signal.aborted) return;
          setHasFailed(true);
          setIsSearching(false);
        });
    }, 140);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [words]);

  const summarize = async () => {
    const text = (note?.tabs || []).map(tab => tab.content || '').join('\n') || note?.content || '';
    if (!text || summary?.isLoading) return;
    setSummary({isLoading: true, text: ''});
    try {
      const answer = await askAI({
        model: DEFAULT_MODEL,
        prompt: `Summarize the following note in 2-3 concise bullet points. Be specific and actionable.\n\nTitle: ${note?.title || 'Untitled'}\n\nContent:\n${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 6000)}`,
      });
      setSummary({isLoading: false, text: answer});
    } catch {
      setSummary({isLoading: false, text: 'The summary couldn’t be made. Try again in a moment.'});
    }
  };

  const notebookName = useMemo(() => new Map(categories.map(notebook => [String(notebook._id), notebook.name])), [categories]);
  const commands: Array<Row & {words?: string}> = [
    {key: 'new', label: 'New note', Icon: DocumentPlusIcon, run: () => void actions.newNote(), words: 'create page add', hint: 'Here'},
    {key: 'quick', label: 'Quick note', Icon: DocumentPlusIcon, run: () => void actions.quickNote(), words: 'create page add blank', hint: 'Other Notes'},
    {key: 'task', label: 'New task', Icon: PlusIcon, run: onNewTask, words: 'create to do add'},
    ...(note ? [{key: 'sum', label: 'Summarize this note', Icon: SparklesIcon, run: () => void summarize(), stays: true, words: 'ai gemini summary'}] : []),
    {key: 'home', label: 'Notes home', Icon: HomeIcon, run: () => actions.go(NOWHERE), words: 'dashboard start'},
    {key: 'site', label: 'Website home', Icon: ArrowUturnLeftIcon, run: () => window.location.assign('/'), words: 'dashboard leave exit'},
  ];

  const fromServer = (item: INotePage): Row => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = item as any;
    const key = String(item._id);
    if (raw.type === 'section') {
      const isSection = String(raw.title).startsWith('[Section]');
      const label = String(raw.title).replace(/^\[(Section|Notebook)\]\s*/, '');
      return {key: `s${key}`, label, Icon: isSection ? FolderIcon : BookOpenIcon, run: () => actions.openResult(item), where: isSection ? notebookName.get(String(idOf(raw.sectionId?.categoryId))) : undefined};
    }
    const where = raw.sectionId ? [notebookName.get(String(idOf(raw.sectionId.categoryId))), raw.sectionId.name] : [raw.categoryId?.name];
    return {key, label: item.title || 'Untitled', Icon: DocumentTextIcon, run: () => actions.openResult(item), where: where.filter(Boolean).join(' › ')};
  };

  const groups: Array<{label: string; rows: Row[]}> = words
    ? (() => {
        const notebooks = categories.filter(notebook => has(notebook.name, words));
        const results = (found?.items || []).filter(item => !String(item.title).startsWith('[Notebook]'));
        return [
          {
            label: 'Notebooks',
            rows: notebooks.map(notebook => ({key: `n${notebook._id}`, label: notebook.name, Icon: BookOpenIcon, run: () => actions.go({...NOWHERE, categoryId: String(notebook._id)})})),
          },
          {label: 'Notes', rows: results.slice(0, 40).map(fromServer)},
          {
            label: 'Tools',
            rows: TOOLS.filter(tool => (isAdmin || !tool.admin) && matchesTool(tool, words)).map(tool => ({key: `t${tool.id}`, label: tool.label, Icon: tool.Icon, run: () => onOpenTool(tool.id), where: tool.hint})),
          },
          {label: 'Actions', rows: commands.filter(command => has(`${command.label} ${command.words || ''}`, words))},
        ];
      })()
    : [
        {
          label: 'Recent',
          rows: recents.slice(0, 6).map(page => ({
            key: page.id,
            label: page.title,
            Icon: ClockIcon,
            run: () => actions.go({categoryId: page.categoryId, pageId: page.id, sectionId: page.sectionId || null}),
            where: [page.categoryName, page.sectionName].filter(Boolean).join(' › '),
            hint: timeAgo(page.timestamp),
          })),
        },
        {label: 'Actions', rows: commands},
      ];
  const shown = groups.filter(group => group.rows.length);
  const flat = shown.flatMap(group => group.rows);
  const at = Math.min(active, flat.length - 1);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (!row.stays) onClose();
    row.run();
  };
  const step = (to: number) => {
    const next = (to + flat.length) % flat.length;
    setActive(next);
    list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({block: 'nearest'});
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!flat.length) return;
    if (e.key === 'ArrowDown') step(at + 1);
    else if (e.key === 'ArrowUp') step(at - 1);
    else if (e.key === 'Enter') choose(flat[at]);
    else return;
    e.preventDefault();
  };

  let index = -1;
  return (
    <dialog
      aria-label="Search"
      className={styles.palette}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      ref={dialog}>
      <div className={styles.head}>
        <MagnifyingGlassIcon data-busy={isSearching} />
        <input
          aria-activedescendant={flat.length ? `${listId}-${at}` : undefined}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={flat.length > 0}
          aria-label="Search notes, notebooks and tools"
          autoComplete="off"
          autoFocus
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search notes, notebooks and tools"
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
        <kbd className={ui.kbd}>Esc</kbd>
        <button aria-label="Close" className={`${ui.iconBtn} ${styles.close}`} onClick={onClose} type="button">
          <XMarkIcon />
        </button>
      </div>
      {summary && (
        <div aria-live="polite" className={styles.summary}>
          <SparklesIcon />
          {summary.isLoading ? <p>Reading “{note?.title}”…</p> : <p>{summary.text}</p>}
        </div>
      )}
      <div aria-label="Results" className={styles.list} id={listId} ref={list} role="listbox">
        {shown.map(group => (
          <div aria-label={group.label} key={group.label} role="group">
            <h3>{group.label}</h3>
            {group.rows.map(row => {
              index += 1;
              const i = index;
              return (
                <div
                  aria-selected={i === at}
                  className={styles.row}
                  data-index={i}
                  id={`${listId}-${i}`}
                  key={row.key}
                  onClick={() => choose(row)}
                  onPointerMove={() => i !== at && setActive(i)}
                  role="option">
                  <row.Icon />
                  <strong>
                    <Marked query={words} text={row.label} />
                  </strong>
                  {row.where && <span>{row.where}</span>}
                  {row.hint && <small>{row.hint}</small>}
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length && (
          <p className={styles.none}>
            {isSearching || (words && found?.query !== words && !hasFailed) ? 'Searching…' : hasFailed ? 'Search isn’t answering. Check your connection and try again.' : `Nothing matches “${words}”.`}
          </p>
        )}
      </div>
    </dialog>
  );
}
