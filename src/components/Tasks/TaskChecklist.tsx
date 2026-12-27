'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a few short lines, there only while the list is open */
import {Check, Plus, Trash2} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {api} from './api';
import AutoGrowText, {oneLine} from './AutoGrowText';
import styles from './TaskChecklist.module.css';
import {Subtask, Task} from './types';

/** A task's checklist, opened under its row: tick, rename, delete and add steps. Saves as you go. */
export default function TaskChecklist({task}: {task: Task}) {
  const [items, setItems] = useState<Subtask[]>(task.subtasks || []);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setItems(task.subtasks || []), [task.subtasks]);

  // The list updates first, then saves; a failed save puts it back
  const save = (next: Subtask[]) => {
    const before = items;
    setItems(next);
    setError(null);
    api.update(task._id, {subtasks: next}).catch(() => {
      setItems(before);
      setError('Not saved. Try again.');
    });
  };
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    save([...items, {title, isCompleted: false}]);
  };

  return (
    <div className={styles.list} onClick={e => e.stopPropagation()}>
      <ul>
        {items.map((item, i) => (
          <li data-done={item.isCompleted} key={item._id || `${i}-${item.title}`}>
            <button
              aria-label={`${item.isCompleted ? 'Not done' : 'Done'}: ${item.title}`}
              aria-pressed={item.isCompleted}
              className={styles.tick}
              onClick={() => save(items.map((x, j) => (j === i ? {...x, isCompleted: !x.isCompleted} : x)))}
              type="button">
              <Check strokeWidth={3.2} />
            </button>
            <AutoGrowText
              aria-label={`Checklist item ${i + 1}`}
              defaultValue={item.title}
              key={item.title}
              maxLength={300}
              onBlur={e => {
                const title = oneLine(e.target.value).trim();
                if (!title) e.target.value = item.title;
                else if (title !== item.title) save(items.map((x, j) => (j === i ? {...x, title} : x)));
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key !== 'Escape') return;
                e.stopPropagation();
                e.currentTarget.value = item.title;
                e.currentTarget.blur();
              }}
            />
            <button aria-label={`Delete ${item.title}`} className={styles.remove} onClick={() => save(items.filter((_, j) => j !== i))} title="Delete this item" type="button">
              <Trash2 />
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={e => {
          e.preventDefault();
          add();
        }}>
        <Plus />
        <input
          aria-label={`Add a checklist item to ${task.title}`}
          autoComplete="off"
          maxLength={300}
          onChange={e => setDraft(e.target.value)}
          placeholder={items.length ? 'Add another item' : 'Add a checklist item'}
          value={draft}
        />
      </form>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
