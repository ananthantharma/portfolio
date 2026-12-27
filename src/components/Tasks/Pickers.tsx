'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- two fields of one form; their lists are drawn only while open */
import {Check, ChevronDown, Pencil, Star, UserRound, X} from 'lucide-react';
import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import styles from './Pickers.module.css';
import {assignable, initialsOf, linkIcon, useStaffList, useVendorOptions, VendorOption} from './TaskExtras';
import {TaskAssignee, TaskVendor} from './types';

interface Item {
  /** Starts a new part of the list */
  heading?: string;
  id: string;
  label: React.ReactNode;
  onPick: () => void;
}

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const matches = (query: string, ...fields: (string | undefined)[]) => {
  const text = plain(fields.filter(Boolean).join(' '));
  return plain(query)
    .split(/\s+/)
    .every(word => text.includes(word));
};

/** The open list: it follows its field, opens upwards near the bottom of the screen, and closes on a press outside. */
function Choices({active, anchor, empty, footer, id, items, onActive, onClose}: {active: number; anchor: React.RefObject<HTMLDivElement>; empty: string; footer?: React.ReactNode; id: string; items: Item[]; onActive: (i: number) => void; onClose: () => void}) {
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const field = anchor.current;
    if (!field) return;
    const follow = () => {
      const {bottom, left, top, width: wide} = field.getBoundingClientRect();
      // A phone's keyboard covers the end of the page
      const view = window.visualViewport;
      const below = (view ? view.offsetTop + view.height : window.innerHeight) - bottom - 8;
      const above = top - 8;
      const isUp = below < 220 && above > below;
      const width = Math.min(Math.max(wide, 240), window.innerWidth - 16);
      setPlace({
        left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
        maxHeight: Math.min(320, isUp ? above : below),
        width,
        ...(isUp ? {bottom: window.innerHeight - top + 4} : {top: bottom + 4}),
      });
    };
    follow();
    // Links wrap onto more lines while the list is open
    const observer = new ResizeObserver(follow);
    observer.observe(field);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    window.visualViewport?.addEventListener('resize', follow);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      window.visualViewport?.removeEventListener('resize', follow);
    };
  }, [anchor]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !anchor.current?.contains(e.target) && !box.current?.contains(e.target)) onClose();
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [anchor, onClose]);
  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block: 'nearest'});
  }, [active]);

  if (!place) return null;
  return createPortal(
    // The keyboard stays in the field while you choose
    <div className={styles.list} onMouseDown={e => e.preventDefault()} ref={box} style={place}>
      <div className={styles.options} id={id} role="listbox">
        {!items.length && <p>{empty}</p>}
        {items.map((item, i) => (
          <React.Fragment key={item.id}>
            {item.heading && <h4>{item.heading}</h4>}
            <button aria-selected={i === active} className={styles.option} id={`${id}-${i}`} onClick={item.onPick} onPointerMove={() => i !== active && onActive(i)} role="option" tabIndex={-1} type="button">
              {item.label}
            </button>
          </React.Fragment>
        ))}
      </div>
      {footer && <div className={styles.foot}>{footer}</div>}
    </div>,
    document.body,
  );
}

/** What both fields share: typing opens the list, the arrow keys move in it, Enter picks and Esc closes it. */
function useChoices() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const close = () => {
    setIsOpen(false);
    setQuery('');
  };
  useEffect(() => setActive(0), [isOpen, query]);

  const onKeyDown = (e: React.KeyboardEvent, items: Item[]) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      else if (items.length) setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (e.key === 'Enter' && isOpen && items[active] && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      items[active].onPick();
    } else if (e.key === 'Escape' && isOpen) {
      // Closes the list, not the window it is in
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') close();
  };
  const inputProps = {
    'aria-activedescendant': isOpen ? `${listId}-${active}` : undefined,
    'aria-autocomplete': 'list' as const,
    'aria-controls': listId,
    'aria-expanded': isOpen,
    autoComplete: 'off',
    className: styles.input,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setQuery(e.target.value);
      setIsOpen(true);
    },
    onFocus: () => setIsOpen(true),
    ref: input,
    role: 'combobox',
    value: query,
  };
  const arrow = (label: string) => (
    <button
      aria-label={isOpen ? 'Close the list' : label}
      className={styles.arrow}
      data-open={isOpen}
      onClick={() => {
        if (isOpen) close();
        else if (document.activeElement === input.current) setIsOpen(true);
        else input.current?.focus();
      }}
      onMouseDown={e => e.preventDefault()}
      tabIndex={-1}
      type="button">
      <ChevronDown />
    </button>
  );
  const list = {active, anchor: field, id: listId, onActive: setActive, onClose: close};
  return {arrow, close, field, input, inputProps, isOpen, list, onKeyDown, query, setQuery};
}

const Face = ({name}: {name: string}) => (
  <i aria-hidden className={styles.face}>
    {initialsOf(name)}
  </i>
);

/** Who the task is assigned to: type to find someone, or open the list. */
export function PersonPicker({id, onChange, onEditList, value}: {id?: string; onChange: (person: TaskAssignee | null) => void; onEditList: () => void; value: TaskAssignee | null | undefined}) {
  const all = useStaffList();
  const {arrow, close, field, input, inputProps, isOpen, list, onKeyDown, query} = useChoices();
  const isNameShown = !!value && !isOpen;

  const pick = (person: TaskAssignee | null) => {
    onChange(person);
    close();
    input.current?.blur();
  };
  const items: Item[] = [
    ...(value && !query ? [{id: '__none', label: <span>Not assigned</span>, onPick: () => pick(null)}] : []),
    ...assignable(all)
      .filter(p => matches(query, p.name, p.role, p.email))
      .map(p => ({
        id: p._id,
        label: (
          <>
            <Face name={p.name} />
            <span>{p.name}</span>
            {p.role && <small>{p.role}</small>}
            {value?.staffId === p._id && <Check className={styles.check} />}
          </>
        ),
        onPick: () => pick({email: p.email || '', name: p.name, staffId: p._id}),
      })),
  ];

  return (
    <div className={styles.box}>
      <div className={styles.field} onClick={() => input.current?.focus()} ref={field}>
        {isNameShown ? (
          <span className={styles.person}>
            <Face name={value.name} />
            <span>{value.name}</span>
          </span>
        ) : (
          <UserRound className={styles.hint} />
        )}
        <input {...inputProps} data-idle={isNameShown} id={id} onKeyDown={e => onKeyDown(e, items)} placeholder={all === null ? 'Loading…' : value ? `Instead of ${value.name}…` : 'Type a name'} />
      </div>
      <div className={styles.ends}>
        {isNameShown ? (
          <button aria-label="Unassign" data-tip="Not assigned" onClick={() => onChange(null)} type="button">
            <X />
          </button>
        ) : (
          arrow('Show everyone')
        )}
      </div>
      {isOpen && (
        <Choices
          {...list}
          empty={query ? `No one is called “${query}”` : 'No one in the list yet'}
          footer={
            <button
              onClick={() => {
                close();
                onEditList();
              }}
              type="button">
              <Pencil />
              Add or edit people
            </button>
          }
          items={items}
        />
      )}
    </div>
  );
}

const KINDS: [VendorOption['kind'], string][] = [
  ['project', 'Projects'],
  ['vendor', 'Vendors'],
  ['person', 'People'],
];

/**
 * The vendors, projects and people a task is linked to. Type to find, or open the list; pick several.
 * The first one you pick is the main link (the task is grouped under it); the star makes another one main.
 */
export function LinkPicker({extras, id, main, onChange}: {extras: TaskVendor[]; id?: string; main: TaskVendor | null; onChange: (main: TaskVendor | null, extras: TaskVendor[]) => void}) {
  const options = useVendorOptions();
  const {arrow, field, input, inputProps, isOpen, list, onKeyDown, query, setQuery} = useChoices();

  const byId = new Map((options || []).map(o => [o._id, o]));
  const chosen = [...(main ? [main] : []), ...extras];
  const chosenIds = new Set(chosen.map(v => v._id));
  const nameOf = (v: TaskVendor) => byId.get(v._id)?.name || v.name || 'Linked';

  const add = ({_id, categoryId, name}: VendorOption) => {
    const link = {_id, categoryId, name};
    if (main) onChange(main, [...extras, link]);
    else onChange(link, extras);
    setQuery('');
    input.current?.focus();
  };
  const remove = (v: TaskVendor) => {
    if (main?._id === v._id) onChange(extras[0] || null, extras.slice(1));
    else
      onChange(
        main,
        extras.filter(x => x._id !== v._id),
      );
  };
  const makeMain = (v: TaskVendor) => onChange(v, [...(main ? [main] : []), ...extras.filter(x => x._id !== v._id)]);

  const items: Item[] = KINDS.flatMap(([kind, heading]) => {
    const Icon = linkIcon(kind);
    return (options || [])
      .filter(o => o.kind === kind && !chosenIds.has(o._id) && matches(query, o.name, o.notebook, heading))
      .map((o, i) => ({
        heading: i ? undefined : heading,
        id: o._id,
        label: (
          <>
            <Icon className={styles.kind} data-kind={kind} />
            <span>{o.name}</span>
            {/* Only worth saying when the notebook isn't simply called after what it holds */}
            {o.notebook && o.notebook !== heading && <small>{o.notebook}</small>}
          </>
        ),
        onPick: () => add(o),
      }));
  });

  return (
    <div className={styles.box}>
      <div className={styles.field} onClick={() => input.current?.focus()} ref={field}>
        {chosen.map(v => {
          const isMain = main?._id === v._id;
          const kind = byId.get(v._id)?.kind;
          const Icon = linkIcon(kind);
          const name = nameOf(v);
          return (
            <span className={styles.chip} data-main={isMain} key={v._id}>
              <Icon className={styles.kind} data-kind={kind} />
              <span>{name}</span>
              {isMain
                ? chosen.length > 1 && <em data-tip="The task is grouped under this one">Main</em>
                : main && (
                    <button aria-label={`Make ${name} the main link`} data-tip="Group the task under this one" onClick={() => makeMain(v)} type="button">
                      <Star />
                    </button>
                  )}
              <button aria-label={`Remove ${name}`} data-tip="Remove" onClick={() => remove(v)} type="button">
                <X />
              </button>
            </span>
          );
        })}
        <input
          {...inputProps}
          id={id}
          onKeyDown={e => {
            // Backspace in an empty field removes the last link
            if (e.key === 'Backspace' && !query && chosen.length) remove(chosen[chosen.length - 1]);
            else onKeyDown(e, items);
          }}
          placeholder={options === null ? 'Loading…' : chosen.length ? 'Add another' : 'Vendor, project or person'}
        />
      </div>
      <div className={styles.ends}>{arrow('Show all vendors, projects and people')}</div>
      {isOpen && <Choices {...list} empty={query ? `Nothing matches “${query}”` : options?.length ? 'Everything is linked already' : 'No vendors, projects or people yet'} items={items} />}
    </div>
  );
}
