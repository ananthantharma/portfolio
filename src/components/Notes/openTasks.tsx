'use client';
import React, {useMemo, useSyncExternalStore} from 'react';

import type {Sent} from '@/lib/notes/preload';
import {server} from '@/lib/notes/server';

import {subscribeTasks} from '../Tasks/api';
import {isAssignedTo, useStaffList} from '../Tasks/TaskExtras';
import {useTaskCollection} from '../Tasks/TaskProvider';
import {linkIdsOf, statusOf} from '../Tasks/types';
import {useBadgeSettings} from './BadgeSettingsContext';
import styles from './shell/rows.module.css';

// ─── To-dos made from notes, per page, section and notebook ──────────────────

export interface NoteStat {
  flagged: number;
  important: number;
  todo: {count: number; minDays: number | null};
}
export interface NoteStats {
  categories: Record<string, NoteStat | undefined>;
  pages: Record<string, NoteStat | undefined>;
  sections: Record<string, NoteStat | undefined>;
}

const EMPTY: NoteStats = {categories: {}, pages: {}, sections: {}};
const EVERY = 120_000;
let stats = EMPTY;
let fetchedAt = 0;
let soon: ReturnType<typeof setTimeout> | null = null;
let stop: (() => void) | null = null;
let sent: Promise<NoteStats | null> | undefined;
const listeners = new Set<() => void>();

/** The counts that came with the page, before anything is drawn. */
export function takeNoteStats({here, later}: Sent<NoteStats>) {
  if (here) {
    stats = {...EMPTY, ...here};
    fetchedAt = Date.now();
  } else sent = later;
}

async function refresh() {
  fetchedAt = Date.now();
  const early = sent;
  sent = undefined;
  try {
    const next: NoteStats = {...EMPTY, ...((await early) || (await server.get<Partial<NoteStats>>('/api/notes/stats')))};
    if (JSON.stringify(next) === JSON.stringify(stats)) return;
    stats = next;
    listeners.forEach(tell => tell());
  } catch {
    // The counts stay as they were; the next round tries again
  }
}

function start() {
  // Unless they came with the page a moment ago
  if (Date.now() - fetchedAt > 5_000) void refresh();
  const timer = setInterval(() => {
    if (!document.hidden) void refresh();
  }, EVERY);
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - fetchedAt > 60_000) void refresh();
  };
  document.addEventListener('visibilitychange', onVisible);
  // A task was added, finished or moved: the counts follow without waiting for the next round
  const unsubscribe = subscribeTasks(change => {
    if (change.type === 'order') return;
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => void refresh(), 1200);
  });
  return () => {
    clearInterval(timer);
    if (soon) clearTimeout(soon);
    document.removeEventListener('visibilitychange', onVisible);
    unsubscribe();
  };
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  stop ??= start();
  return () => {
    listeners.delete(tell);
    if (!listeners.size) {
      stop?.();
      stop = null;
    }
  };
}
const read = () => stats;
const readOnServer = () => EMPTY;

/** Open to-dos per page, section and notebook. One request for the whole page, however many lists use it. */
export const useNoteStats = () => useSyncExternalStore(subscribe, read, readOnServer);

// ─── Open tasks ──────────────────────────────────────────────────────────────

/** Tasks still to do (not done, archived or a template). */
export function useOpenTasks() {
  const {tasks} = useTaskCollection();
  return useMemo(() => tasks.filter(task => !task.isArchived && !task.isTemplate && statusOf(task) !== 'done'), [tasks]);
}

/** Open tasks linked to each section (a vendor, project or person), and for people the ones assigned to them. */
export function useSectionTasks() {
  const open = useOpenTasks();
  const staff = useStaffList();
  return useMemo(() => {
    const counts: Record<string, number> = {};
    const add = (id: string) => (counts[id] = (counts[id] || 0) + 1);
    const people = (staff || []).filter(person => person.sectionId);
    open.forEach(task => {
      const ids = linkIdsOf(task);
      ids.forEach(add);
      const assignee = task.assignedTo?.name ? people.find(person => isAssignedTo(task, person)) : undefined;
      if (assignee?.sectionId && !ids.includes(assignee.sectionId)) add(assignee.sectionId);
    });
    return counts;
  }, [open, staff]);
}

/** The number of open tasks, by itself, so only this redraws when a task changes. */
export const OpenTaskCount = React.memo(function OpenTaskCount({className}: {className?: string}) {
  const count = useOpenTasks().length;
  return count ? <span className={className}>{count}</span> : null;
});

/** A to-do count with a dot in the colour (and pace) chosen in settings for how soon it's due. */
export const DueDot = React.memo(function DueDot({stat}: {stat?: NoteStat}) {
  const {getBadgeStyle} = useBadgeSettings();
  const count = stat?.todo?.count || 0;
  if (!count) return null;
  const {className, style} = getBadgeStyle(stat?.todo.minDays ?? null);
  return (
    <span className={styles.due} data-tip={`${count} to-do${count === 1 ? '' : 's'}`}>
      <i className={className} style={style} />
      {count}
    </span>
  );
});
