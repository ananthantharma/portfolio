/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

// Type-to-find pickers for a task: who it's assigned to (one person) and the vendors, projects or
// people it's linked to (several, one of them the main link that groups the task).

import {Check, ChevronDown, Pencil, Star, UserRound, X} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {assignable, initialsOf, linkIcon, useStaffList, useVendorOptions, VendorOption} from './TaskExtras';
import {TaskAssignee, TaskVendor} from './types';

type Item = {id: string; label: React.ReactNode; text: string; onPick: () => void; heading?: string};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const matches = (query: string, ...fields: (string | undefined)[]) => {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const hay = norm(fields.filter(Boolean).join(' '));
  return words.every(w => hay.includes(w));
};

/** The open list under a field: follows the field, flips up near the bottom of the screen, closes on outside clicks. */
function Dropdown({anchor, items, active, setActive, footer, empty, onClose}: {anchor: HTMLElement | null; items: Item[]; active: number; setActive: (i: number) => void; footer?: React.ReactNode; empty: string; onClose: () => void}) {
  const [pos, setPos] = useState<{left: number; width: number; top?: number; bottom?: number; max: number} | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 220 && above > below;
      setPos({left: r.left, width: Math.max(r.width, 240), max: Math.min(320, up ? above : below), ...(up ? {bottom: window.innerHeight - r.top + 4} : {top: r.bottom + 4})});
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!anchor?.contains(t) && !list.current?.contains(t)) onClose();
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [anchor, onClose]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({block: 'nearest'});
  }, [active]);
  if (!pos) return null;
  return createPortal(
    <div
      className="fixed z-[400] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[13px] text-slate-700 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.3)]"
      onMouseDown={e => e.preventDefault()}
      ref={list}
      role="listbox"
      style={{left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.max, fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'}}>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {!items.length && <p className="px-2.5 py-2 text-[12.5px] text-slate-400">{empty}</p>}
        {items.map((item, i) => (
          <React.Fragment key={item.id}>
            {item.heading && <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">{item.heading}</p>}
            <button
              aria-selected={i === active}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left ${i === active ? 'bg-[#eef4e7] text-slate-900' : 'hover:bg-slate-50'}`}
              data-i={i}
              onClick={item.onPick}
              onMouseEnter={() => setActive(i)}
              role="option"
              type="button">
              {item.label}
            </button>
          </React.Fragment>
        ))}
      </div>
      {footer && <div className="border-t border-slate-100 p-1">{footer}</div>}
    </div>,
    document.body,
  );
}

/** Arrow keys, Enter and Escape for a field with a dropdown. */
function useKeys(open: boolean, setOpen: (o: boolean) => void, items: Item[], active: number, setActive: (i: number) => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!items.length) return;
      setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (e.key === 'Enter') {
      if (!open || !items[active]) return;
      e.preventDefault();
      items[active].onPick();
    } else if (e.key === 'Escape' && open) {
      // Closes the list, not the task
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };
}

const field =
  'flex min-h-[34px] w-full min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-[#dfe5d8] bg-white px-2 py-1 transition focus-within:border-[#8fb08a] focus-within:ring-[3px] focus-within:ring-[#dfead9]';
const bare = 'min-w-[80px] flex-1 border-0 bg-transparent p-0.5 text-[13px] text-slate-800 shadow-none outline-none placeholder:text-slate-400 focus:shadow-none';

export const PersonBubble = ({name, small = false}: {name: string; small?: boolean}) => (
  <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#bfe3dc] bg-[#e9f6f3] text-[#145c52] ${small ? 'py-[1px] pl-[2px] pr-2 text-[11.5px]' : 'py-0.5 pl-0.5 pr-2.5 text-[12.5px]'} font-medium`} title={`Assigned to ${name}`}>
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-[#1f8a7a] font-bold text-white ${small ? 'h-[18px] w-[18px] text-[8px]' : 'h-6 w-6 text-[9.5px]'}`}>{initialsOf(name)}</span>
    <span className="truncate">{name}</span>
  </span>
);

/** Who the task is assigned to: type to find someone, or open the list. */
export function PersonPicker({id, value, onChange, onEditList}: {id?: string; value: TaskAssignee | null | undefined; onChange: (person: TaskAssignee | null) => void; onEditList: () => void}) {
  const all = useStaffList();
  const people = assignable(all);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const pick = (person: TaskAssignee | null) => {
    onChange(person);
    close();
    input.current?.blur();
  };
  const items: Item[] = [
    ...(value && !query ? [{id: '__none', text: 'Not assigned', label: <span className="text-slate-500">Not assigned</span>, onPick: () => pick(null)}] : []),
    ...people
      .filter(p => matches(query, p.name, p.role, p.email))
      .map(p => ({
        id: p._id,
        text: p.name,
        label: (
          <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1f8a7a] text-[9.5px] font-bold text-white">{initialsOf(p.name)}</span>
            <span className="min-w-0 flex-1 truncate">
              {p.name}
              {p.role && <span className="ml-1.5 text-[11.5px] text-slate-400">{p.role}</span>}
            </span>
            {value?.staffId === p._id && <Check className="h-3.5 w-3.5 text-[#46674d]" />}
          </>
        ),
        onPick: () => pick({staffId: p._id, name: p.name, email: p.email || ''}),
      })),
  ];
  useEffect(() => setActive(0), [query, open]);
  const onKeyDown = useKeys(open, o => (o ? setOpen(true) : close()), items, active, setActive);

  return (
    <div className="min-w-0 flex-1" ref={box}>
      <div className={field} onClick={() => input.current?.focus()}>
        {value && !open && <PersonBubble name={value.name} />}
        {!value && !open && <UserRound className="ml-0.5 h-3.5 w-3.5 text-slate-400" />}
        <input
          aria-autocomplete="list"
          aria-expanded={open}
          className={`${bare} ${value && !open ? 'w-0 min-w-0 flex-[0_0_0px] opacity-0' : ''}`}
          id={id}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={all === null ? 'Loading…' : value ? `${value.name}: type to change` : 'Type a name, or choose…'}
          ref={input}
          role="combobox"
          value={query}
        />
        {value && !open && (
          <button aria-label="Unassign" className="ml-auto rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={e => (e.stopPropagation(), onChange(null))} title="Not assigned" type="button">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          aria-label={open ? 'Close the list' : 'Show everyone'}
          className={`${value && !open ? '' : 'ml-auto'} rounded p-0.5 text-slate-400 hover:text-slate-700`}
          onClick={e => {
            e.stopPropagation();
            if (open) close();
            else input.current?.focus();
          }}
          tabIndex={-1}
          type="button">
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && (
        <Dropdown
          active={active}
          anchor={box.current}
          empty={query ? `No one called “${query}”` : 'No one in the list yet'}
          footer={
            <button className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-semibold text-[#46674d] hover:bg-[#eef4e7]" onClick={() => (close(), onEditList())} type="button">
              <Pencil className="h-3.5 w-3.5" /> Add or edit people…
            </button>
          }
          items={items}
          onClose={close}
          setActive={setActive}
        />
      )}
    </div>
  );
}

const KIND_ORDER: VendorOption['kind'][] = ['project', 'vendor', 'person'];
const KIND_HEADING: Record<string, string> = {project: 'Projects', vendor: 'Vendors', person: 'People'};

/**
 * The vendors, projects and people a task is linked to. Type to find, or open the list; pick several.
 * The first one you pick is the main link (it decides where the task is grouped); the star makes another one main.
 */
export function LinkPicker({id, main, extras, onChange}: {id?: string; main: TaskVendor | null; extras: TaskVendor[]; onChange: (main: TaskVendor | null, extras: TaskVendor[]) => void}) {
  const options = useVendorOptions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const byId = new Map((options || []).map(o => [o._id, o]));
  const selected = [...(main ? [main] : []), ...extras];
  const chosen = new Set(selected.map(v => v._id));
  const nameOf = (v: TaskVendor) => byId.get(v._id)?.name || v.name || 'Linked';
  const kindOf = (v: TaskVendor) => byId.get(v._id)?.kind;

  const add = (o: VendorOption) => {
    const v = {_id: o._id, name: o.name, categoryId: o.categoryId};
    if (main) onChange(main, [...extras, v]);
    else onChange(v, extras);
    setQuery('');
    input.current?.focus();
  };
  const remove = (v: TaskVendor) => {
    if (main?._id === v._id) onChange(extras[0] || null, extras.slice(1));
    else onChange(main, extras.filter(x => x._id !== v._id));
  };
  const makeMain = (v: TaskVendor) => onChange(v, [...(main ? [main] : []), ...extras.filter(x => x._id !== v._id)]);

  const available = (options || []).filter(o => !chosen.has(o._id) && matches(query, o.name, o.notebook, KIND_HEADING[o.kind]));
  const items: Item[] = KIND_ORDER.flatMap(kind =>
    available
      .filter(o => o.kind === kind)
      .map((o, i) => {
        const Icon = linkIcon(o.kind);
        return {
          id: o._id,
          text: o.name,
          heading: i === 0 ? KIND_HEADING[kind] : undefined,
          label: (
            <>
              <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              <span className="max-w-[40%] shrink-0 truncate text-[11px] text-slate-400">{o.notebook}</span>
            </>
          ),
          onPick: () => add(o),
        };
      }),
  );
  useEffect(() => setActive(0), [query, open]);
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const keys = useKeys(open, o => (o ? setOpen(true) : close()), items, active, setActive);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Backspace in an empty field removes the last link
    if (e.key === 'Backspace' && !query && selected.length) return remove(selected[selected.length - 1]);
    keys(e);
  };

  return (
    <div className="min-w-0 flex-1" ref={box}>
      <div className={field} onClick={() => input.current?.focus()}>
        {selected.map(v => {
          const isMain = main?._id === v._id;
          const Icon = linkIcon(kindOf(v));
          return (
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pl-2 pr-1 text-[12px] font-medium ${isMain ? 'border-[#b9cdb0] bg-[#eef4e7] text-[#2f4c33]' : 'border-slate-200 bg-slate-50 text-slate-600'}`}
              key={v._id}
              title={isMain ? 'Main link: the task is grouped under this' : undefined}>
              <Icon className="h-3 w-3 shrink-0 opacity-70" />
              <span className="truncate">{nameOf(v)}</span>
              {isMain ? (
                <span className="ml-0.5 inline-flex items-center gap-0.5 rounded-full bg-[#46674d] px-1.5 text-[10px] font-semibold leading-[16px] text-white">
                  <Star className="h-2.5 w-2.5 fill-current" /> Main
                </span>
              ) : (
                <button aria-label={`Make ${nameOf(v)} the main link`} className="rounded-full p-0.5 text-slate-400 hover:bg-white hover:text-amber-500" onClick={e => (e.stopPropagation(), makeMain(v))} title="Make this the main link (groups the task here)" type="button">
                  <Star className="h-3 w-3" />
                </button>
              )}
              <button aria-label={`Remove ${nameOf(v)}`} className="rounded-full p-0.5 text-slate-400 hover:bg-white hover:text-rose-600" onClick={e => (e.stopPropagation(), remove(v))} title="Remove" type="button">
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          aria-autocomplete="list"
          aria-expanded={open}
          className={bare}
          id={id}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={options === null ? 'Loading…' : selected.length ? 'Add another…' : 'Type to find a vendor, project or person…'}
          ref={input}
          role="combobox"
          value={query}
        />
        <button
          aria-label={open ? 'Close the list' : 'Show all vendors, projects and people'}
          className="ml-auto rounded p-0.5 text-slate-400 hover:text-slate-700"
          onClick={e => {
            e.stopPropagation();
            if (open) close();
            else input.current?.focus();
          }}
          tabIndex={-1}
          type="button">
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && <Dropdown active={active} anchor={box.current} empty={query ? `Nothing matches “${query}”` : options?.length ? 'Everything is already linked' : 'No vendors, projects or people yet'} items={items} onClose={close} setActive={setActive} />}
    </div>
  );
}
