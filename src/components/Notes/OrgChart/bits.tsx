/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a circle and a label */
import {RefreshCw, UserRound} from 'lucide-react';
import React from 'react';

import styles from './bits.module.css';
import {initialsOf} from './people';

/** The picture of a person: their initials, filled in when they have a page. */
export function Face({person: p, size = 30}: {person: {name: string; placeholder?: boolean; sectionId?: string | null}; size?: number}) {
  return (
    <span aria-hidden className={styles.face} data-linked={!!p.sectionId} style={{['--size' as string]: `${size}px`}}>
      {p.placeholder ? <UserRound /> : initialsOf(p.name)}
    </span>
  );
}

export type ChipKind = 'bundle' | 'full-time' | 'lob' | 'placeholder' | 'rotation';
/** A bundle, a line of business, or how someone is on the team. */
export function Chip({children, isFaded = false, kind}: {children: React.ReactNode; isFaded?: boolean; kind: ChipKind}) {
  return (
    <span className={styles.chip} data-faded={isFaded} data-kind={kind}>
      {kind === 'rotation' && <RefreshCw />}
      <span>{children}</span>
    </span>
  );
}
