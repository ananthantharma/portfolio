'use client';
/* eslint-disable react-memo/require-usememo -- one short list, drawn only while open */
import {MagnifyingGlassIcon, XMarkIcon} from '@heroicons/react/24/outline';
import {Pin} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {matchesTool, Tool, TOOL_GROUPS, ToolId, TOOLS} from './tools';
import styles from './ToolsLauncher.module.css';
import {preloadTool} from './ToolWindows';
import ui from './ui.module.css';
import {useDialog} from './useDialog';

/** All tools in one window: named, described, searchable, and pinnable to the top bar. */
const ToolsLauncher = React.memo(function ToolsLauncher({
  isAdmin,
  onClose,
  onOpenTool,
  onTogglePin,
  pinned,
}: {
  isAdmin: boolean;
  onClose: () => void;
  onOpenTool: (id: ToolId) => void;
  onTogglePin: (id: ToolId) => void;
  pinned: ToolId[];
}) {
  const dialog = useDialog(onClose);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const tools = TOOLS.filter(tool => (isAdmin || !tool.admin) && matchesTool(tool, query));
  // Pinned tools come first, in the order of the top bar
  const groups: Array<{label: string; tools: Tool[]}> = query.trim()
    ? [{label: `${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}`, tools}]
    : [
        {label: 'Pinned to the top bar', tools: pinned.map(id => tools.find(t => t.id === id)).filter((t): t is Tool => !!t)},
        ...TOOL_GROUPS.map(label => ({label: label as string, tools: tools.filter(t => t.group === label && !pinned.includes(t.id))})),
      ].filter(g => g.tools.length);
  const flat = groups.flatMap(g => g.tools);

  // The one they rest on starts downloading, so it opens at once
  const likely = flat[active]?.id;
  useEffect(() => {
    if (!likely) return undefined;
    const timer = setTimeout(() => preloadTool(likely), 80);
    return () => clearTimeout(timer);
  }, [likely]);

  const open = (tool: Tool | undefined) => {
    if (!tool) return;
    onClose();
    onOpenTool(tool.id);
  };

  const move = (to: number) => {
    const next = Math.max(0, Math.min(flat.length - 1, to));
    setActive(next);
    list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({block: 'nearest'});
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Two columns on wide screens: up and down jump a row, left and right a column
    const step = window.matchMedia('(max-width: 600px)').matches ? 1 : 2;
    if (e.key === 'ArrowDown') move(active + step);
    else if (e.key === 'ArrowUp') move(active - step);
    else if (e.key === 'ArrowRight' && !query) move(active + 1);
    else if (e.key === 'ArrowLeft' && !query) move(active - 1);
    else if (e.key === 'Enter') open(flat[active]);
    else return;
    e.preventDefault();
  };

  let index = -1;
  return (
    <dialog
      aria-label="Tools"
      className={styles.launcher}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      ref={dialog}>
      <div className={styles.head}>
        <MagnifyingGlassIcon />
        <input
          aria-label="Find a tool"
          autoComplete="off"
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Find a tool"
          type="text"
          value={query}
        />
        <button aria-label="Close" className={ui.iconBtn} onClick={onClose} type="button">
          <XMarkIcon />
        </button>
      </div>
      <div className={styles.body} ref={list}>
        {groups.map(group => (
          <section aria-label={group.label} key={group.label}>
            <h3 className={styles.group}>{group.label}</h3>
            <div className={styles.grid}>
              {group.tools.map(tool => {
                index += 1;
                const at = index;
                const isPinned = pinned.includes(tool.id);
                return (
                  <div className={styles.row} data-index={at} data-on={at === active} key={tool.id} onPointerMove={() => active !== at && setActive(at)}>
                    <button className={styles.tool} onClick={() => open(tool)} type="button">
                      <tool.Icon />
                      <span>
                        <strong>{tool.label}</strong>
                        <small>{tool.hint}</small>
                      </span>
                    </button>
                    <button
                      aria-label={isPinned ? `Unpin ${tool.label} from the top bar` : `Pin ${tool.label} to the top bar`}
                      aria-pressed={isPinned}
                      className={styles.pin}
                      onClick={() => onTogglePin(tool.id)}
                      type="button">
                      <Pin fill={isPinned ? 'currentColor' : 'none'} strokeWidth={1.7} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {!flat.length && <p className={styles.none}>No tool matches “{query}”. Try a word like “email”, “picture” or “people”.</p>}
      </div>
      <p className={styles.foot}>Pinned tools sit in the top bar. Every tool is also in search (Ctrl K).</p>
    </dialog>
  );
});

export default ToolsLauncher;
