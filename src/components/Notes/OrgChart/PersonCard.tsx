'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the card itself is memoized */
import {BookUser, ChevronDown, ChevronRight, Trash2, UserPlus} from 'lucide-react';
import React, {memo} from 'react';

import ui from '../shell/ui.module.css';
import {Chip, Face} from './bits';
import {type Highlight, isLit, isMatch, nameOf, plural} from './people';
import styles from './Tree.module.css';
import type {OrgPerson} from './types';

export interface CardActions {
  addReport: (id: string) => void;
  drag: (id: string | null) => void;
  drop: (id: string) => void;
  over: (e: React.DragEvent, id: string) => void;
  remove: (id: string) => void;
  show: (id: string) => void;
  toggleTeam: (id: string) => void;
  toggleWork: (id: string) => void;
}
export interface CardLook {
  highlight: Highlight | null;
  /** Can be dragged, and shows what else can be done */
  isEditing: boolean;
}
interface Props extends CardLook {
  /** Its team is folded away */
  isFolded: boolean;
  isOn: boolean;
  /** Someone is held over it */
  isOver: boolean;
  isWorkShown: boolean;
  mark?: 'added' | 'changed';
  on: CardActions;
  person: OrgPerson;
  reports: number;
}

/** One person on the chart. A click shows everything about them. */
const PersonCard = memo(function PersonCard({highlight, isEditing, isFolded, isOn, isOver, isWorkShown, mark, on, person: p, reports}: Props) {
  const name = nameOf(p);
  const work = p.workload.filter(point => point.trim());
  const role = p.role || (p.placeholder ? '' : 'No role yet');
  const isFullTime = p.engagement === 'full-time';
  const inside = (run: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    run();
  };
  return (
    <div
      className={styles.card}
      data-faded={!isMatch(p, highlight)}
      data-mark={mark}
      data-on={isOn}
      data-over={isOver}
      data-person={p.id}
      data-placeholder={!!p.placeholder}
      draggable={isEditing}
      onClick={() => on.show(p.id)}
      onDragEnd={() => on.drag(null)}
      onDragOver={e => on.over(e, p.id)}
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', name);
        on.drag(p.id);
      }}
      onDrop={e => {
        e.preventDefault();
        e.stopPropagation();
        on.drop(p.id);
      }}>
      {mark && <b className={styles.mark}>{mark === 'added' ? 'New' : 'Changed'}</b>}
      <div className={styles.who}>
        <Face person={p} />
        <div>
          <p className={styles.name}>
            <button aria-pressed={isOn} data-name onClick={inside(() => on.show(p.id))} type="button">
              {name}
            </button>
            {p.sectionId && <BookUser aria-label="Has a People page" data-tip="Has a page in your People notebook" role="img" />}
          </p>
          {(role || isFullTime) && (
            <p className={styles.role}>
              {role && <span>{role}</span>}
              {isFullTime && <span>Full time</span>}
            </p>
          )}
        </div>
      </div>
      {(p.placeholder || p.engagement === 'rotation' || p.bundles.length + p.lobs.length > 0) && (
        <div className={styles.chips}>
          {p.placeholder && <Chip kind="placeholder">Placeholder</Chip>}
          {p.engagement === 'rotation' && <Chip kind="rotation">Rotation</Chip>}
          {p.bundles.map(bundle => (
            <Chip isFaded={highlight?.kind === 'bundle' && !isLit(highlight, 'bundle', bundle)} key={`b ${bundle}`} kind="bundle">
              {bundle}
            </Chip>
          ))}
          {p.lobs.map(lob => (
            <Chip isFaded={highlight?.kind === 'lob' && !isLit(highlight, 'lob', lob)} key={`l ${lob}`} kind="lob">
              {lob}
            </Chip>
          ))}
        </div>
      )}
      {p.comments.trim() && (
        <p className={styles.comment} data-tip={p.comments.length > 70 ? p.comments.slice(0, 400) : undefined}>
          {p.comments}
        </p>
      )}
      {(work.length > 0 || isWorkShown) && (
        <button aria-expanded={isWorkShown} aria-label={`Workload of ${name}, ${plural(work.length, 'point')}`} className={styles.work} onClick={inside(() => on.toggleWork(p.id))} type="button">
          Workload <small>{work.length}</small>
          <ChevronDown />
        </button>
      )}
      {isWorkShown && (
        <ul className={styles.points}>
          {work.map((point, i) => (
            <li key={i}>{point}</li>
          ))}
          {!work.length && <li data-none>Nothing listed yet</li>}
        </ul>
      )}
      {reports > 0 && (
        <button aria-expanded={!isFolded} aria-label={`${isFolded ? 'Show' : 'Hide'} the team of ${name}`} className={styles.team} data-tip={isFolded ? 'Show the team' : 'Hide the team'} onClick={inside(() => on.toggleTeam(p.id))} type="button">
          {isFolded ? <ChevronRight /> : <ChevronDown />}
          {reports}
        </button>
      )}
      {isEditing && (
        <span className={styles.tools}>
          <button aria-label={`Add someone who reports to ${name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Add someone under them" onClick={inside(() => on.addReport(p.id))} type="button">
            <UserPlus />
          </button>
          <button aria-label={`Take ${name} off the chart`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Take off the chart. Their reports move up." onClick={inside(() => on.remove(p.id))} type="button">
            <Trash2 />
          </button>
        </span>
      )}
    </div>
  );
});

export default PersonCard;
