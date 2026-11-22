/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {Keyboard, X} from 'lucide-react';
import React, {useEffect} from 'react';
import {createPortal} from 'react-dom';

const GROUPS: {title: string; items: {keys: string[]; desc: string}[]}[] = [
  {
    title: 'Navigation & Views',
    items: [
      {keys: ['⌘', 'K'], desc: 'Open Command Palette'},
      {keys: ['1'], desc: 'Category cards view (default)'},
      {keys: ['2'], desc: 'List view'},
      {keys: ['3'], desc: 'Kanban Board view'},
      {keys: ['4'], desc: 'Calendar Planner view'},
      {keys: ['5'], desc: 'Eisenhower Priority Matrix'},
      {keys: ['6'], desc: 'Insights & Analytics'},
      {keys: ['/'], desc: 'Focus search'},
      {keys: ['Esc'], desc: 'Close panel / clear selection'},
    ],
  },
  {
    title: 'Fast Task Actions',
    items: [
      {keys: ['N'], desc: 'Focus quick-add bar'},
      {keys: ['J', 'K'], desc: 'Move up / down in task list'},
      {keys: ['Enter'], desc: 'Open highlighted task'},
      {keys: ['E'], desc: 'Complete highlighted task'},
      {keys: ['F'], desc: 'Start Zen Focus Timer on highlighted task'},
      {keys: ['X'], desc: 'Select / deselect highlighted task for bulk actions'},
      {keys: ['⌘', 'Z'], desc: 'Undo last completed task'},
      {keys: ['?'], desc: 'Toggle shortcuts help'},
    ],
  },
  {
    title: 'Quick-Add Natural Language',
    items: [
      {keys: ['!high', '!med', '!low'], desc: 'Set task priority'},
      {keys: ['today', 'tomorrow', 'fri', 'in 3d'], desc: 'Set due date automatically'},
      {keys: ['~30m', '~1h30m'], desc: 'Set time estimate'},
      {keys: ['#tag', '@label'], desc: 'Add tags or label'},
    ],
  },
];

export default function ShortcutsModal({dark, onClose}: {dark: boolean; onClose: () => void}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div
        className={`w-full max-w-2xl overflow-hidden rounded-3xl border shadow-2xl ${
          dark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'
        }`}>
        <div className={`flex items-center justify-between border-b px-6 py-4 ${dark ? 'border-slate-800' : 'border-slate-100'}`}>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
              <Keyboard className="h-4.5 w-4.5" />
            </span>
            <h2 className="text-[16px] font-bold">Keyboard Shortcuts & Power Tips</h2>
          </div>
          <button
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            onClick={onClose}
            type="button">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="grid max-h-[70vh] grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
          {GROUPS.map(g => (
            <div className={g.title.startsWith('Quick-Add') ? 'md:col-span-2' : ''} key={g.title}>
              <h3 className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.title}</h3>
              <div className="space-y-2">
                {g.items.map(it => (
                  <div className="flex items-center justify-between gap-3 text-[12.5px]" key={it.desc}>
                    <span className={dark ? 'text-slate-300' : 'text-slate-600'}>{it.desc}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {it.keys.map(k => (
                        <kbd
                          className={`rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                            dark ? 'border-slate-700 bg-slate-800 text-slate-200' : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                          key={k}>
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
