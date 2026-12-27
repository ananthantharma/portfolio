'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, drawn again only when a count or the open list changes */
import {Archive, CheckCircle2, ChevronRight, Inbox, Pencil, Sun, UserRound} from 'lucide-react';
import React from 'react';

import ui from '../../Notes/shell/ui.module.css';
import {useDrop} from './drag';
import LaneIcon from './LaneIcon';
import {Group, Scope, scopeId, SMART, SmartKey} from './model';
import {useSaved} from './useTasksView';
import styles from './view.module.css';

// eslint-disable-next-line react-memo/require-memo
export const SMART_ICONS: Record<SmartKey, typeof Inbox> = {archive: Archive, done: CheckCircle2, open: Inbox, today: Sun, waiting: UserRound};

function Item({children, count, isOn, label, onDrop, onPick}: {children: React.ReactNode; count?: number; isOn: boolean; label: string; onDrop?: (id: string) => void; onPick: () => void}) {
  const {over, props} = useDrop(onDrop || null);
  return (
    <li {...props}>
      <button aria-current={isOn ? 'page' : undefined} className={styles.railItem} data-drop={!!over} onClick={onPick} title={label.length > 24 ? label : undefined} type="button">
        {children}
        <span>{label}</span>
        {!!count && <small>{count}</small>}
      </button>
    </li>
  );
}

/** The lists on the left: all tasks, today and so on, then each project, vendor, person and group. */
const Rail = React.memo(function Rail({
  counts,
  groups,
  onDrop,
  onEditGroups,
  onScope,
  scope,
}: {
  counts: Record<string, number>;
  groups: Group[];
  /** A task let go over a project or group goes there */
  onDrop: (id: string, by: 'project', group: Group) => void;
  onEditGroups: () => void;
  onScope: (scope: Scope) => void;
  scope: Scope;
}) {
  const [isOpen, setIsOpen] = useSaved('TASKS_RAIL_GROUPS_OPEN', true);
  const here = scopeId(scope);
  return (
    <nav aria-label="Task lists" className={styles.rail}>
      <p className={styles.date}>{new Date().toLocaleDateString(undefined, {day: 'numeric', month: 'long', weekday: 'long'})}</p>
      <ul>
        {SMART.map(({key, label}) => {
          const Icon = SMART_ICONS[key];
          return (
            <Item count={counts[`smart:${key}`]} isOn={here === `smart:${key}`} key={key} label={label} onPick={() => onScope({key, kind: 'smart'})}>
              <Icon />
            </Item>
          );
        })}
      </ul>
      <div className={styles.railHead}>
        <button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} type="button">
          <ChevronRight />
          Projects and groups
        </button>
        <button aria-label="Edit your groups" className={`${ui.iconBtn} ${ui.small}`} data-tip="Add, rename or delete your own groups" onClick={onEditGroups} type="button">
          <Pencil />
        </button>
      </div>
      {isOpen && (
        <ul>
          {groups.map(group => (
            <Item count={counts[`group:${group.key}`]} isOn={here === `group:${group.key}`} key={group.key} label={group.label} onDrop={id => onDrop(id, 'project', group)} onPick={() => onScope({key: group.key, kind: 'group'})}>
              <LaneIcon kind={group.kind} laneKey={group.key} />
            </Item>
          ))}
          {!groups.length && <li className={styles.railEmpty}>Projects, vendors and people with open tasks show up here, and so do your own groups.</li>}
        </ul>
      )}
    </nav>
  );
});
export default Rail;
