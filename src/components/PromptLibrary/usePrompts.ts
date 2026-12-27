'use client';
import {useCallback, useEffect, useRef, useState} from 'react';

import {notify} from '../Notes/shell/feedback';
import {putBack, useRemoval} from '../Notes/shell/useRemoval';
import {promptLibraryApi} from './api';
import {categoryOf, type Draft, GENERAL, type Prompt} from './prompts';

const words = (cause: unknown) => (cause instanceof TypeError ? 'You seem to be offline. Try again.' : cause instanceof Error ? cause.message : 'Something went wrong. Try again.');
type Change = Partial<Pick<Prompt, 'category' | 'favorite' | 'pinned'>>;

/** Every saved prompt. What is changed here shows at once. */
export function usePrompts() {
  const [items, setItems] = useState<Prompt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useRef<Prompt[]>([]);
  now.current = items || [];

  // Counts what was changed here, so a list that was asked for before a change can't undo it
  const changes = useRef(0);
  const put = useCallback((change: (all: Prompt[]) => Prompt[]) => {
    changes.current += 1;
    setItems(all => change(all || []));
  }, []);
  const patch = useCallback((id: string, with_: Partial<Prompt>) => put(all => all.map(p => (p._id === id ? {...p, ...with_} : p))), [put]);
  const {isGone, remove: removeSoon} = useRemoval<Prompt>('prompts', {
    onBack: gone => put(all => putBack(all, gone)),
    send: (ids, isLeaving) => Promise.all(ids.map(id => promptLibraryApi.remove(id, isLeaving))),
  });

  const load = useCallback(async () => {
    try {
      for (let at = -1; at !== changes.current; ) {
        at = changes.current;
        const list = await promptLibraryApi.list();
        if (at === changes.current) setItems(list.filter(p => !isGone(p._id)));
      }
      setError(null);
    } catch (cause) {
      setError(words(cause));
    }
  }, [isGone]);
  useEffect(() => {
    void load();
  }, [load]);

  // Changes to one prompt go out one after the other: the last one made is the one that stays
  const lines = useRef(new Map<string, Promise<unknown>>());
  const send = useCallback((id: string, change: Parameters<typeof promptLibraryApi.update>[1]) => {
    const mine = (lines.current.get(id) || Promise.resolve()).catch(() => undefined).then(() => promptLibraryApi.update(id, change));
    lines.current.set(id, mine);
    return mine;
  }, []);

  /** Shows it at once, and takes it back when it couldn't be saved. */
  const change = useCallback(
    async (id: string, with_: Change) => {
      const before = now.current.find(p => p._id === id);
      if (!before) return false;
      patch(id, with_);
      try {
        await send(id, with_);
        return true;
      } catch (cause) {
        patch(id, Object.fromEntries((Object.keys(with_) as (keyof Change)[]).map(key => [key, before[key]])));
        notify(`Not saved. ${words(cause)}`, {tone: 'error'});
        return false;
      }
    },
    [patch, send],
  );
  /** It was copied. */
  const used = useCallback(
    (id: string) => {
      put(all => all.map(p => (p._id === id ? {...p, lastUsedAt: new Date().toISOString(), useCount: (p.useCount || 0) + 1} : p)));
      // Only a number: not worth a notice when it can't be saved
      send(id, {used: true}).catch(() => undefined);
    },
    [put, send],
  );
  /** Changes a prompt, or makes a new one. Throws with what went wrong. */
  const save = useCallback(
    async (id: string | null, {category, content, description, title}: Draft) => {
      const draft = {category: category.trim() || GENERAL, content, description: description.trim(), title: title.trim()};
      try {
        const saved = id ? await send(id, draft) : await promptLibraryApi.create(draft);
        put(all => (id ? all.map(p => (p._id === id ? {...p, ...saved} : p)) : [saved, ...all]));
        return saved;
      } catch (cause) {
        throw new Error(words(cause));
      }
    },
    [put, send],
  );
  const remove = useCallback(
    (prompt: Prompt) => {
      const at = now.current.findIndex(p => p._id === prompt._id);
      if (at < 0) return;
      put(all => all.filter(p => p._id !== prompt._id));
      removeSoon([{at, item: prompt}], [prompt._id], `Deleted “${prompt.title}”`);
    },
    [put, removeSoon],
  );
  /** Gives a category another name; with the name of another category, its prompts join that one. */
  const rename = useCallback(
    async (from: string, to: string) => {
      const ids = new Set(now.current.filter(p => categoryOf(p) === from).map(p => p._id));
      const move = (category: string) => put(all => all.map(p => (ids.has(p._id) ? {...p, category} : p)));
      if (!ids.size) return true;
      move(to);
      try {
        await promptLibraryApi.renameCategory(from, to);
        return true;
      } catch (cause) {
        move(from);
        notify(`Not changed. ${words(cause)}`, {tone: 'error'});
        return false;
      }
    },
    [put],
  );
  return {change, error, items, load, remove, rename, save, used};
}
