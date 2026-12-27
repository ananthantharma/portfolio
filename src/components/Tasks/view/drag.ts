'use client';
import React, {useState} from 'react';

const TASK = 'text/task-id';
const GROUP = 'text/section-key';

/** What a task needs to be picked up and dropped on a group, a board column or a list. */
export const dragTask = (id: string) => ({
  draggable: true,
  onDragEnd: (e: React.DragEvent<HTMLElement>) => delete e.currentTarget.dataset.dragging,
  onDragStart: (e: React.DragEvent<HTMLElement>) => {
    e.dataTransfer.setData(TASK, id);
    e.dataTransfer.effectAllowed = 'move';
    const el = e.currentTarget;
    // After the browser has taken its picture of it
    requestAnimationFrame(() => (el.dataset.dragging = 'true'));
  },
});
export const dragGroup = (e: React.DragEvent, key: string) => {
  e.dataTransfer.setData(GROUP, key);
  e.dataTransfer.effectAllowed = 'move';
};

/**
 * Lets a place take dragged tasks and, with `onGroup`, dragged groups. Only that place is drawn again
 * while something hovers over it.
 */
export function useDrop(onTask: ((id: string) => void) | null, onGroup?: ((key: string) => void) | null) {
  const [over, setOver] = useState<'group' | 'task' | null>(null);
  const what = (e: React.DragEvent) => (onGroup && e.dataTransfer.types.includes(GROUP) ? 'group' : onTask && e.dataTransfer.types.includes(TASK) ? 'task' : null);
  return {
    over,
    props: {
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
      },
      onDragOver: (e: React.DragEvent) => {
        const kind = what(e);
        if (!kind) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(kind);
      },
      onDrop: (e: React.DragEvent) => {
        const kind = what(e);
        setOver(null);
        if (!kind) return;
        e.preventDefault();
        e.stopPropagation();
        if (kind === 'group') onGroup?.(e.dataTransfer.getData(GROUP));
        else onTask?.(e.dataTransfer.getData(TASK));
      },
    },
  };
}
