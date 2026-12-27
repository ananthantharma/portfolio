'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a small panel, there only while it is open */
import {ArrowDownNarrowWide, ArrowDownWideNarrow, Star} from 'lucide-react';
import React, {useId} from 'react';

import {type Anchor, Popover} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {NO_WIDTHS, WIDTHS_KEY} from './Board';
import {useKept} from './kept';
import {CATEGORIES, categoryLabel, GROUPS, PRIORITIES, type SortBy, SORTS, type View} from './model';
import styles from './ViewOptions.module.css';

type Change = (with_: Partial<View>) => void;

/** Which priority and which category are shown. */
export function Filters({onChange, view}: {onChange: Change; view: View}) {
  return (
    <>
      <select aria-label="Priority" className={ui.field} data-on={!!view.priority} onChange={e => onChange({priority: e.target.value as View['priority']})} value={view.priority}>
        <option value="">Any priority</option>
        {PRIORITIES.map(({id, label}) => (
          <option key={id} value={id}>
            {id === 'None' ? 'No priority' : label}
          </option>
        ))}
      </select>
      <select aria-label="Category" className={ui.field} data-on={!!view.category} onChange={e => onChange({category: e.target.value})} value={view.category}>
        <option value="">Any category</option>
        {CATEGORIES.map(each => (
          <option key={each} value={each}>
            {categoryLabel(each)}
          </option>
        ))}
        <option value="-">No category</option>
      </select>
    </>
  );
}

interface Props {
  anchor: Anchor;
  /** On a phone there is no room for them in the bar */
  hasFilters: boolean;
  layout: 'board' | 'done' | 'list';
  onChange: Change;
  onClose: () => void;
  onFoldAll: (isFolded: boolean) => void;
  view: View;
}
/** How the list or the board is laid out. Every choice is remembered. */
export default function ViewOptions({anchor, hasFilters, layout, onChange, onClose, onFoldAll, view}: Props) {
  const [sortId, groupId] = [useId(), useId()];
  const [widths, setWidths] = useKept(WIDTHS_KEY, NO_WIDTHS);
  const order = SORTS.find(sort => sort.id === view.sort)!.order[view.isTurned ? 1 : 0];
  return (
    <Popover align="end" anchor={anchor} label="View" onClose={onClose} width={296}>
      <div className={styles.options}>
        {hasFilters && (
          <>
            <Filters onChange={onChange} view={view} />
            <button aria-pressed={view.onlyStarred} className={`${ui.btn} ${ui.outline}`} onClick={() => onChange({onlyStarred: !view.onlyStarred})} type="button">
              <Star /> Starred only
            </button>
            {layout !== 'done' && <hr />}
          </>
        )}
        {layout === 'list' && (
          <>
            <div className={styles.choice}>
              <label htmlFor={sortId}>Sort by</label>
              <select className={ui.field} id={sortId} onChange={e => onChange({isTurned: false, sort: e.target.value as SortBy})} value={view.sort}>
                {SORTS.map(({id, label}) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.choice}>
              <span>Order</span>
              <button aria-label={`Order: ${order}`} className={`${ui.btn} ${ui.outline}`} onClick={() => onChange({isTurned: !view.isTurned})} type="button">
                {view.isTurned ? <ArrowDownWideNarrow /> : <ArrowDownNarrowWide />} {order[0].toUpperCase() + order.slice(1)}
              </button>
            </div>
            <div className={styles.choice}>
              <label htmlFor={groupId}>Group by</label>
              <select className={ui.field} id={groupId} onChange={e => onChange({group: e.target.value as View['group']})} value={view.group}>
                {GROUPS.map(({id, label}) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {layout === 'board' && (
          <>
            <p>Drag a card to another column, or to its place in this one. Drag the edge of a column to make it wider.</p>
            <button className={`${ui.btn} ${ui.outline}`} disabled={!Object.keys(widths).length} onClick={() => setWidths(() => NO_WIDTHS)} type="button">
              Even columns
            </button>
          </>
        )}
        <footer>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => onFoldAll(false)} type="button">
            Unfold all
          </button>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => onFoldAll(true)} type="button">
            Fold all
          </button>
        </footer>
      </div>
    </Popover>
  );
}
