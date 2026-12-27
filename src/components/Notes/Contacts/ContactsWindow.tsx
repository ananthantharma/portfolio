'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {ArrowDownUp, BookUser, Building2, ChevronDown, Plus, Search, Sparkles, UsersRound, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {readPaste} from '@/lib/pasted';

import {isPicture} from '../ai/picture';
import {isTyping} from '../shell/keys';
import lib from '../shell/library.module.css';
import {Popover, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {CloseButton, type FrameControls, MaxButton, type Pasted, useBeforeClose, useIsOnTop, usePasteAnywhere} from '../shell/Window';
import {useMedia} from '../useMedia';
import AiPaste, {EMPTY_PASTE, type PasteDraft, type PasteHandle} from './AiPaste';
import ContactForm, {type FormHandle} from './ContactForm';
import styles from './Contacts.module.css';
import Details from './Details';
import {Logo} from './parts';
import {companyKey, type Contact, type ContactDraft, draftOf} from './people';
import Person, {type PersonActions} from './Person';
import {useContacts} from './useContacts';

type Sort = 'company' | 'name' | 'recent';
/** 'co:' is followed by the name of a company in lower case */
type View = 'all' | 'external' | 'internal' | `co:${string}`;
type Pane = {file?: File; what: 'paste'} | {id: string | null; isFilled?: boolean; start: ContactDraft; what: 'form'} | {id: string; what: 'person'};
interface Company {
  external: number;
  internal: number;
  key: string;
  logo?: string;
  name: string;
}

const VIEW_KEY = 'CONTACTS_VIEW_V1';
const SORT_KEY = 'CONTACTS_SORT_V1';
const SORTS: {id: Sort; label: string}[] = [
  {id: 'name', label: 'By name'},
  {id: 'company', label: 'By company'},
  {id: 'recent', label: 'Last changed'},
];
const MANY = 8;
const kept = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable: the choice still holds for this visit
  }
};
const byName = (a: Contact, b: Contact) => a.name.localeCompare(b.name);
const BY: Record<Sort, (a: Contact, b: Contact) => number> = {
  company: (a, b) => a.company.localeCompare(b.company, undefined, {sensitivity: 'base'}) || byName(a, b),
  name: byName,
  recent: (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
};
const isInternal = (c: Contact) => c.type === 'Internal';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
/** The spelling used most often. */
const usual = (names: string[]) => {
  const counts = new Map<string, number>();
  names.forEach(name => counts.set(name, (counts.get(name) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};
/** Every company, A to Z. Spellings that differ only in capitals are one company. */
function companiesOf(all: Contact[]): Company[] {
  const byKey = new Map<string, Contact[]>();
  all.forEach(c => {
    const key = companyKey(c.company);
    if (key) byKey.set(key, [...(byKey.get(key) || []), c]);
  });
  return [...byKey.entries()]
    .map(([key, list]) => {
      const internal = list.filter(isInternal).length;
      return {external: list.length - internal, internal, key, logo: list.find(c => c.image)?.image, name: usual(list.map(c => c.company.trim()))};
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The people you work with, by company. */
export default function ContactsWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const contacts = useContacts(isOpen);
  const held = useRef(EMPTY_PASTE);
  if (!isOpen) return null;
  return (
    <Window height="min(820px, 92dvh)" label="Contacts" maxKey="CONTACTS_WINDOW_MAX" onClose={onClose} width="1240px">
      {frame => <Board contacts={contacts} frame={frame} held={held} />}
    </Window>
  );
}

function Board({contacts, frame, held}: {contacts: ReturnType<typeof useContacts>; frame: FrameControls; held: React.MutableRefObject<PasteDraft>}) {
  const {error, items, load, remove, save} = contacts;
  const [view, setView] = useState(() => (kept(VIEW_KEY) || 'all') as View);
  const [sort, setSort] = useState<Sort>(() => SORTS.find(s => s.id === kept(SORT_KEY))?.id || 'name');
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [pane, setPane] = useState<Pane | null>(null);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const {menu, open: openMenu} = useMenu();
  const isOnTop = useIsOnTop();
  const isNarrow = useMedia('(max-width: 760px)');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const form = useRef<FormHandle>(null);
  useBeforeClose(async () => pane?.what !== 'form' || !!(await form.current?.leave()));
  const paste = useRef<PasteHandle>(null);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) search.current?.focus();
  }, []);

  // ─── What there is, and what of it is shown ────────────────────────────────
  const all = useMemo(() => items || [], [items]);
  const companies = useMemo(() => companiesOf(all), [all]);
  const logos = useMemo(() => new Map(companies.map(c => [c.key, c.logo])), [companies]);
  const company = view.startsWith('co:') ? companies.find(c => c.key === view.slice(3)) : undefined;
  // A company that nobody is at any more shows everyone
  const now: View = view.startsWith('co:') && !company ? 'all' : view;
  const inView = useMemo(
    () => all.filter(c => (now === 'internal' ? isInternal(c) : now === 'external' ? !isInternal(c) : now === 'all' || companyKey(c.company) === now.slice(3))),
    [all, now],
  );
  const departments = useMemo(() => {
    const counts = new Map<string, number>();
    inView.forEach(c => c.department && counts.set(c.department, (counts.get(c.department) || 0) + 1));
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [inView]);
  const only = departments.some(([name]) => name === department) ? department : '';
  const {elsewhere, shown} = useMemo(() => {
    const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
    const isMatch = (c: Contact) => {
      const text = [c.name, c.company, c.email, c.phone, c.notes, c.position, c.department].join(' ').toLowerCase();
      return asked.every(word => text.includes(word));
    };
    const here = new Set(inView);
    return {
      elsewhere: asked.length ? all.filter(c => !here.has(c) && isMatch(c)).length : 0,
      shown: inView.filter(c => (!only || c.department === only) && isMatch(c)).sort(BY[sort]),
    };
  }, [all, inView, only, query, sort]);
  const groups = useMemo(() => {
    if (sort !== 'company' || company) return [{key: '', list: shown}];
    const made: {key: string; list: Contact[]}[] = [];
    shown.forEach(c => {
      const key = companyKey(c.company);
      const last = made[made.length - 1];
      if (last?.key === key) last.list.push(c);
      else made.push({key, list: [c]});
    });
    return made;
  }, [company, shown, sort]);
  const person = pane?.what === 'person' ? all.find(c => c._id === pane.id) : undefined;
  const heading = company?.name || (now === 'internal' ? 'Internal' : now === 'external' ? 'External' : 'All contacts');

  // ─── What can be done ──────────────────────────────────────────────────────
  const change = (next: View) => {
    setView(next);
    setDepartment('');
    keep(VIEW_KEY, next);
  };
  /** Opens something else in the pane, once a form that is being filled in agrees to go. */
  const go = async (next: Pane | null) => {
    if (pane?.what === 'form' && !(await form.current?.leave())) return false;
    setPane(next);
    return true;
  };
  const look = async (next: View, keepsQuery = false) => {
    setSheet(null);
    if (!(await go(null))) return;
    change(next);
    if (!keepsQuery) setQuery('');
  };
  /** Someone new starts at the company (or the side) that is shown. */
  const usualFor = (): Partial<Contact> => {
    if (company) return {company: company.name, image: company.logo, type: company.internal > company.external ? 'Internal' : 'External'};
    if (now === 'internal') return {company: usual(all.filter(isInternal).map(c => c.company.trim())), type: 'Internal'};
    return {};
  };
  const add = () => void go({id: null, start: draftOf(usualFor()), what: 'form'});
  const edit = (id: string) => {
    const contact = all.find(c => c._id === id);
    if (contact) void go({id, start: draftOf(contact), what: 'form'});
  };
  const startPaste = ({file, text}: {file?: File; text?: string} = {}) => {
    if (pane?.what === 'paste') return paste.current?.add({file, text});
    // Something new takes the place of what was left there
    if (file || text) held.current = {...EMPTY_PASTE, text: text || ''};
    void go({file, what: 'paste'});
  };
  const onFound = (found: Partial<Contact>) => {
    const base = usualFor();
    const isHere = !found.company || companyKey(found.company) === company?.key;
    setPane({id: null, isFilled: true, start: draftOf({...(isHere ? base : {}), ...found, company: found.company || base.company, type: found.type || base.type}), what: 'form'});
  };
  const onSave = async (fields: Partial<ContactDraft>) => {
    const saved = await save(pane?.what === 'form' ? pane.id : null, fields);
    if (pane?.what === 'form' && pane.isFilled) held.current = EMPTY_PASTE;
    // Whoever was saved stays in sight, also when they moved to another company
    if (company && companyKey(saved.company) !== company.key) change(`co:${companyKey(saved.company)}`);
    if ((now === 'internal' && !isInternal(saved)) || (now === 'external' && isInternal(saved))) change('all');
    setPane({id: saved._id, what: 'person'});
  };
  const drop = (contact: Contact) => {
    setPane(null);
    remove(contact);
  };
  /** Shows someone, and moves the keyboard to their line. */
  const step = (by: number) => {
    const at = shown.findIndex(c => c._id === person?._id);
    const next = shown[at < 0 ? 0 : Math.min(shown.length - 1, Math.max(0, at + by))];
    if (!next) return;
    setPane({id: next._id, what: 'person'});
    const line = list.current?.querySelector<HTMLElement>(`[data-id="${next._id}"]`);
    line?.scrollIntoView({block: 'nearest'});
    line?.querySelector<HTMLElement>('[data-name]')?.focus({preventScroll: true});
  };
  const on = useStable<PersonActions>({edit, show: id => void go({id, what: 'person'})});

  // ─── Keys and pastes ───────────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !isOnTop() || (e.target instanceof Element && e.target.closest('dialog'))) return;
    const isIn = isTyping(e.target);
    if (e.key === 'Escape') {
      if (pane?.what === 'form') void form.current?.leave();
      else if (pane) setPane(null);
      else if (query) setQuery('');
      else return;
    } else if (pane && pane.what !== 'person') return;
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!isIn || e.target === search.current)) step(e.key === 'ArrowDown' ? 1 : -1);
    else if (isIn || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === '/') search.current?.focus();
    else if (e.key === 'n') add();
    else if (e.key === 'e' && person) edit(person._id);
    else if (e.key === 'Delete' && person) drop(person);
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  // When what had the keyboard went away, it goes to the list instead of nowhere
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    const line = pane?.what === 'person' ? list.current?.querySelector<HTMLElement>(`[data-id="${pane.id}"] [data-name]`) : null;
    (line || list.current)?.focus({preventScroll: true});
  }, [pane]);

  const take = (file: File | undefined, text: string) => {
    if (pane?.what === 'form') {
      if (!file) return false;
      form.current?.takePicture(file);
    } else if (file || text.trim()) startPaste(file ? {file} : {text: text.trim()});
    else return false;
    return true;
  };
  usePasteAnywhere((e: Pasted) => {
    const {files, text} = readPaste(e.clipboardData);
    const file = files.find(isPicture);
    // Words pasted into a field are meant for the field
    if (!file && (isTyping(e.target) || pane?.what === 'form')) return;
    if (take(file, text)) e.preventDefault();
  });

  const entry = (id: View, label: string, icon: React.ReactNode, count: number) => (
    <div className={lib.entry} data-on={now === id} key={id}>
      <button aria-current={now === id ? 'page' : undefined} onClick={() => void look(id)} type="button">
        {icon}
        <span>{label}</span>
        {count > 0 && <small>{count}</small>}
      </button>
    </div>
  );
  const internal = all.filter(isInternal).length;
  const rail = (isSheet: boolean) => (
    <Rail isSheet={isSheet} key={isSheet ? 'sheet' : 'rail'} total={companies.length}>
      {asked => (
        <>
          {!asked && (
            <>
              {entry('all', 'All contacts', <UsersRound />, all.length)}
              {entry('internal', 'Internal', <i className={lib.dot} data-side="internal" />, internal)}
              {entry('external', 'External', <i className={lib.dot} data-side="external" />, all.length - internal)}
            </>
          )}
          {companies.length > 0 && !asked && <h3>Companies</h3>}
          {companies.filter(c => c.key.includes(asked)).map(c => entry(`co:${c.key}`, c.name, <Logo image={c.logo} name={c.name} size={18} />, c.external + c.internal))}
          {items && !companies.length && <p className={lib.note}>Companies appear here as you add people.</p>}
          {asked && !companies.some(c => c.key.includes(asked)) && <p className={lib.note}>No company is called that.</p>}
        </>
      )}
    </Rail>
  );
  const sortMenu = (e: React.MouseEvent) =>
    openMenu(
      e,
      SORTS.map(({id, label}) => ({
        checked: sort === id,
        label,
        onSelect: () => {
          setSort(id);
          keep(SORT_KEY, id);
        },
      })),
      'Order',
      'end',
    );
  const among = company ? 'in other companies' : 'among all contacts';
  const names = useMemo(() => companies.map(c => c.name), [companies]);

  return (
    <div
      className={styles.window}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={e => {
        const file = Array.from(e.dataTransfer.files).find(isPicture);
        if (!file) return;
        e.preventDefault();
        take(file, '');
      }}>
      <header className={lib.head}>
        <h2>
          <BookUser /> Contacts
        </h2>
        <label className={ui.search}>
          <Search />
          <input
            aria-label="Search contacts"
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && shown[0]) void go({id: shown[0]._id, what: 'person'});
            }}
            placeholder={company ? `Search ${company.name}` : 'Search names, emails, numbers, notes'}
            ref={search}
            type="search"
            value={query}
          />
          {query ? (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => setQuery('')} type="button">
              <X />
            </button>
          ) : (
            !isNarrow && <kbd className={ui.kbd}>/</kbd>
          )}
        </label>
        <div className={lib.ends}>
          <button aria-label="AI paste" className={isNarrow ? ui.iconBtn : ui.btn} data-tip="Paste a signature or a screenshot, and AI fills in the contact" onClick={() => startPaste()} type="button">
            <Sparkles /> {!isNarrow && 'AI paste'}
          </button>
          <button aria-label="New contact" className={`${ui.btn} ${ui.primary} ${styles.new}`} data-tip-keys="N" onClick={add} type="button">
            <Plus /> New{!isNarrow && ' contact'}
          </button>
          {!isNarrow && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
          <CloseButton onClose={frame.close} />
        </div>
      </header>

      <div className={lib.body}>
        {!isNarrow && rail(false)}
        <main className={lib.main}>
          <div className={lib.bar}>
            {isNarrow ? (
              <button aria-expanded={!!sheet} className={`${ui.btn} ${ui.outline} ${styles.choose}`} onClick={e => setSheet(sheet ? null : e.currentTarget)} type="button">
                <span>{heading}</span> <ChevronDown />
              </button>
            ) : (
              <h3>
                {company && <Logo image={company.logo} name={company.name} size={20} />}
                <span>{heading}</span>
                <small>{items ? people(shown.length) : ''}</small>
                {company && company.internal > 0 && company.external > 0 && (
                  <small>
                    {company.internal} internal, {company.external} external
                  </small>
                )}
              </h3>
            )}
            <span className={lib.gap} />
            {departments.length > 1 && (
              <button
                className={`${ui.btn} ${only ? styles.isOn : ''} ${styles.choose}`}
                onClick={e =>
                  openMenu(
                    e,
                    [
                      {checked: !only, label: 'All departments', onSelect: () => setDepartment('')},
                      ...departments.map(([name, count]) => ({checked: only === name, hint: String(count), label: name, onSelect: () => setDepartment(name)})),
                    ],
                    'Department',
                    'end',
                  )
                }
                type="button">
                <span>{only || (isNarrow ? 'Department' : 'All departments')}</span> <ChevronDown />
              </button>
            )}
            <button aria-label={isNarrow ? 'Order' : undefined} className={isNarrow ? ui.iconBtn : ui.btn} onClick={sortMenu} type="button">
              <ArrowDownUp /> {!isNarrow && SORTS.find(s => s.id === sort)?.label}
            </button>
          </div>

          <div className={`${lib.scroll} ${styles.scroll}`} ref={list} tabIndex={-1}>
            {error && !items && (
              <div className={lib.empty} role="alert">
                <b>Your contacts couldn’t be loaded</b>
                <p>{error}</p>
                <button className={`${ui.btn} ${ui.primary}`} onClick={() => void load()} type="button">
                  Try again
                </button>
              </div>
            )}
            {!items && !error && (
              <div aria-label="Loading" className={styles.loading} role="status">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => (
                  <i key={i} />
                ))}
              </div>
            )}
            {groups.map(({key, list: some}) =>
              some.length > 0 ? (
                <section key={key}>
                  {key && (
                    <h4>
                      <Logo image={logos.get(key)} name={some[0].company} size={16} />
                      <span>{companies.find(c => c.key === key)?.name || some[0].company}</span>
                      <small>{some.length}</small>
                    </h4>
                  )}
                  <ul aria-label={key ? some[0].company : 'Contacts'} className={styles.list} data-letters={sort === 'name'}>
                    {some.map((c, i) => {
                      const letter = c.name.trim().charAt(0).toUpperCase();
                      const isFirst = sort === 'name' && letter !== some[i - 1]?.name.trim().charAt(0).toUpperCase();
                      return (
                        <Person
                          contact={c}
                          isOn={pane?.what !== 'paste' && pane?.id === c._id}
                          key={c._id}
                          letter={isFirst ? letter : undefined}
                          logo={logos.get(companyKey(c.company))}
                          on={on}
                          query={query}
                          showsCompany={!company && sort !== 'company'}
                          showsWhen={sort === 'recent'}
                        />
                      );
                    })}
                  </ul>
                </section>
              ) : null,
            )}
            {items && !shown.length && (
              <div className={lib.empty}>
                <b>{query ? `No one ${now === 'all' ? '' : 'here '}matches “${query.trim()}”` : all.length ? 'No one here yet' : 'No contacts yet'}</b>
                <p>{query ? 'Try another spelling, a company or part of a number.' : 'Add someone, or paste a signature or a screenshot and let AI fill it in.'}</p>
                {!query && (
                  <button className={`${ui.btn} ${ui.primary}`} onClick={add} type="button">
                    <Plus /> Add someone
                  </button>
                )}
              </div>
            )}
            {elsewhere > 0 && (
              <button className={`${ui.btn} ${ui.outline} ${styles.more}`} onClick={() => void look('all', true)} type="button">
                <Building2 /> Show {elsewhere} {elsewhere === 1 ? 'match' : 'matches'} {among}
              </button>
            )}
          </div>
        </main>

        {person && (
          <Details
            colleagues={all.filter(c => c._id !== person._id && companyKey(c.company) === companyKey(person.company)).sort(byName)}
            contact={person}
            key={person._id}
            logo={logos.get(companyKey(person.company))}
            onClose={() => setPane(null)}
            onCompany={key => {
              change(`co:${key}`);
              setQuery('');
            }}
            onDelete={() => drop(person)}
            onEdit={() => edit(person._id)}
            onShow={id => setPane({id, what: 'person'})}
          />
        )}
        {pane?.what === 'form' && (
          <ContactForm
            companies={names}
            heading={pane.id ? 'Edit contact' : 'New contact'}
            isFilled={pane.isFilled}
            isNew={!pane.id}
            key={pane.id || 'new'}
            onClose={() => setPane(pane.id ? {id: pane.id, what: 'person'} : null)}
            onSave={onSave}
            ref={form}
            start={pane.start}
          />
        )}
        {pane?.what === 'paste' && <AiPaste company={company?.name} file={pane.file} held={held} onClose={() => setPane(null)} onFound={onFound} ref={paste} />}
      </div>
      {menu}
      {sheet && isNarrow && (
        <Popover anchor={sheet} label="Companies" onClose={() => setSheet(null)}>
          {rail(true)}
        </Popover>
      )}
    </div>
  );
}

/** The groups on the left. With many companies, a field narrows them down. */
function Rail({children, isSheet, total}: {children: (asked: string) => React.ReactNode; isSheet: boolean; total: number}) {
  const [asked, setAsked] = useState('');
  return (
    <nav aria-label="Companies" className={`${lib.rail} ${styles.rail} ${isSheet ? lib.sheet : ''}`}>
      {total > MANY && <input aria-label="Find a company" className={ui.field} onChange={e => setAsked(e.target.value)} placeholder="Find a company" type="text" value={asked} />}
      {children(asked.trim().toLowerCase())}
    </nav>
  );
}
