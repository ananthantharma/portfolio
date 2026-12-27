'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- two short lists */
import {X} from 'lucide-react';
import React from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import {Chip} from './bits';
import styles from './OrgChart.module.css';
import {type Highlight, isLit, type Marks, nameOf, plural} from './people';
import type {OrgPerson} from './types';

interface Props {
  highlight: Highlight | null;
  marks: Marks;
  onClose: () => void;
  onHighlight: (next: Highlight | null) => void;
  people: OrgPerson[];
}

/** Who takes care of what, and what hangs on one person alone. */
export default function CoveragePanel({highlight, marks, onClose, onHighlight, people}: Props) {
  const group = (title: string, kind: 'bundle' | 'lob', values: string[]) =>
    values.length > 0 && (
      <section className={styles.coverage}>
        <h4>{title}</h4>
        <ul>
          {values.map(value => {
            const owners = people.filter(p => (kind === 'bundle' ? p.bundles : p.lobs).includes(value));
            // An open spot doesn't take care of anything yet
            const count = owners.filter(p => !p.placeholder).length;
            const isOn = isLit(highlight, kind, value);
            return (
              <li key={value}>
                <button aria-pressed={isOn} onClick={() => onHighlight(isOn ? null : {kind, value})} type="button">
                  <span>
                    <Chip kind={kind}>{value}</Chip>
                    <small data-alone={count < 2}>{count ? (count === 1 ? 'Only one person' : plural(count, 'person', 'people')) : 'Nobody yet'}</small>
                  </span>
                  <span>{owners.map(nameOf).join(', ')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  return (
    <aside aria-label="Coverage" className={`${lib.pane} ${styles.panel}`}>
      <header>
        <h3>Coverage</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        {group('Bundles', 'bundle', marks.bundles)}
        {group('Lines of business', 'lob', marks.lobs)}
        {!marks.bundles.length && !marks.lobs.length && (
          <div className={lib.empty}>
            <b>Nothing to cover yet</b>
            <p>Give people bundles or lines of business. Here you see who takes care of each, and which ones hang on one person.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
