'use client';
import {useMemo} from 'react';

import {notify} from '../Notes/shell/feedback';
import {saveTaskChanges, undoCompletion} from './taskActions';
import {useTaskCollection} from './TaskProvider';
import {statusOf, Task} from './types';

/** Changes to one task at a time. One that can't be saved is said; ticking a task off offers "Undo". */
export function useTicking() {
  const {run} = useTaskCollection();
  return useMemo(() => {
    const execute = async (key: string, action: () => Promise<unknown>) => {
      try {
        await run(key, action);
        return true;
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : 'That wasn’t saved. Try again.', {tone: 'error'});
        return false;
      }
    };
    const setStatus = (task: Task, status: string) => {
      if (statusOf(task) === status) return;
      void execute(task._id, async () => {
        const result = await saveTaskChanges(task, {isCompleted: status === 'done', status});
        if (result.warning) return notify(result.warning, {tone: 'error'});
        if (status !== 'done') return notify(status === 'todo' ? 'Task reopened' : 'Marked as in progress');
        notify('Task completed', {action: {label: 'Undo', run: () => void execute(task._id, () => undoCompletion(task, result.created?._id))}});
      });
    };
    return {execute, setStatus, toggle: (task: Task) => setStatus(task, statusOf(task) === 'done' ? 'todo' : 'done')};
  }, [run]);
}
