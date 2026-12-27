'use client';
import {useEffect, useMemo, useRef, useState} from 'react';

import {askFirst} from '../Notes/shell/feedback';
import {categoryOf, GENERAL, inOrder, isInView, isMatch, kept, LONGEST, type Prompt, ranksOf, type Sort, type View, wordsOf} from './prompts';

interface Categories {
  all: Prompt[];
  onView: (view: View) => void;
  rename: (from: string, to: string) => Promise<boolean>;
  view: View;
}
/** The categories: those that prompts are in, and the new ones that still wait for their first prompt. */
export function useCategories({all, onView, rename, view}: Categories) {
  const [extra, setExtra] = useState(kept.categories);
  useEffect(() => {
    kept.categories = extra;
  }, [extra]);
  const categories = useMemo(() => {
    const counts = new Map(extra.map(name => [name, 0]));
    all.forEach(p => counts.set(categoryOf(p), (counts.get(categoryOf(p)) || 0) + 1));
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [all, extra]);
  const names = useMemo(() => categories.map(([name]) => name), [categories]);
  const isViewed = (name: string) => view.kind === 'category' && view.name === name;

  /** The name as it is already written, when there is a category called that. */
  const known = (name: string) => names.find(each => each.toLowerCase() === name.toLowerCase()) || name.slice(0, LONGEST.category);
  const add = (typed: string) => {
    const name = known(typed);
    setExtra(some => (some.includes(name) ? some : [...some, name]));
    onView({kind: 'category', name});
  };
  const change = async (from: string, to: string) => {
    if (names.includes(to)) {
      const body = `There already is a category called “${to}”. The prompts of both will be in one, and can’t be told apart any more.`;
      if (!(await askFirst({body, confirmLabel: 'Merge them', title: `Merge “${from}” into “${to}”?`}))) return;
    }
    if (!(await rename(from, to))) return;
    setExtra(some => some.map(name => (name === from ? to : name)));
    if (isViewed(from)) onView({kind: 'category', name: to});
  };
  /** Its prompts move to General. */
  const remove = async (name: string) => {
    const count = all.filter(p => categoryOf(p) === name).length;
    const body = `${count === 1 ? 'Its prompt moves' : `Its ${count} prompts move`} to ${GENERAL}.`;
    if (count && !(await askFirst({body, confirmLabel: 'Remove it', title: `Remove the category “${name}”?`}))) return;
    if (!(await rename(name, GENERAL))) return;
    setExtra(some => some.filter(each => each !== name));
    if (isViewed(name)) onView({kind: 'all'});
  };
  return {add, categories, known, names, remove, rename: change};
}

/** What is listed for a view and a search, in order, and how much the search finds elsewhere. */
export function useShown({all, isLoaded, query, sort, view}: {all: Prompt[]; isLoaded: boolean; query: string; sort: Sort; view: View}) {
  const latest = useRef(all);
  latest.current = all;
  // Not after every copy: a line that moved away under the pointer would have the next click copy another prompt
  // eslint-disable-next-line react-hooks/exhaustive-deps -- counted again only when something else is looked at
  const ranks = useMemo(() => ranksOf(latest.current), [isLoaded, query, sort, view]);
  return useMemo(() => {
    const words = wordsOf(query);
    const here = all.filter(p => isInView(p, view) && isMatch(p, words));
    const isRecent = view.kind === 'recent';
    const shown = inOrder(here, {query, ranks, sort: isRecent ? 'recent' : sort});
    const pinned = sort === 'smart' && !words.length && !isRecent && view.kind !== 'pinned' ? shown.filter(p => p.pinned).length : 0;
    return {
      elsewhere: words.length ? all.filter(p => isMatch(p, words)).length - here.length : 0,
      groups: pinned
        ? [
            {label: 'Pinned', some: shown.slice(0, pinned)},
            {label: 'Everything else', some: shown.slice(pinned)},
          ]
        : [{label: '', some: shown}],
      shown,
    };
  }, [all, query, ranks, sort, view]);
}
