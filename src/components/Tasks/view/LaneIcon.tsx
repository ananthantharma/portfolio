'use client';
import {Building2, CalendarDays, CheckCircle2, Circle, CircleDashed, Flag, FolderKanban, Inbox, Tag, UserRound} from 'lucide-react';
import React from 'react';

import type {Lane} from './model';
import styles from './view.module.css';

const ICONS = {due: CalendarDays, mine: Tag, none: Inbox, person: UserRound, priority: Flag, project: FolderKanban, vendor: Building2};
const STATUS: Record<string, typeof Circle> = {done: CheckCircle2, 'in-progress': CircleDashed, todo: Circle};

/** The small coloured picture in front of a group's name; a category has a dot in its own colour. */
const LaneIcon = React.memo(function LaneIcon({color, kind, laneKey}: {color?: string; kind: Lane['kind']; laneKey: string}) {
  if (kind === 'category') return <i className={styles.dot} style={{background: color}} />;
  const Icon = kind === 'status' ? STATUS[laneKey] || Circle : ICONS[kind];
  return <Icon className={styles.kind} data-key={laneKey} data-kind={kind} />;
});
export default LaneIcon;
