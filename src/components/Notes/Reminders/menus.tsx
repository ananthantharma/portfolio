'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- menus, there only while they are open */
import {CalendarDays, CalendarPlus, CircleCheck, Flag, NotebookText, Palette, Pencil, RotateCcw, SquareKanban, Star, Tag, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import type {Task} from '../../Tasks/types';
import {type Anchor, type MenuEntry, Popover, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import {CATEGORIES, categoryLabel, COLOURS, dueDay, dueOf, dueText, isDone, laneOf, LANES, noteOf, plusDays, PRIORITIES, type Priority, priorityOf, today, type Waiting} from './model';
import type {Actions} from './useActions';

type Press = React.KeyboardEvent<HTMLElement> | React.MouseEvent<HTMLElement>;
/** Everything a line or a card can ask for. The functions stay the same, so lines that didn't change aren't drawn again. */
export type On = Actions & {
  category: (e: Press, task: Task) => void;
  due: (e: Press, task: Task) => void;
  edit: (task: Task) => void;
  menu: (e: Press, task: Task) => void;
  openNote: (task: Task) => void;
  priority: (e: Press, task: Task) => void;
};

export const priorityEntries = (now: Priority, pick: (priority: Priority) => void): MenuEntry[] => PRIORITIES.map(({id, label}) => ({checked: id === now, label, onSelect: () => id !== now && pick(id)}));
export function dayEntries(now: string, pick: (day: string) => void, another: () => void): MenuEntry[] {
  const day = (label: string, to: string): MenuEntry => ({checked: now === to, label, onSelect: () => now !== to && pick(to)});
  return [day('Today', today()), day('Tomorrow', plusDays('', 1)), day('Next week', plusDays('', 7)), day('No date', ''), {Icon: CalendarDays, label: 'Another day', onSelect: another}];
}

/** Asks for a day of the calendar. */
export function AskDay({anchor, day, onClose, onDone}: {anchor: Anchor; day: string; onClose: () => void; onDone: (day: string) => void}) {
  const [value, setValue] = useState(day);
  return (
    <Popover anchor={anchor} label="Another day" onClose={onClose} width={236}>
      <form
        className={ui.ask}
        onSubmit={e => {
          e.preventDefault();
          e.stopPropagation();
          if (!value) return;
          onClose();
          onDone(value);
        }}>
        <div>
          <input aria-label="Day" autoFocus className={ui.field} onChange={e => setValue(e.target.value)} type="date" value={value} />
          <button className={`${ui.btn} ${ui.primary}`} disabled={!value} type="submit">
            Set
          </button>
        </div>
      </form>
    </Popover>
  );
}

/** Where a menu hangs from: the pointer for a right-click, else what was pressed. */
const anchorOf = (e: Press): Anchor => (e.type === 'contextmenu' && 'clientX' in e && (e.clientX || e.clientY) ? {x: e.clientX, y: e.clientY} : e.currentTarget);

/** The menus of a line or a card. Draw `menu` once, and give `on` to the lines. */
export function useMenus({actions, edit, isTouch, openNote, starred, waiting}: {actions: Actions; edit: (task: Task) => void; isTouch: boolean; openNote: (task: Task) => void; starred: string[]; waiting: Waiting}) {
  const {menu, next, open} = useMenu();
  const [asked, setAsked] = useState<{anchor: Anchor; task: Task} | null>(null);

  const priorities = (task: Task) => priorityEntries(priorityOf(task.priority), priority => actions.set(task, {priority}));
  const days = (task: Task, anchor: Anchor): MenuEntry[] => [
    ...dayEntries(
      dueDay(task.dueDate),
      day => actions.set(task, {dueDate: dueOf(day)}),
      () => setAsked({anchor, task}),
    ),
    {kind: 'separator'},
    ...[1, 3, 7].map(n => ({Icon: CalendarPlus, label: `${n} day${n === 1 ? '' : 's'} later`, onSelect: () => actions.addDays(task, n)})),
  ];
  const categories = (task: Task): MenuEntry[] => {
    const now = task.category || '';
    return ['', ...CATEGORIES, ...(now && !CATEGORIES.includes(now) ? [now] : [])].map(id => ({checked: id === now, label: id ? categoryLabel(id) : 'None', onSelect: () => id !== now && actions.set(task, {category: id})}));
  };
  const colours = (task: Task): MenuEntry[] =>
    [...COLOURS, {id: null, label: 'None'}].map(({id, label}) => ({checked: id === (task.neonColor || null), label, onSelect: () => id !== (task.neonColor || null) && actions.set(task, {neonColor: id})}));
  const lanes = (task: Task): MenuEntry[] => LANES.map(({id, label}) => ({checked: id === laneOf(task, waiting), label, onSelect: () => actions.moveTo(task, id)}));

  /** By its button, or by a key on the whole line: then it hangs from the button all the same. */
  const show = (e: Press, entries: (anchor: Anchor) => MenuEntry[], label: string, at: string) => {
    if (!e.type.startsWith('key')) return open(e, entries(e.currentTarget), label);
    e.preventDefault();
    const anchor = e.currentTarget.querySelector<HTMLElement>(`[data-at="${at}"]`) || e.currentTarget;
    next(anchor, entries(anchor), label);
  };
  const showAll = (e: Press, task: Task) => {
    const at = anchorOf(e);
    const then = (entries: MenuEntry[], label: string) => () => next(at, entries, label);
    const key = (hint: string) => (isTouch ? undefined : hint);
    const [day, done, note] = [dueDay(task.dueDate), isDone(task), noteOf(task)];
    open(
      e,
      [
        {Icon: Pencil, hint: key('E'), label: 'Edit', onSelect: () => edit(task)},
        {Icon: done ? RotateCcw : CircleCheck, hint: key('X'), label: done ? 'Reopen' : 'Complete', onSelect: () => actions.toggle(task)},
        {Icon: Star, hint: key('S'), label: starred.includes(task._id) ? 'Remove the star' : 'Star', onSelect: () => actions.toggleStar(task)},
        {kind: 'separator'},
        {Icon: Flag, hint: priorityOf(task.priority), label: 'Priority', onSelect: then(priorities(task), 'Priority')},
        {Icon: CalendarDays, hint: dueText(day).text, label: 'Due date', onSelect: then(days(task, at), 'Due date')},
        {Icon: Tag, hint: categoryLabel(task.category) || 'None', label: 'Category', onSelect: then(categories(task), 'Category')},
        {Icon: Palette, hint: COLOURS.find(c => c.id === task.neonColor)?.label || 'None', label: 'Colour', onSelect: then(colours(task), 'Colour')},
        !done && {Icon: SquareKanban, hint: LANES.find(lane => lane.id === laneOf(task, waiting))?.label, label: 'Column', onSelect: then(lanes(task), 'Column')},
        {kind: 'separator'},
        !!note && {Icon: NotebookText, label: 'Open the note', onSelect: () => openNote(task)},
        {danger: true, hint: key('Del'), Icon: Trash2, label: 'Delete', onSelect: () => actions.remove(task)},
      ],
      `More for ${task.title}`,
    );
  };
  const on = useStable<On>({
    ...actions,
    category: (e, task) => show(e, () => categories(task), 'Category', 'category'),
    due: (e, task) => show(e, anchor => days(task, anchor), 'Due date', 'due'),
    edit,
    menu: showAll,
    openNote,
    priority: (e, task) => show(e, () => priorities(task), 'Priority', 'priority'),
  });
  return {
    menu: (
      <>
        {menu}
        {asked && <AskDay anchor={asked.anchor} day={dueDay(asked.task.dueDate) || today()} onClose={() => setAsked(null)} onDone={day => actions.set(asked.task, {dueDate: dueOf(day)})} />}
      </>
    ),
    on,
  };
}
