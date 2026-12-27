'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a small panel, there only while it is open */
import React, {useId} from 'react';

import {Anchor, Popover} from '../../Notes/shell/Menu';
import ui from '../../Notes/shell/ui.module.css';
import {BOARD_BY, BoardBy, GROUP_BY, GroupBy, LAYOUTS, SortKey, SORTS} from './model';
import type {TasksView} from './useTasksView';
import styles from './view.module.css';

function Choice<T extends string>({label, onChange, options, value}: {label: string; onChange: (next: T) => void; options: {key: T; label: string}[]; value: T}) {
  const id = useId();
  return (
    <div className={styles.choice}>
      <label htmlFor={id}>{label}</label>
      <select className={ui.field} id={id} onChange={e => onChange(e.target.value as T)} value={value}>
        {options.map(option => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** How the list is sorted, grouped and laid out. Every choice is remembered. */
export default function ViewOptions({anchor, isPhone, onClose, view}: {anchor: Anchor; isPhone: boolean; onClose: () => void; view: TasksView}) {
  const {boardBy, groupBy, layout, mode, scope, sort} = view;
  // The columns have a meaning only by project; other headings are spread evenly
  const hint = groupBy === 'project' || layout.count < 2 ? LAYOUTS.find(l => l.count === layout.count)?.hint : 'Groups are spread evenly over the columns.';
  return (
    <Popover align="end" anchor={anchor} label="View" onClose={onClose} width={300}>
      <div className={styles.options}>
        <Choice<SortKey> label="Sort by" onChange={view.setSort} options={SORTS} value={sort} />
        {mode === 'list' ? (
          <Choice<GroupBy> label="Group by" onChange={view.setGroupBy} options={GROUP_BY} value={groupBy} />
        ) : (
          <Choice<BoardBy> label="Board columns" onChange={view.setBoardBy} options={BOARD_BY} value={boardBy} />
        )}
        {mode === 'list' && !isPhone && (
          <>
            <div className={styles.choice} data-wide>
              <span>Columns</span>
              <div aria-label="Columns" className={styles.seg} role="radiogroup">
                {LAYOUTS.map(l => (
                  <button aria-checked={layout.count === l.count} key={l.count} onClick={() => view.setColumnCount(l.count)} role="radio" type="button">
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            {(layout.count > 0 || scope.kind === 'smart') && (
              <p>
                {hint} {groupBy !== 'none' && 'Drag a group by its heading to move it.'}
              </p>
            )}
          </>
        )}
        {mode === 'list' && (
          <footer>
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => view.actions.setChecklists(true)} type="button">
              Open all checklists
            </button>
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => view.actions.setChecklists(false)} type="button">
              Close all
            </button>
          </footer>
        )}
      </div>
    </Popover>
  );
}
