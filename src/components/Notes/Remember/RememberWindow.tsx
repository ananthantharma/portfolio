'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {Lightbulb, Search, Trash2, X} from 'lucide-react';
import dynamic from 'next/dynamic';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {api} from '../../Tasks/api';
import type {CaptureSeed} from '../../Tasks/CaptureModal';
import {uploadToDrive} from '../../Tasks/TaskAttachments';
import {copyToClipboard} from '../../Tasks/TaskExtras';
import type {Task} from '../../Tasks/types';
import {notify} from '../shell/feedback';
import {useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import Window, {type Pasted} from '../shell/Window';
import {useMedia} from '../useMedia';
import Composer, {type ComposerHandle, type Draft} from './Composer';
import ParkedRow, {type RowActions} from './ParkedRow';
import styles from './Remember.module.css';
import {addFiles, changeWords, dayLabel, fileUrl, isPicture, keepLocal, listParked, park, type Parked, readFile, removeFile, removeParked, tooBig, tooBigText} from './store';

const CaptureModal = dynamic(() => import('../../Tasks/CaptureModal'), {ssr: false});
const PictureViewer = dynamic(() => import('../shell/PictureViewer'), {ssr: false});
const TaskPageWindow = dynamic(() => import('../../Tasks/TaskPage'), {ssr: false});

/** As long as "Deleted, Undo" is shown. */
const UNDO_MS = 7000;
const REFRESH_MS = 30_000;
const MANY = 8;
const words = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

/**
 * Remember: park words, pictures or any file in a second, and sort them when there is time. It lies
 * beside the page, and the phone app shares the same list.
 */
export default function RememberWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const [items, setItems] = useState<Parked[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDown, setIsDown] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<{id: string; text: string} | null>(null);
  const [shown, setShown] = useState<{at: number; id: string} | null>(null);
  const [sorting, setSorting] = useState<{item: Parked; seed: CaptureSeed} | null>(null);
  const [task, setTask] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const isTouch = useMedia('(pointer: coarse)');
  const {menu, open: openMenu} = useMenu();

  const composer = useRef<ComposerHandle>(null);
  const draft = useRef<Draft>({files: [], words: ''});
  const input = useRef<HTMLInputElement>(null);
  const addTo = useRef<Parked | null>(null);

  // ─── The list ──────────────────────────────────────────────────────────────
  // Counts what was changed here, so a list that was asked for before a change can't undo it
  const changes = useRef(0);
  const doomed = useRef(new Map<string, {at: number; item: Parked; timer: ReturnType<typeof setTimeout>}>());
  const put = useCallback((change: (now: Parked[]) => Parked[]) => {
    changes.current += 1;
    setItems(now => change(now || []));
  }, []);
  const load = useCallback(async () => {
    try {
      for (let at = -1; at !== changes.current; ) {
        at = changes.current;
        const data = await listParked();
        if (at !== changes.current) continue;
        setItems(now => [...(now || []).filter(item => item.isSaving), ...data.filter(item => !doomed.current.has(item.id))]);
      }
      setIsDown(null);
    } catch (cause) {
      setIsDown(words(cause));
    }
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    void load();
    // What the phone parks meanwhile shows up here
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isOpen, load]);

  // ─── Deleting: for real once "Undo" is gone, or when the page is left ──────
  const finish = useCallback(
    (id: string, isLeaving = false) => {
      const gone = doomed.current.get(id);
      if (!gone) return;
      clearTimeout(gone.timer);
      removeParked(id, isLeaving)
        .then(() => doomed.current.delete(id))
        .catch(cause => {
          doomed.current.delete(id);
          put(now => [...now.slice(0, gone.at), gone.item, ...now.slice(gone.at)]);
          notify(`It wasn’t deleted. ${words(cause)}`, {tone: 'error'});
        });
    },
    [put],
  );
  useEffect(() => {
    const waiting = doomed.current;
    const leave = () => waiting.forEach((_, id) => finish(id, true));
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [finish]);
  const remove = (item: Parked) => {
    const at = (items || []).findIndex(each => each.id === item.id);
    put(now => now.filter(each => each.id !== item.id));
    doomed.current.set(item.id, {at, item, timer: setTimeout(() => finish(item.id), UNDO_MS)});
    notify('Deleted', {
      action: {
        label: 'Undo',
        run: () => {
          const gone = doomed.current.get(item.id);
          if (!gone) return;
          clearTimeout(gone.timer);
          doomed.current.delete(item.id);
          put(now => [...now.slice(0, at), item, ...now.slice(at)]);
        },
      },
    });
  };

  // ─── Parking and changing ──────────────────────────────────────────────────
  const onPark = async ({files, words: text}: Draft) => {
    const id = `new-${Date.now()}-${Math.random()}`;
    const now = new Date().toISOString();
    const held = files.map((file, i) => ({id: `${id}-${i}`, mime: file.type, name: file.name || 'Picture', size: file.size}));
    held.forEach((each, i) => keepLocal(each.id, files[i]));
    setError(null);
    put(all => [{clientId: null, createdAt: now, files: held, id, isSaving: true, text, updatedAt: now}, ...all]);
    try {
      const {item, left} = await park(text, files);
      item.files.forEach((file, i) => files[i] && keepLocal(file.id, files[i]));
      put(all => all.map(each => (each.id === id ? item : each)));
      if (left.length) setError(`${left.map(file => `“${file.name}”`).join(' and ')} didn’t arrive. Add ${left.length > 1 ? 'them' : 'it'} again.`);
    } catch (cause) {
      put(all => all.filter(each => each.id !== id));
      setError(`Not saved. ${words(cause)}`);
      // Back into the box, unless the next thing is already in it
      if (!draft.current.words.trim() && !draft.current.files.length) {
        draft.current = {files, words: text};
        composer.current?.put(draft.current);
      } else notify(`“${(text || files[0].name).slice(0, 60)}” wasn’t saved.`, {action: {label: 'Try again', run: () => void onPark({files, words: text})}, tone: 'error'});
    }
  };
  /** Shows the change at once, and takes it back when it can't be saved. */
  const save = async (item: Parked, next: Parked, send: () => Promise<Parked | void>, doing?: string) => {
    if (doing) setBusy({id: item.id, text: doing});
    setError(null);
    put(all => all.map(each => (each.id === item.id ? next : each)));
    try {
      const saved = await send();
      if (saved) put(all => all.map(each => (each.id === item.id ? saved : each)));
    } catch (cause) {
      put(all => all.map(each => (each.id === item.id ? item : each)));
      setError(words(cause));
    } finally {
      setBusy(null);
    }
  };
  const giveFiles = (item: Parked, files: File[]) => {
    const big = files.find(tooBig);
    if (big) setError(tooBigText(big));
    else if (files.length && !item.isSaving) void save(item, item, () => addFiles(item.id, files), 'Adding…');
  };

  // ─── Sorting: the AI makes a task of it, and it leaves the list ────────────
  const makeTask = async (item: Parked) => {
    const picture = item.files.find(isPicture);
    setBusy({id: item.id, text: 'Reading it…'});
    const file = picture ? await readFile(item, picture).catch(() => null) : null;
    setBusy(null);
    setSorting({item, seed: {file, text: item.text || item.files.map(each => each.name).join('\n')}});
  };
  const onMade = async (item: Parked, made: Task) => {
    const open = {label: 'Open', run: () => setTask(made._id)};
    setSorting(null);
    try {
      for (let i = 0; i < item.files.length; i += 1) {
        setBusy({id: item.id, text: item.files.length > 1 ? `Moving file ${i + 1} of ${item.files.length}…` : 'Moving the file…'});
        await api.addAttachment(made._id, await uploadToDrive(await readFile(item, item.files[i])));
      }
    } catch {
      notify('The task is made. Its files stay in Remember, because Google Drive didn’t take them.', {action: open, tone: 'error'});
      return;
    } finally {
      setBusy(null);
    }
    put(all => all.filter(each => each.id !== item.id));
    removeParked(item.id).catch(() => void load());
    notify(`Made a task: ${made.title}`, {action: open});
  };

  // The rows get the same functions every time, so typing in one doesn't draw the others again
  const handlers: RowActions = {
    addFiles: giveFiles,
    change: (item, text) => {
      setEditing(null);
      const next = text?.trim();
      if (next === undefined || next === item.text) return;
      if (next || item.files.length) void save(item, {...item, text: next}, () => changeWords(item.id, next));
      else remove(item);
    },
    chooseFiles: item => {
      addTo.current = item;
      input.current?.click();
    },
    copy: item => {
      copyToClipboard(item.text);
      notify('Copied');
    },
    edit: item => setEditing(item.id),
    makeTask: item => void makeTask(item),
    menu: (e, entries) => openMenu(e, entries, 'What to do with it', 'end'),
    remove,
    removeFile: (item, file) => void save(item, {...item, files: item.files.filter(each => each.id !== file.id)}, () => removeFile(item.id, file.id).then(() => undefined)),
    show: (item, at) => setShown({at, id: item.id}),
  };
  const latest = useRef(handlers);
  latest.current = handlers;
  const on = useMemo(() => {
    const names = Object.keys(latest.current) as (keyof RowActions)[];
    return Object.fromEntries(names.map(name => [name, (...args: unknown[]) => (latest.current[name] as (...all: unknown[]) => void)(...args)])) as unknown as RowActions;
  }, []);

  const days = useMemo(() => {
    const asked = query.trim().toLowerCase();
    const groups: {items: Parked[]; label: string}[] = [];
    for (const item of items || []) {
      if (asked && !`${item.text} ${item.files.map(file => file.name).join(' ')}`.toLowerCase().includes(asked)) continue;
      const label = dayLabel(item.createdAt);
      if (groups[groups.length - 1]?.label === label) groups[groups.length - 1].items.push(item);
      else groups.push({items: [item], label});
    }
    return groups;
  }, [items, query]);

  const layers = (
    <>
      {sorting && <CaptureModal onClose={() => setSorting(null)} onCreated={made => void onMade(sorting.item, made)} seed={sorting.seed} />}
      {task && <TaskPageWindow onClose={() => setTask(null)} taskId={task} />}
    </>
  );
  if (!isOpen) return layers;

  const onPaste = (e: Pasted) => {
    const files = Array.from(e.clipboardData?.files || []);
    const text = e.clipboardData?.getData('text/plain').trim();
    const isField = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    // Copied cells come as text and as a picture of them: in a field, the text is meant
    if (isField && (!files.length || text)) return;
    if (files.length) {
      const item = editing && items?.find(each => each.id === editing);
      if (item) giveFiles(item, files);
      else composer.current?.add(files);
    } else if (text) composer.current?.put({files: draft.current.files, words: [draft.current.words, text].filter(Boolean).join('\n')});
    else return;
    e.preventDefault();
  };
  const viewed = shown && items?.find(item => item.id === shown.id);
  const pictures = viewed ? viewed.files.filter(isPicture) : [];
  const count = items?.length || 0;

  return (
    <>
      <Window
        Icon={Lightbulb}
        height="min(700px, 86dvh)"
        isFree
        label="Remember"
        onClose={onClose}
        onPaste={onPaste}
        subtitle="Park it now, sort it later. Your phone shares this list."
        title="Remember"
        width="600px">
        <div
          className={styles.body}
          data-over={isOver}
          onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
          }}
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setIsOver(true);
          }}
          onDrop={e => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            composer.current?.add(Array.from(e.dataTransfer.files));
          }}
          onDropCapture={() => setIsOver(false)}>
          <Composer draft={draft} onError={setError} onPark={next => void onPark(next)} ref={composer} />
          {(error || (isDown && !items)) && (
            <p className={styles.error} role="alert">
              {error || isDown}
              {!items && (
                <button className={`${ui.btn} ${ui.outline}`} onClick={() => void load()} type="button">
                  Try again
                </button>
              )}
            </p>
          )}
          {count >= MANY && (
            <label className={`${ui.search} ${styles.filter}`}>
              <Search />
              <input aria-label="Filter" onChange={e => setQuery(e.target.value)} placeholder={`Filter ${count} things`} type="search" value={query} />
              {query && (
                <button aria-label="Clear the filter" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
                  <X />
                </button>
              )}
            </label>
          )}
          <div className={styles.list}>
            {!items && !isDown && (
              <div aria-label="Loading" className={styles.loading} role="status">
                <i />
                <i />
                <i />
              </div>
            )}
            {items?.length === 0 && (
              <div className={styles.empty}>
                <b>Nothing parked</b>
                <p>Type above, or paste or drop a picture or a file anywhere in this window. What you park on your phone shows up here too.</p>
              </div>
            )}
            {count > 0 && !days.length && (
              <div className={styles.empty}>
                <b>Nothing matches “{query.trim()}”</b>
              </div>
            )}
            {days.map(day => (
              <section key={day.label}>
                <h3>{day.label}</h3>
                <ul>
                  {day.items.map(item => (
                    <ParkedRow busy={busy?.id === item.id ? busy.text : undefined} isEditing={editing === item.id} isTouch={isTouch} item={item} key={item.id} on={on} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <input
            hidden
            multiple
            onChange={e => {
              const picked = Array.from(e.target.files || []);
              e.target.value = '';
              if (addTo.current) giveFiles(addTo.current, picked);
            }}
            ref={input}
            type="file"
          />
        </div>
        {menu}
      </Window>
      {viewed && shown && pictures[shown.at] && (
        <PictureViewer
          actions={
            !viewed.isSaving && (
              <button
                aria-label="Remove this picture"
                onClick={() => {
                  on.removeFile(viewed, pictures[shown.at]);
                  if (pictures.length === 1) setShown(null);
                  else setShown({...shown, at: Math.min(shown.at, pictures.length - 2)});
                }}
                title="Remove this picture"
                type="button">
                <Trash2 />
              </button>
            )
          }
          at={shown.at}
          onAt={at => setShown({...shown, at})}
          onClose={() => setShown(null)}
          pictures={pictures.map(file => ({name: file.name, src: fileUrl(viewed, file)}))}
        />
      )}
      {layers}
    </>
  );
}
