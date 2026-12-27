'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small pieces, a few of each on a page */
import {ChevronDown, ExternalLink, Pencil, Search, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import {useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import styles from './page.module.css';
import {daysUntil} from './vendorApi';

export type Look = 'bad' | 'good' | 'info' | 'plain' | 'warn';

/** Says that a change was taken back, and why. */
export const notSaved = (cause: unknown) => notify(`Not saved. ${cause instanceof Error ? cause.message : 'Try again.'}`, {tone: 'error'});

/** How long an agreement is still good for. It is worth a warning 60 days before it runs out. */
export function expiryOf(date?: string | null): {isEnding: boolean; look: Look; text: string} | null {
  const days = daysUntil(date);
  if (days === null) return null;
  if (days < 0) return {isEnding: true, look: 'bad', text: 'Expired'};
  if (days > 60) return {isEnding: false, look: 'plain', text: 'Active'};
  return {isEnding: true, look: 'warn', text: days === 0 ? 'Expires today' : `Expires in ${days} day${days === 1 ? '' : 's'}`};
}

// ─── The parts of the page ───────────────────────────────────────────────────

export interface TabInfo<T extends string> {
  count?: number;
  id: T;
  label: string;
  /** Why the number stands out */
  warning?: string;
}

/** The parts of a page. The arrow keys move between them; on a narrow screen the row slides. */
export function Tabs<T extends string>({label, onGo, tabs, value}: {label: string; onGo: (id: T) => void; tabs: TabInfo<T>[]; value: T | null}) {
  const row = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({left: false, right: false});
  const look = () => {
    const el = row.current;
    if (el) setHidden({left: el.scrollLeft > 2, right: el.scrollLeft < el.scrollWidth - el.clientWidth - 2});
  };
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    // Only sideways: the page itself stays where it is
    if (el && on) el.scrollLeft = Math.min(Math.max(el.scrollLeft, on.offsetLeft + on.offsetWidth - el.clientWidth + 36), on.offsetLeft - 36);
    look();
  }, [tabs.length, value]);
  useEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex(t => t.id === value);
    const to = {ArrowLeft: at - 1, ArrowRight: at + 1, End: tabs.length - 1, Home: 0}[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    onGo(tabs[next].id);
    row.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus({preventScroll: true});
  };
  return (
    <div className={styles.tabs} data-left={hidden.left} data-right={hidden.right}>
      <div aria-label={label} onKeyDown={onKeyDown} onScroll={look} ref={row} role="tablist">
        {tabs.map(({count, id, label: text, warning}, i) => (
          <button
            aria-description={warning}
            aria-selected={id === value}
            data-tip={warning}
            key={id}
            onClick={() => onGo(id)}
            role="tab"
            tabIndex={id === value || (value === null && i === 0) ? 0 : -1}
            type="button">
            {text}
            {!!count && <small data-warn={!!warning}>{count}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Small controls ──────────────────────────────────────────────────────────

/** One of a few states, as a coloured label that opens a menu. */
export function ChipMenu<T extends string>({
  empty,
  hasDot,
  label,
  look = 'plain',
  onChange,
  options,
  value,
}: {
  /** Shown when nothing is chosen */
  empty?: string;
  hasDot?: boolean;
  label: string;
  look?: Look;
  onChange: (value: T) => void;
  options: readonly (T | {id: T; label: string})[];
  value: T | '';
}) {
  const {anchor, menu, open} = useMenu();
  const all = options.map(o => (typeof o === 'string' ? {id: o, label: o as string} : o));
  // Something older that is no longer among the choices is still shown
  if (value && !all.some(o => o.id === value)) all.push({id: value, label: value});
  const text = all.find(o => o.id === value)?.label || empty || label;
  return (
    <>
      <button
        aria-expanded={!!anchor}
        aria-haspopup="menu"
        aria-label={`${label}: ${text}`}
        className={styles.chip}
        data-look={value ? look : 'empty'}
        data-tip={anchor ? undefined : label}
        onClick={e =>
          open(
            e,
            all.map(o => ({checked: o.id === value, label: o.label, onSelect: () => o.id !== value && onChange(o.id)})),
            label,
          )
        }
        type="button">
        {hasDot && <i />}
        {text}
        <ChevronDown />
      </button>
      {menu}
    </>
  );
}

/** A state that is only shown. */
export const Chip = ({children, hasDot, look = 'plain'}: {children: React.ReactNode; hasDot?: boolean; look?: Look}) => (
  <span className={styles.chip} data-look={look}>
    {hasDot && <i />}
    {children}
  </span>
);

/**
 * Text or a date that is changed where it stands. Enter or leaving the field saves, Esc doesn't.
 * With `href` the text is a link and the pencil beside it changes it.
 */
export function InlineField({
  className = '',
  display,
  href,
  label,
  maxLength,
  onSave,
  placeholder,
  type = 'text',
  value,
}: {
  className?: string;
  display?: React.ReactNode;
  href?: string;
  label: string;
  maxLength?: number;
  onSave: (next: string) => Promise<void> | void;
  placeholder: string;
  type?: 'date' | 'email' | 'tel' | 'text';
  value: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const name = `Edit ${/^\w[a-z]*\b/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label}`;
  const leave = (isSaved: boolean, byKeyboard: boolean) => {
    if (draft === null) return;
    setDraft(null);
    if (isSaved && draft.trim() !== value.trim()) void onSave(draft.trim());
    if (byKeyboard) setTimeout(() => opener.current?.focus({preventScroll: true}));
  };
  if (draft !== null)
    return (
      <input
        aria-label={label}
        autoFocus
        className={`${ui.field} ${styles.input} ${className}`}
        maxLength={maxLength}
        onBlur={() => leave(true, false)}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') leave(true, true);
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          leave(false, true);
        }}
        placeholder={placeholder}
        type={type}
        value={draft}
      />
    );
  if (value && href) {
    const isOut = /^https?:/.test(href);
    return (
      <span className={`${styles.linked} ${className}`}>
        <a href={href} {...(isOut && {rel: 'noopener noreferrer', target: '_blank'})}>
          <span>{display || value}</span>
          {isOut && <ExternalLink />}
        </a>
        <button aria-label={name} className={`${ui.iconBtn} ${ui.small}`} data-tip={name} onClick={() => setDraft(value)} ref={opener} type="button">
          <Pencil />
        </button>
      </span>
    );
  }
  return (
    <button aria-label={name} className={`${styles.value} ${className}`} data-empty={!value} data-tip={value ? 'Click to change it' : undefined} onClick={() => setDraft(value)} ref={opener} type="button">
      {value ? display || value : placeholder}
    </button>
  );
}

/** Finds things on this page. On a phone it is one button until it is used. */
export const PageSearch = ({hint, label, onEnter, onQuery, query}: {hint: string; label: string; onEnter?: () => void; onQuery: (q: string) => void; query: string}) => (
  <label className={`${ui.search} ${styles.search}`} data-tip={query ? undefined : hint} data-used={!!query}>
    <Search />
    <input
      aria-label={label}
      onChange={e => onQuery(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') onEnter?.();
        if (e.key !== 'Escape') return;
        if (query) onQuery('');
        else e.currentTarget.blur();
      }}
      placeholder={label}
      type="search"
      value={query}
    />
    {query && (
      <button aria-label="Clear search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => onQuery('')} type="button">
        <X />
      </button>
    )}
  </label>
);

// ─── Groups of things ────────────────────────────────────────────────────────

/** A few things under one heading, without a box around them. */
export function Block({
  children,
  count,
  end,
  id,
  onViewAll,
  title,
}: {
  children: React.ReactNode;
  count?: React.ReactNode;
  /** What stands at the right of the heading */
  end?: React.ReactNode;
  /** Not shown any more: headings do without */
  icon?: unknown;
  id?: string;
  onViewAll?: () => void;
  title: string;
}) {
  return (
    <section aria-label={title} className={styles.block} id={id}>
      <header>
        <h2>
          {title}
          {!!count && <small>{count}</small>}
        </h2>
        {end}
        {onViewAll && (
          <button aria-label={`View all: ${title}`} className={styles.link} onClick={onViewAll} type="button">
            View all
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

/** Whether a list is folded away; that is remembered. `mustShow`: something in it was asked for. */
export function useFold(key: string, mustShow = false) {
  const [isFolded, setIsFolded] = useState(() => {
    if (mustShow) return false;
    try {
      return localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setIsFolded(!isFolded);
    try {
      localStorage.setItem(key, String(!isFolded));
    } catch {
      // storage unavailable: it still works for this visit
    }
  };
  return {isFolded, toggle};
}

/** The heading of a whole list, with what can be done at its right. `fold`: a click on it puts the list away. */
export function ListBar({children, count, fold, title}: {children?: React.ReactNode; count?: number; fold?: ReturnType<typeof useFold>; title: string}) {
  const text = (
    <>
      {title}
      {!!count && <small>{count}</small>}
    </>
  );
  return (
    <div className={styles.bar}>
      <h2>
        {fold ? (
          <button aria-expanded={!fold.isFolded} className={styles.fold} onClick={fold.toggle} type="button">
            <ChevronDown />
            {text}
          </button>
        ) : (
          text
        )}
      </h2>
      {!fold?.isFolded && children && <div className={styles.barTools}>{children}</div>}
    </div>
  );
}

/** Lines where a list will be. */
export const Bones = ({label = 'Loading', lines = 4}: {label?: string; lines?: number}) => (
  <div aria-busy="true" aria-label={label} className={styles.bones} role="status">
    {Array.from({length: lines}, (_, i) => (
      <span key={i} style={{width: `${[86, 64, 78, 52, 70, 60][i % 6]}%`}} />
    ))}
  </div>
);

/** It couldn't be loaded: why, and a way on. */
export const Failed = ({children, onRetry}: {children: React.ReactNode; onRetry: () => void}) => (
  <div className={styles.failed} role="alert">
    <p>{children}</p>
    <button className={`${ui.btn} ${ui.outline}`} onClick={onRetry} type="button">
      Try again
    </button>
  </div>
);

/** The whole page before what is saved with it has come. Its name is already known. */
export const PageBones = ({hasLogo, label, name}: {hasLogo?: boolean; label: string; name: string}) => (
  <div aria-busy="true" aria-label={label} role="status">
    <div className={styles.head}>
      {hasLogo && <span className={styles.logo} />}
      <div className={styles.who}>
        <div className={styles.names}>
          <h1>{name}</h1>
        </div>
        <div className={styles.bones} style={{gap: 12, padding: '6px 0 10px'}}>
          <span style={{width: '52%'}} />
          <span style={{width: '30%'}} />
        </div>
      </div>
    </div>
    <div className={styles.bones} style={{paddingTop: 28}}>
      {[92, 74, 40, 0, 58, 66, 48, 61].map((w, i) => (
        <span key={i} style={{width: `${w}%`}} />
      ))}
    </div>
  </div>
);
