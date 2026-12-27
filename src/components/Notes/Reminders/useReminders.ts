'use client';
import {useCallback, useEffect, useRef, useState} from 'react';

import {api} from '../../Tasks/api';
import type {Task} from '../../Tasks/types';
import {type Put, useActions, wordsOf} from './useActions';

const NOTHING: Task[] = [];

/** All reminders, asked for each time the window opens. What is changed here or elsewhere on the page shows at once. */
export function useReminders(isOpen: boolean) {
  const [items, setItems] = useState<Task[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** How many completed long ago were left out */
  const [older, setOlder] = useState(0);
  const withOlder = useRef(false);

  // Counts what was changed here, so a list that was asked for before a change can't undo it
  const changes = useRef(0);
  const put = useCallback<Put>(change => {
    changes.current += 1;
    setItems(all => all && change(all));
  }, []);
  const onReload = () => {
    changes.current += 1;
    if (isOpen) void load();
  };
  const {fresh, ...rest} = useActions({items: items || NOTHING, name: 'reminders', onReload, put});

  const running = useRef<Promise<void> | null>(null);
  const load = useCallback(() => {
    const ask = async () => {
      try {
        for (let at = -1; at !== changes.current; ) {
          at = changes.current;
          const {olderDoneCount, tasks} = await api.listWithMeta(withOlder.current);
          if (at !== changes.current) continue;
          setItems(fresh(tasks));
          setOlder(olderDoneCount);
        }
        setError(null);
      } catch (cause) {
        setError(wordsOf(cause));
      }
      running.current = null;
    };
    running.current = running.current || ask();
    return running.current;
  }, [fresh]);
  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  const showOlder = useCallback(async () => {
    withOlder.current = true;
    await running.current;
    await load();
  }, [load]);
  return {...rest, error, items, load, older, showOlder};
}
export type Reminders = ReturnType<typeof useReminders>;
