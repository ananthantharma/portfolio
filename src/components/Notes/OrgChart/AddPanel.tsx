'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a list that is only there for a moment */
import {Plus, Search, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import {Face} from './bits';
import {MOST} from './chartApi';
import styles from './OrgChart.module.css';
import {isSame, nameOf} from './people';
import type {OrgPerson, StaffOption} from './types';
import type {Added} from './useChart';

interface Props {
  available: StaffOption[];
  /** `withPage`: also gives them a page in a People notebook */
  onAdd: (who: Added, more?: {isMany?: boolean; withPage?: boolean}) => void;
  onClose: () => void;
  onShow: (id: string) => void;
  people: OrgPerson[];
  /** Who they will report to */
  under?: OrgPerson;
}

/** Puts someone on the chart: from the People notebooks, someone new, or an open spot. */
export default function AddPanel({available, onAdd, onClose, onShow, people, under}: Props) {
  const [query, setQuery] = useState('');
  const [withPage, setWithPage] = useState(true);
  const [isMany, setIsMany] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const isTouch = useMedia('(pointer: coarse)');
  useEffect(() => {
    if (!isTouch) search.current?.focus({preventScroll: true});
  }, [isTouch, under]);

  const name = query.trim();
  const asked = name.toLowerCase();
  const found = available.filter(s => !asked || s.name.toLowerCase().includes(asked) || (s.role || '').toLowerCase().includes(asked));
  const here = asked ? people.filter(p => p.name.toLowerCase().includes(asked)).slice(0, 4) : [];
  const isKnown = [...found, ...here].some(each => isSame(each.name, name));
  const add = (who: Added, isNew = false) => {
    onAdd(who, {isMany, withPage: isNew && withPage});
    setQuery('');
    if (isMany) search.current?.focus();
  };
  const row = (key: string, person: React.ComponentProps<typeof Face>['person'], title: string, about: string, onClick: () => void, isHere = false) => (
    <li key={key}>
      <button onClick={onClick} type="button">
        <Face person={person} size={26} />
        <span>
          <b>{title}</b>
          {about && <small>{about}</small>}
        </span>
        {!isHere && <Plus />}
      </button>
    </li>
  );
  return (
    <aside aria-label="Add person" className={`${lib.pane} ${styles.panel}`}>
      <header>
        <h3>{under ? `Add someone under ${nameOf(under)}` : 'Add person'}</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        <label className={`${ui.search} ${styles.find}`}>
          <Search />
          <input
            aria-label="Name"
            maxLength={MOST.name}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || !query || (e.key !== 'Enter' && e.key !== 'Escape')) return;
              e.preventDefault();
              if (e.key === 'Escape') setQuery('');
              else if (!name) return;
              else if (found.length) add({from: found[0]});
              else if (!isKnown) add({name}, true);
              else onShow(here[0].id);
            }}
            placeholder="Find someone, or type a new name"
            ref={search}
            type="search"
            value={query}
          />
        </label>
        {here.length > 0 && (
          <section className={styles.pick}>
            <h4>On this chart already</h4>
            <ul>{here.map(p => row(p.id, p, nameOf(p), p.role, () => onShow(p.id), true))}</ul>
          </section>
        )}
        <section className={styles.pick}>
          <h4>From your People notebooks</h4>
          {found.length > 0 ? (
            <ul>{found.map(s => row(s._id, s, s.name, [s.role, s.notebook].filter(Boolean).join(' · '), () => add({from: s})))}</ul>
          ) : (
            <p>{!available.length ? 'Everyone in your People notebooks is on this chart.' : here.length ? 'Nobody else matches.' : 'Nobody matches.'}</p>
          )}
        </section>
        <section className={styles.pick}>
          <h4>Someone else</h4>
          <ul>
            {name && !isKnown && row('new', {name}, name, withPage ? 'New, with a page in your People notebook' : 'New, only on this chart', () => add({name}, true))}
            {row('open', {name: '', placeholder: true}, 'Open spot', name ? `Named “${name}”` : 'A role to fill, or someone who starts later', () => add({isPlaceholder: true, name: name || undefined}))}
          </ul>
          {name && !isKnown && (
            <label className={styles.check}>
              <input checked={withPage} onChange={e => setWithPage(e.target.checked)} type="checkbox" />
              Give someone new a page in your People notebook
            </label>
          )}
        </section>
      </div>
      <footer>
        <label className={styles.check}>
          <input checked={isMany} onChange={e => setIsMany(e.target.checked)} type="checkbox" />
          Stay here to add more
        </label>
      </footer>
    </aside>
  );
}
