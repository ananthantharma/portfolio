'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one person at a time */
import {ArrowUpRight, BookUser, Plus, Trash2, UserPlus, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef} from 'react';

import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import {Face} from './bits';
import {MOST} from './chartApi';
import {Growing, Names, Points} from './fields';
import styles from './OrgChart.module.css';
import {type Marks, nameOf} from './people';
import {type Engagement, ENGAGEMENTS, isUnder, type OrgPerson, type StaffOption} from './types';
import type {Chart} from './useChart';

const TYPES = [{id: 'none' as const, label: 'Not set'}, ...ENGAGEMENTS.map(({label, value}) => ({id: value, label}))];

interface Props {
  /** Those with a page who aren't on this chart yet */
  available: StaffOption[];
  chart: Chart;
  /** Put on the chart a moment ago: there is something to type next */
  isFresh: boolean;
  marks: Marks;
  onAdd: () => void;
  onClose: () => void;
  onOpenPage: () => void;
  person: OrgPerson;
}

/** Everything about one person on the chart. What is changed shows on the chart at once. */
export default function PersonPanel({available, chart: {link, makePage, move, pages, people, remove, staff, update}, isFresh, marks, onAdd, onClose, onOpenPage, person: p}: Props) {
  const page = pages[p.id];
  const notebook = staff.find(s => s._id === p.staffId)?.notebook;
  const managers = useMemo(() => people.filter(each => !isUnder(people, each.id, p.id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b))), [p.id, people]);
  const isTouch = useMedia('(pointer: coarse)');
  const name = useRef<HTMLInputElement>(null);
  const role = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isFresh && !isTouch) (p.placeholder ? name : role).current?.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as they are added
  }, [p.id]);
  const pick = (label: string) => (
    <select
      aria-label={label}
      className={ui.field}
      onChange={e => {
        const who = staff.find(s => s._id === e.target.value);
        if (who) link(p.id, who);
      }}
      value="">
      <option value="">{available.length ? label : 'Everyone is on this chart'}</option>
      {available.map(({_id, name, notebook: from}) => (
        <option key={_id} value={_id}>
          {name}
          {from ? ` (${from})` : ''}
        </option>
      ))}
    </select>
  );
  return (
    <aside aria-label="Person" className={`${lib.pane} ${styles.panel}`}>
      <header>
        <Face person={p} size={26} />
        <h3>{nameOf(p)}</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        <div className={lib.two}>
          <label>
            <span>Name</span>
            <input
              className={ui.field}
              data-tip={p.staffId ? 'The name follows their page. Rename them in their People notebook.' : undefined}
              maxLength={MOST.name}
              onChange={e => update(p.id, {name: e.target.value}, 'name')}
              readOnly={!!p.staffId}
              ref={name}
              type="text"
              value={p.name}
            />
          </label>
          <label>
            <span>Role</span>
            <input className={ui.field} maxLength={MOST.name} onChange={e => update(p.id, {role: e.target.value}, 'role')} placeholder="Like “Senior buyer”" ref={role} type="text" value={p.role} />
          </label>
        </div>

        {p.placeholder ? (
          <div className={styles.link}>
            <p>An open spot. When you fill it, the role, assignments and workload go to that person.</p>
            <div>
              {pick('Fill it with…')}
              <button
                className={`${ui.btn} ${ui.outline}`}
                data-tip="For someone who isn’t in your People notebooks"
                onClick={() => update(p.id, {placeholder: false, name: p.name === 'Open role' ? 'New person' : p.name})}
                type="button">
                Make a person
              </button>
            </div>
          </div>
        ) : p.sectionId ? (
          <div className={styles.linked}>
            <BookUser />
            <span>
              {notebook || 'People'} › <b>{p.name}</b>
            </span>
            <button className={ui.btn} data-tip="Go to their page" onClick={onOpenPage} type="button">
              Open <ArrowUpRight />
            </button>
          </div>
        ) : (
          <div className={styles.link}>
            <p>Not linked to a page. Link them, and these details also show on their page in your People notebook.</p>
            <div>
              {pick('Link to…')}
              <button className={`${ui.btn} ${ui.outline}`} disabled={!!page && !page.error} onClick={() => void makePage(p.id)} type="button">
                <Plus /> {page && !page.error ? 'Making it…' : 'Create page'}
              </button>
            </div>
            {page?.error && (
              <p className={styles.wrong} role="alert">
                {page.error}
              </p>
            )}
          </div>
        )}

        <div>
          <div className={styles.label}>Type</div>
          <Segments className={styles.wide} label="Type" onChange={id => update(p.id, {engagement: (id === 'none' ? '' : id) as Engagement})} options={TYPES} value={p.engagement || 'none'} />
        </div>
        <label>
          <span>Reports to</span>
          <select className={ui.field} onChange={e => move(p.id, e.target.value || null)} value={managers.some(each => each.id === p.managerId) ? p.managerId || '' : ''}>
            <option value="">Nobody (top of the chart)</option>
            {managers.map(each => (
              <option key={each.id} value={each.id}>
                {nameOf(each)}
              </option>
            ))}
          </select>
        </label>
        <div>
          <div className={styles.label}>Workload</div>
          <Points key={p.id} label="Workload" onChange={workload => update(p.id, {workload}, 'workload')} values={p.workload} />
        </div>
        <Names key={`bundles ${p.id}`} kind="bundle" label="Bundles" onChange={bundles => update(p.id, {bundles})} suggestions={marks.bundles} values={p.bundles} />
        <Names key={`lobs ${p.id}`} kind="lob" label="Lines of business" onChange={lobs => update(p.id, {lobs})} suggestions={marks.lobs} values={p.lobs} />
        <label>
          <span>Comments</span>
          <Growing className={`${ui.field} ${styles.comments}`} maxLength={MOST.comments} onChange={e => update(p.id, {comments: e.target.value}, 'comments')} placeholder="Anything worth remembering about them" value={p.comments} />
        </label>
      </div>
      <footer>
        <button className={`${ui.btn} ${styles.away}`} data-tip="Their reports move up, and their page stays" onClick={() => remove(p.id)} type="button">
          <Trash2 /> Take off the chart
        </button>
        <span />
        <button className={`${ui.btn} ${ui.outline}`} onClick={onAdd} type="button">
          <UserPlus /> Add a report
        </button>
      </footer>
    </aside>
  );
}
