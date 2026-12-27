'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the cards are memoized */
import React from 'react';

import type {Teams} from './people';
import PersonCard, {type CardActions, type CardLook} from './PersonCard';
import styles from './Tree.module.css';
import type {OrgPerson} from './types';

interface Props extends CardLook {
  folded: Set<string>;
  marks: Map<string, 'added' | 'changed'>;
  on: CardActions;
  /** The one that someone is held over */
  over: string | null;
  selectedId: string | null;
  teams: Teams;
  withWork: Set<string>;
}

/** Everyone, each with their team below them. */
export default function Tree({folded, highlight, isEditing, marks, on, over, selectedId, teams, withWork}: Props) {
  const card = (p: OrgPerson) => (
    <PersonCard
      highlight={highlight}
      isEditing={isEditing}
      isFolded={folded.has(p.id)}
      isOn={selectedId === p.id}
      isOver={over === p.id}
      isWorkShown={withWork.has(p.id)}
      mark={marks.get(p.id)}
      on={on}
      person={p}
      reports={teams.get(p.id)?.length || 0}
    />
  );
  const branch = (p: OrgPerson): React.ReactNode => {
    const team = folded.has(p.id) ? [] : teams.get(p.id) || [];
    // Three or more without a team of their own go below each other, to save width
    const isStacked = team.length >= 3 && team.every(each => !teams.get(each.id)?.length);
    return (
      <li key={p.id}>
        {card(p)}
        {isStacked ? (
          <ul className={styles.stack}>
            {team.map(each => (
              <li key={each.id}>{card(each)}</li>
            ))}
          </ul>
        ) : (
          team.length > 0 && <ul className={styles.row}>{team.map(branch)}</ul>
        )}
      </li>
    );
  };
  return (
    <ul aria-label="Org chart" className={styles.tree}>
      {(teams.get(null) || []).map(branch)}
    </ul>
  );
}
