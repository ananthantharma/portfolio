'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the rows are memoized */
import {Layers, Pin, Plus} from 'lucide-react';
import React, {forwardRef} from 'react';

import lib from '../Notes/shell/library.module.css';
import {shortDate, timeAgo} from '../Notes/shell/time';
import ui from '../Notes/shell/ui.module.css';
import {categoryOf, plural, type Prompt, type Sort, type View} from './prompts';
import styles from './Prompts.module.css';
import Row, {type RowActions} from './Row';

interface Props {
  copiedId: string | null;
  /** How many more a search finds outside this view */
  elsewhere: number;
  error: string | null;
  groups: {label: string; some: Prompt[]}[];
  isLoading: boolean;
  isTouch: boolean;
  on: RowActions;
  onAdd: () => void;
  onAll: () => void;
  onRetry: () => void;
  query: string;
  shownId?: string;
  sort: Sort;
  /** Everything there is, in any view */
  total: number;
  view: View;
}

const metaOf = (p: Prompt, view: View, sort: Sort) => {
  if (view.kind === 'recent') return timeAgo(p.lastUsedAt);
  if (sort === 'used') return p.useCount ? plural(p.useCount, 'use') : 'Not used yet';
  if (sort === 'newest') return shortDate(p.createdAt);
  return view.kind === 'category' ? '' : categoryOf(p);
};

/** The first step from a list with nothing in it. */
function Nothing({elsewhere, onAdd, query, total, view}: Pick<Props, 'elsewhere' | 'onAdd' | 'query' | 'total' | 'view'>) {
  const {body, title} = query
    ? {body: elsewhere ? 'There is more in the other categories.' : 'Try fewer words, or part of the text.', title: `No prompts ${view.kind === 'all' ? '' : 'here '}match “${query.trim()}”`}
    : !total
      ? {body: 'Save a prompt once, then copy it with one click or Enter.', title: 'No prompts yet'}
      : view.kind === 'category'
        ? {body: 'Write its first prompt, or drag prompts here from another list.', title: `Nothing in ${view.name} yet`}
        : {
            all: {body: '', title: ''},
            favorites: {body: 'Star a prompt, and you find it here.', title: 'No favourites yet'},
            pinned: {body: 'Pin the prompts you use most. They are also the first ones in every list.', title: 'Nothing pinned yet'},
            recent: {body: 'The prompts you copy are listed here, the last one first.', title: 'Nothing copied yet'},
          }[view.kind];
  return (
    <div className={lib.empty}>
      <b>{title}</b>
      <p>{body}</p>
      {!query && (!total || view.kind === 'category') && (
        <button className={`${ui.btn} ${ui.primary}`} onClick={onAdd} type="button">
          <Plus /> Write a prompt
        </button>
      )}
    </div>
  );
}

/** The prompts of a view, and what is said when there are none. */
const List = forwardRef<HTMLDivElement, Props>(function List({copiedId, elsewhere, error, groups, isLoading, isTouch, on, onAdd, onAll, onRetry, query, shownId, sort, total, view}, ref) {
  const isEmpty = !groups.some(({some}) => some.length);
  return (
    <div className={`${lib.scroll} ${styles.scroll}`} ref={ref} tabIndex={-1}>
      {isLoading && error && (
        <div className={lib.empty} role="alert">
          <b>Your prompts couldn’t be loaded</b>
          <p>{error}</p>
          <button className={`${ui.btn} ${ui.primary}`} onClick={onRetry} type="button">
            Try again
          </button>
        </div>
      )}
      {isLoading && !error && (
        <div aria-label="Loading" className={styles.loading} role="status">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => (
            <i key={i} />
          ))}
        </div>
      )}
      {groups.map(({label, some}) =>
        some.length ? (
          <section key={label}>
            {label && (
              <h4>
                {label === 'Pinned' && <Pin />}
                {label}
              </h4>
            )}
            <ul aria-label={label || 'Prompts'} className={styles.list}>
              {some.map(p => (
                <Row isCopied={copiedId === p._id} isOn={shownId === p._id} isTouch={isTouch} key={p._id} meta={metaOf(p, view, sort)} on={on} prompt={p} query={query} />
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {!isLoading && isEmpty && <Nothing elsewhere={elsewhere} onAdd={onAdd} query={query} total={total} view={view} />}
      {elsewhere > 0 && (
        <button className={`${ui.btn} ${ui.outline} ${styles.more}`} onClick={onAll} type="button">
          <Layers /> Show {plural(elsewhere, isEmpty ? 'match' : 'more match', isEmpty ? 'matches' : 'more matches')} in all prompts
        </button>
      )}
    </div>
  );
});

export default List;
