'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn with the window; the cards are memoized */
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import {useStable} from '../shell/useStable';
import styles from './OrgChart.module.css';
import type {Highlight, Teams} from './people';
import type {CardActions} from './PersonCard';
import {savePicture} from './picture';
import {type Panel, Sizes} from './Toolbar';
import Tree from './Tree';
import {isUnder, type OrgPerson} from './types';
import {useCanvas} from './useCanvas';

/** While someone is dragged: not over a person, so they go to the top of the chart. */
const TOP = 'the top';
const flip = (some: Set<string>, id: string) => {
  const next = new Set(some);
  if (!next.delete(id)) next.add(id);
  return next;
};

interface Props {
  highlight: Highlight | null;
  isEditing: boolean;
  isTouch: boolean;
  /** Who is new or changed in a draft */
  marks: Map<string, 'added' | 'changed'>;
  /** Of the chart */
  name: string;
  onAddReport: (id: string) => void;
  onMove: (id: string, managerId: string | null) => void;
  /** Clicked beside everyone */
  onNobody: () => void;
  onRemove: (id: string) => void;
  onShow: (id: string) => void;
  /** Another number for each chart that is opened */
  opening: number;
  /** What is open beside the chart: it leaves less room, and gives the keyboard back when it goes */
  panel: Panel | null;
  people: OrgPerson[];
  selectedId: string | null;
  teams: Teams;
}

/** Where the chart lies: move it, make it larger or smaller, and drag people to someone else. */
export default function ChartArea({highlight, isEditing, isTouch, marks, name, onAddReport, onMove, onNobody, onRemove, onShow, opening, panel, people, selectedId, teams}: Props) {
  const canvas = useCanvas(opening);
  const [folded, setFolded] = useState(() => new Set<string>());
  const [withWork, setWithWork] = useState(() => new Set<string>());
  const [over, setOver] = useState<string | null>(null);
  const held = useRef<{id: string; team: Set<string>} | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const isWorkShown = people.every(p => withWork.has(p.id));

  const onPicture = async () => {
    const all = canvas.stage.current?.firstElementChild;
    if (!(all instanceof HTMLElement)) return;
    setIsDrawing(true);
    try {
      await savePicture(all, canvas.zoom, name);
      notify('The picture is in your downloads');
    } catch {
      notify('The picture couldn’t be made. Try again.', {tone: 'error'});
    }
    setIsDrawing(false);
  };

  const letGo = () => {
    held.current = null;
    setOver(null);
  };
  const on = useStable<CardActions>({
    addReport: onAddReport,
    drag: id => {
      if (!id) return letGo();
      held.current = {id, team: new Set(people.filter(p => isUnder(people, p.id, id)).map(p => p.id))};
    },
    drop: id => {
      if (held.current) onMove(held.current.id, id);
      letGo();
    },
    over: (e, id) => {
      if (!held.current) return;
      e.stopPropagation();
      // Nobody can report to someone in their own team
      const at = held.current.team.has(id) ? null : id;
      if (at) e.preventDefault();
      if (over !== at) setOver(at);
    },
    remove: onRemove,
    show: onShow,
    toggleTeam: id => setFolded(some => flip(some, id)),
    toggleWork: id => setWithWork(some => flip(some, id)),
  });

  // ─── Who is chosen is in sight, and the arrow keys go from person to person ─
  const cardOf = (id?: string | null) => (id ? canvas.canvas.current?.querySelector<HTMLElement>(`[data-person="${CSS.escape(id)}"]`) : null);
  useEffect(() => {
    if (selectedId) setFolded(some => (some.size ? new Set([...some].filter(id => id === selectedId || !isUnder(people, selectedId, id))) : some));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when someone else is chosen: their team can be folded away again
  }, [selectedId]);
  useEffect(() => {
    cardOf(selectedId)?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when someone else is chosen, or there is less room
  }, [selectedId, panel]);
  // When what had the keyboard went away, it comes here instead of going nowhere
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    (cardOf(selectedId)?.querySelector<HTMLElement>('[data-name]') || canvas.canvas.current)?.focus({preventScroll: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as a panel goes or someone is taken off
  }, [panel, people.length]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const id = (e.target as Element).closest('[data-name]')?.closest<HTMLElement>('[data-person]')?.dataset.person;
    const p = people.find(each => each.id === id);
    if (!p) return;
    const mates = [...teams.values()].find(team => team.includes(p)) || [];
    const to = {
      ArrowDown: folded.has(p.id) ? undefined : teams.get(p.id)?.[0],
      ArrowLeft: mates[mates.indexOf(p) - 1],
      ArrowRight: mates[mates.indexOf(p) + 1],
      ArrowUp: people.find(each => each.id === p.managerId),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    const card = cardOf(to.id);
    card?.querySelector<HTMLElement>('[data-name]')?.focus({preventScroll: true});
    card?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  };

  return (
    <>
      <div
        className={styles.canvas}
        data-over={over === TOP}
        onClick={e => {
          if (!(e.target as Element).closest('[data-person]')) onNobody();
        }}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
        onDragOver={e => {
          if (!held.current) return;
          e.preventDefault();
          if (over !== TOP) setOver(TOP);
        }}
        onDrop={e => {
          e.preventDefault();
          if (held.current) onMove(held.current.id, null);
          letGo();
        }}
        onKeyDown={onKeyDown}
        ref={canvas.canvas}
        tabIndex={-1}
        {...canvas.grab}>
        <div className={styles.stage} ref={canvas.stage}>
          <div style={{zoom: canvas.zoom}}>
            <Tree folded={folded} highlight={highlight} isEditing={isEditing} marks={marks} on={on} over={over} selectedId={selectedId} teams={teams} withWork={withWork} />
          </div>
        </div>
      </div>
      {isEditing && <p className={styles.tip}>{isTouch ? 'Tap someone to change who they report to.' : 'Drag someone onto the person they report to, or onto an empty spot to put them at the top.'}</p>}
      <Sizes canvas={canvas} isDrawing={isDrawing} isWorkShown={isWorkShown} onPicture={() => void onPicture()} onWork={() => setWithWork(isWorkShown ? new Set() : new Set(people.map(p => p.id)))} />
    </>
  );
}
