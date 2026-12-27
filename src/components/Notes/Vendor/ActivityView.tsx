'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a plain list, drawn again when it changes */
import {Activity, FileText, Flag, Gavel, ListTodo, NotebookPen, Siren} from 'lucide-react';
import React, {useCallback, useEffect, useState} from 'react';

import Segments from '../shell/Segments';
import {timeAgo} from '../shell/time';
import styles from './page.module.css';
import {Bones, Failed} from './parts';
import {ActivityItem, fetchActivity} from './vendorApi';

const FILTERS = [
  {id: 'all', label: 'All'},
  {id: 'note', label: 'Notes'},
  {id: 'task', label: 'Tasks'},
  {id: 'document', label: 'Documents'},
  {id: 'decision', label: 'Decisions'},
  {id: 'attention', label: 'Attention'},
] as const;
type Filter = (typeof FILTERS)[number]['id'];

const ICONS: Record<ActivityItem['type'], typeof Activity> = {attention: Siren, decision: Gavel, document: FileText, note: NotebookPen, project: Flag, task: ListTodo};

const dayOf = (iso: string) => new Date(iso).toDateString();
function dayLabel(iso: string) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayOf(iso) === new Date().toDateString()) return 'Today';
  if (dayOf(iso) === yesterday.toDateString()) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-US', {day: 'numeric', month: 'short', weekday: 'short', year: 'numeric'});
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});

/** One thing that happened. Where it can be opened, the line opens it. */
export function ActivityRow({isUnderDay, item, onJump}: {isUnderDay?: boolean; item: ActivityItem; onJump?: (item: ActivityItem) => void}) {
  const Icon = ICONS[item.type] || Activity;
  const content = (
    <>
      <Icon />
      <span className={styles.what}>
        {item.label}
        {item.title && (
          <>
            : <b>{item.title}</b>
          </>
        )}
      </span>
      <time className={styles.side} dateTime={item.createdAt}>
        {isUnderDay ? timeOf(item.createdAt) : timeAgo(item.createdAt)}
      </time>
    </>
  );
  return (
    <li>
      {onJump && item.refId ? (
        <button className={styles.row} onClick={() => onJump(item)} type="button">
          {content}
        </button>
      ) : (
        <div className={styles.row}>{content}</div>
      )}
    </li>
  );
}

interface Props {
  /** Vendors and people have no decisions */
  hasDecisions?: boolean;
  onJump?: (item: ActivityItem) => void;
  /** Changes when something happened */
  refreshKey: number;
  sectionId: string;
}

/** Everything that happened, newest first, under the day it happened. */
export default function ActivityView({hasDecisions = false, onJump, refreshKey, sectionId}: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(60);
  const [list, setList] = useState<{error?: string; filter: Filter; items: ActivityItem[] | null}>({filter: 'all', items: null});

  const load = useCallback(() => {
    let isCurrent = true;
    fetchActivity(sectionId, {limit, type: filter}).then(
      items => isCurrent && setList({filter, items}),
      cause => isCurrent && setList(prev => ({...prev, error: cause instanceof Error ? cause.message : 'Check your connection.', filter})),
    );
    return () => {
      isCurrent = false;
    };
  }, [filter, limit, sectionId]);
  useEffect(load, [load, refreshKey]);

  const days: {items: ActivityItem[]; key: string}[] = [];
  for (const item of list.items || []) {
    const key = dayOf(item.createdAt);
    if (days[days.length - 1]?.key === key) days[days.length - 1].items.push(item);
    else days.push({items: [item], key});
  }

  return (
    <section aria-label="Activity" className={styles.part}>
      <div className={styles.bar}>
        <Segments className={styles.slide} label="Show" onChange={setFilter} options={FILTERS.filter(f => hasDecisions || f.id !== 'decision')} value={filter} />
      </div>
      {list.error ? (
        <Failed onRetry={load}>What happened here couldn’t be loaded. {list.error}</Failed>
      ) : !list.items ? (
        <Bones label="Loading activity" lines={6} />
      ) : !days.length ? (
        <p className={styles.empty}>
          {filter === 'all' ? 'What happens here is written down by itself: notes, tasks, documents and what needs attention.' : 'Nothing of this kind yet.'}
        </p>
      ) : (
        <>
          {days.map(day => (
            <React.Fragment key={day.key}>
              <h3 className={styles.day}>{dayLabel(day.items[0].createdAt)}</h3>
              <ul className={styles.rows}>
                {day.items.map(item => (
                  <ActivityRow isUnderDay item={item} key={item._id} onJump={onJump} />
                ))}
              </ul>
            </React.Fragment>
          ))}
          {list.items.length >= limit && (
            <button className={styles.link} onClick={() => setLimit(l => l + 100)} style={{marginTop: 10}} type="button">
              Show older
            </button>
          )}
        </>
      )}
    </section>
  );
}
