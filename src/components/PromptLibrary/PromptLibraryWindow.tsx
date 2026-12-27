'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {ArrowDownUp, ChevronDown, Copy, CopyPlus, FolderInput, Pencil, Pin, PinOff, Plus, Star, Trash2} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import AskText from '../Notes/shell/AskText';
import {notify} from '../Notes/shell/feedback';
import lib from '../Notes/shell/library.module.css';
import {type Anchor, Popover, useMenu} from '../Notes/shell/Menu';
import ui from '../Notes/shell/ui.module.css';
import {useStable} from '../Notes/shell/useStable';
import Window, {type FrameControls} from '../Notes/shell/Window';
import {useMedia} from '../Notes/useMedia';
import Details, {type DetailsHandle} from './Details';
import Head from './Head';
import List from './List';
import PromptForm, {type FormHandle} from './PromptForm';
import {categoryOf, type Draft, emptyIn, filledIn, GENERAL, isInView, isMatch, keepDraft, keepSort, keepView, kept, LONGEST, nameOf, plural, type Prompt, readDraft, readSort, readView, SORTS, type Unsaved, type View, wordsOf} from './prompts';
import styles from './Prompts.module.css';
import Rail from './Rail';
import type {RowActions} from './Row';
import {useKeys} from './useKeys';
import {usePrompts} from './usePrompts';
import {useCategories, useShown} from './useShown';

const draftOf = (p: Prompt): Draft => ({category: categoryOf(p), content: p.content, description: p.description || '', title: p.title});

/** The prompts you use again and again, ready to copy. */
export default function PromptLibraryWindow({onClose}: {onClose: () => void}) {
  return (
    <Window height="min(820px, 92dvh)" label="Prompt library" maxKey="PROMPTS_WINDOW_MAX" onClose={onClose} width="1240px">
      {frame => <Board frame={frame} />}
    </Window>
  );
}

function Board({frame}: {frame: FrameControls}) {
  const {change, error, items, load, remove, rename, save, used} = usePrompts();
  const [view, setView] = useState(readView);
  const [sort, setSort] = useState(readSort);
  const [query, setQuery] = useState('');
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Where the prompt lies over the list instead of beside it, it is there only when it was asked for
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<Unsaved | null>(readDraft);
  const [values, setValues] = useState(kept.values);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toShow, setToShow] = useState<{id: string} | null>(null);
  const [toFill, setToFill] = useState<{id: string} | null>(null);
  const [asking, setAsking] = useState<{anchor: Anchor; done: (name: string) => void} | null>(null);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const {menu, next: nextMenu, open: openMenu} = useMenu();
  const isNarrow = useMedia('(max-width: 760px)');
  const isOver = useMedia('(max-width: 1100px)');
  const isTouch = useMedia('(pointer: coarse)');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const formRef = useRef<FormHandle>(null);
  const details = useRef<DetailsHandle>(null);

  const all = useMemo(() => items || [], [items]);
  const goTo = (next: View) => {
    setView(next);
    keepView(next);
  };
  const shelf = useCategories({all, onView: goTo, rename, view});
  // A category that is gone shows everything
  const isGone = !!items && view.kind === 'category' && !shelf.names.includes(view.name);
  const now = useMemo<View>(() => (isGone ? {kind: 'all'} : view), [isGone, view]);
  const {elsewhere, groups, shown} = useShown({all, isLoaded: !!items, query, sort, view: now});
  const chosen = shown.find(p => p._id === chosenId) || shown[0];
  const isShown = !!chosen && !form && (isOpen || !isOver);

  // ─── What can be done ──────────────────────────────────────────────────────
  const closeForm = () => {
    keepDraft(null);
    setForm(null);
  };
  /** Whether a form that is being filled in agrees to go. */
  const leave = async () => !form || (await formRef.current?.leave()) !== false;
  const reveal = (id: string) => {
    setChosenId(id);
    setToShow({id});
  };
  const look = async (next: View, keepsQuery = false) => {
    setSheet(null);
    if (!(await leave())) return;
    goTo(next);
    setIsOpen(false);
    setChosenId(null);
    if (!keepsQuery) setQuery('');
  };
  const show = async (id: string) => {
    if (!(await leave())) return;
    setChosenId(id);
    setIsOpen(true);
  };
  const write = async (id: string | null, start: Draft) => {
    if (await leave()) setForm({id, start});
  };
  const add = () => void write(null, {category: now.kind === 'category' ? now.name : GENERAL, content: '', description: '', title: ''});
  const edit = (p: Prompt) => {
    setChosenId(p._id);
    void write(p._id, draftOf(p));
  };
  /** A prompt with blanks goes to the first empty one instead of being copied half done, unless that is what was asked for. */
  const copy = async (p: Prompt, {closes = false, isSure = false} = {}) => {
    if (!p.content.trim()) return notify('There is no text to copy yet. Edit the prompt to write it.', {tone: 'error'});
    const empty = emptyIn(p.content, values[p._id]).length;
    if (empty && !isSure) {
      if (!(await leave())) return;
      setChosenId(p._id);
      setIsOpen(true);
      return setToFill({id: p._id});
    }
    try {
      await navigator.clipboard.writeText(filledIn(p.content, values[p._id]));
    } catch {
      return notify('The clipboard can’t be reached. Select the text and copy it instead.', {tone: 'error'});
    }
    used(p._id);
    setCopiedId(p._id);
    notify(empty ? `Copied, with ${plural(empty, 'blank')} left to fill in` : `Copied “${p.title}”`);
    if (closes) frame.close();
  };
  const onSave = async (draft: Draft) => {
    const saved = await save(form?.id || null, draft);
    closeForm();
    // What was saved stays in sight, also when it moved to another category
    if (!isInView(saved, now)) goTo(now.kind === 'category' ? {kind: 'category', name: categoryOf(saved)} : {kind: 'all'});
    if (!isMatch(saved, wordsOf(query))) setQuery('');
    setIsOpen(true);
    reveal(saved._id);
  };
  const duplicate = async (p: Prompt) => {
    try {
      const made = await save(null, {...draftOf(p), title: `${p.title.slice(0, LONGEST.title - 7)} (copy)`});
      if (!isInView(made, now)) goTo({kind: 'category', name: categoryOf(made)});
      if (!isMatch(made, wordsOf(query))) setQuery('');
      reveal(made._id);
    } catch (cause) {
      notify(`No copy was made. ${cause instanceof Error ? cause.message : 'Try again.'}`, {tone: 'error'});
    }
  };
  const drop = (p: Prompt) => {
    const at = shown.findIndex(each => each._id === p._id);
    if (chosen?._id === p._id) setChosenId((shown[at + 1] || shown[at - 1])?._id || null);
    if (form?.id === p._id) closeForm();
    setIsOpen(false);
    remove(p);
  };
  const moveTo = (p: Prompt, category: string) => {
    if (category === categoryOf(p)) return;
    notify(`Moved to ${category}`);
    void change(p._id, {category});
  };
  const toggle = (p: Prompt, what: 'favorite' | 'pinned') => {
    // It moves in the list, and stays the one that is shown
    setChosenId(p._id);
    void change(p._id, {[what]: !p[what]});
  };
  const more = (e: React.MouseEvent, p: Prompt) => {
    const anchor: Anchor = e.type === 'contextmenu' && e.button === 2 ? {x: e.clientX, y: e.clientY} : (e.currentTarget as HTMLElement);
    const key = (hint: string) => (isTouch ? undefined : hint);
    const places = () =>
      nextMenu(
        anchor,
        [
          ...shelf.names.map(name => ({checked: name === categoryOf(p), label: name, onSelect: () => moveTo(p, name)})),
          {kind: 'separator'},
          {Icon: Plus, label: 'New category…', onSelect: () => setAsking({anchor, done: name => moveTo(p, shelf.known(name))})},
        ],
        'Move to',
        'end',
      );
    setChosenId(p._id);
    openMenu(
      e,
      [
        {Icon: Copy, hint: key('Enter'), label: 'Copy', onSelect: () => void copy(p)},
        {Icon: p.pinned ? PinOff : Pin, hint: key('P'), label: p.pinned ? 'Unpin' : 'Pin to the top', onSelect: () => toggle(p, 'pinned')},
        {Icon: Star, hint: key('F'), label: p.favorite ? 'Remove from favourites' : 'Add to favourites', onSelect: () => toggle(p, 'favorite')},
        {Icon: Pencil, hint: key('E'), label: 'Edit', onSelect: () => edit(p)},
        {Icon: CopyPlus, label: 'Make a copy', onSelect: () => void duplicate(p)},
        {Icon: FolderInput, label: 'Move to…', onSelect: places},
        {kind: 'separator'},
        {Icon: Trash2, danger: true, hint: key('Del'), label: 'Delete', onSelect: () => drop(p)},
      ],
      p.title,
      'end',
    );
  };
  const onDrop = (to: View, id: string) => {
    const p = all.find(each => each._id === id);
    if (!p) return;
    if (to.kind === 'category') moveTo(p, to.name);
    else if (to.kind === 'pinned' && !p.pinned) toggle(p, 'pinned');
    else if (to.kind === 'favorites' && !p.favorite) toggle(p, 'favorite');
  };
  const on = useStable<RowActions>({copy: p => void copy(p), menu: more, show: id => void show(id)});

  // ─── Keys, and where the keyboard goes ─────────────────────────────────────
  const step = (by: number) => {
    const at = shown.findIndex(p => p._id === chosen?._id);
    const next = shown[Math.min(shown.length - 1, Math.max(0, at + by))];
    if (next) reveal(next._id);
  };
  const back = (isInField: boolean) => {
    if (form) void formRef.current?.leave();
    else if (isInField) list.current?.focus({preventScroll: true});
    else if (isOver && isOpen) setIsOpen(false);
    else if (query) setQuery('');
    else return false;
    return true;
  };
  useKeys({add, back, chosen, copy, drop, edit, isWriting: !!form, search, step, toggle});
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches && !readDraft()) search.current?.focus();
  }, []);
  useEffect(() => {
    kept.values = values;
  }, [values]);
  useEffect(() => {
    if (!copiedId) return;
    const timer = setTimeout(() => setCopiedId(null), 1600);
    return () => clearTimeout(timer);
  }, [copiedId]);
  useEffect(() => {
    if (toFill) details.current?.toBlank();
  }, [toFill]);
  useEffect(() => {
    if (!toShow) return;
    const line = list.current?.querySelector<HTMLElement>(`[data-id="${toShow.id}"]`);
    line?.scrollIntoView({block: 'nearest'});
    if (document.activeElement !== search.current) line?.querySelector<HTMLElement>('[data-name]')?.focus({preventScroll: true});
  }, [toShow]);
  // When what had the keyboard went away, it goes to the list instead of nowhere
  useEffect(() => {
    if (document.activeElement === document.body) list.current?.focus({preventScroll: true});
  }, [form, isShown]);

  const rail = (isSheet: boolean) => (
    <Rail
      isSheet={isSheet}
      key={isSheet ? 'sheet' : 'rail'}
      onDrop={onDrop}
      onNew={e => setAsking({anchor: e.currentTarget, done: name => void leave().then(isFree => isFree && (setSheet(null), setQuery(''), shelf.add(name)))})}
      onRemove={name => void shelf.remove(name)}
      onRename={(from, to) => void shelf.rename(from, to)}
      onView={(next, isPointed) => void look(next).then(() => isPointed && list.current?.focus({preventScroll: true}))}
      shelf={{categories: shelf.categories, counts: {all: all.length, favorites: all.filter(p => p.favorite).length, pinned: all.filter(p => p.pinned).length, recent: all.filter(p => p.lastUsedAt).length}}}
      view={now}
    />
  );
  const sortMenu = (e: React.MouseEvent) => {
    const choose = (id: typeof sort) => {
      setSort(id);
      keepSort(id);
    };
    openMenu(e, SORTS.map(({id, label}) => ({checked: sort === id, label, onSelect: () => choose(id)})), 'Order', 'end');
  };

  return (
    <div className={styles.window}>
      <Head
        frame={frame}
        inside={now.kind === 'category' ? now.name : undefined}
        isNarrow={isNarrow}
        isTouch={isTouch}
        onAdd={add}
        onQuery={text => {
          setQuery(text);
          // The best hit is the one that Enter copies
          setChosenId(null);
        }}
        query={query}
        ref={search}
      />

      <div className={lib.body}>
        {!isNarrow && rail(false)}
        <main className={lib.main}>
          <div className={lib.bar}>
            {isNarrow ? (
              <button aria-expanded={!!sheet} className={`${ui.btn} ${ui.outline} ${styles.choose}`} onClick={e => setSheet(sheet ? null : e.currentTarget)} type="button">
                <span>{nameOf(now)}</span> <ChevronDown />
              </button>
            ) : (
              <h3>
                <span>{nameOf(now)}</span>
                <small>{items ? plural(shown.length, 'prompt') : ''}</small>
              </h3>
            )}
            <span className={lib.gap} />
            {now.kind !== 'recent' && (
              <button aria-label={isNarrow ? 'Order' : undefined} className={isNarrow ? ui.iconBtn : ui.btn} onClick={sortMenu} type="button">
                <ArrowDownUp /> {!isNarrow && SORTS.find(s => s.id === sort)?.label}
              </button>
            )}
          </div>
          <List
            copiedId={copiedId}
            elsewhere={elsewhere}
            error={error}
            groups={groups}
            isLoading={!items}
            isTouch={isTouch}
            on={on}
            onAdd={add}
            onAll={() => void look({kind: 'all'}, true)}
            onRetry={() => void load()}
            query={query}
            ref={list}
            shownId={form ? form.id || undefined : chosen?._id}
            sort={sort}
            total={all.length}
            view={now}
          />
        </main>

        {isShown && (
          <Details
            isCopied={copiedId === chosen._id}
            isTouch={isTouch}
            onCategory={() => void look({kind: 'category', name: categoryOf(chosen)})}
            onClear={() => setValues(before => ({...before, [chosen._id]: {}}))}
            onClose={isOver ? () => setIsOpen(false) : undefined}
            onCopy={closes => void copy(chosen, {closes, isSure: true})}
            onEdit={() => edit(chosen)}
            onFill={(blank, text) => setValues(before => ({...before, [chosen._id]: {...before[chosen._id], [blank]: text}}))}
            onMenu={e => more(e, chosen)}
            onToggle={what => toggle(chosen, what)}
            prompt={chosen}
            ref={details}
            values={values[chosen._id]}
          />
        )}
        {form && (
          <PromptForm
            categories={shelf.names}
            form={form}
            key={form.id || 'new'}
            onClose={closeForm}
            onSave={onSave}
            onTyped={typed => keepDraft(typed && {...form, typed})}
            ref={formRef}
          />
        )}
      </div>
      {menu}
      {asking && <AskText anchor={asking.anchor} label="Name of the category" onClose={() => setAsking(null)} onDone={asking.done} placeholder="Name of the category" />}
      {sheet && isNarrow && (
        <Popover anchor={sheet} label="Categories" onClose={() => setSheet(null)}>
          {rail(true)}
        </Popover>
      )}
    </div>
  );
}
