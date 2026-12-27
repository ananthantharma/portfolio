'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- open for a moment, one at a time */
import React, {useMemo, useState} from 'react';

import ui from '../shell/ui.module.css';
import styles from './editor.module.css';
import {EMOJI_GROUPS} from './emojis';

const RECENT_KEY = 'recentEmojis';
const COLUMNS = 8;
function readRecent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Emoji by group, or by a word such as “rocket” or “happy”. */
export default function EmojiPicker({onPick}: {onPick: (emoji: string) => void}) {
  const [query, setQuery] = useState('');
  const [recent] = useState(readRecent);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wanted = words.join(' ');
  const found = useMemo(() => {
    if (!wanted) return null;
    const seen = new Set<string>();
    // Named exactly so, then starting with it, then the ones it is only about
    const rank = (names: string) => (names === wanted || names.startsWith(`${wanted} `) ? 0 : names.startsWith(wanted) ? 1 : 2);
    return EMOJI_GROUPS.flatMap(group => group.items)
      .filter(({emoji, words: names}) => {
        if (seen.has(emoji) || !(emoji === wanted || wanted.split(' ').every(word => ` ${names}`.includes(` ${word}`)))) return false;
        seen.add(emoji);
        return true;
      })
      .sort((a, b) => rank(a.words) - rank(b.words));
  }, [wanted]);

  const pick = (emoji: string) => {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...recent.filter(item => item !== emoji)].slice(0, 24)));
    } catch {
      // storage unavailable
    }
    onPick(emoji);
  };
  const nameOf = (emoji: string) => EMOJI_GROUPS.flatMap(group => group.items).find(item => item.emoji === emoji)?.words || emoji;
  const grid = (items: Array<{emoji: string; words: string}>) => (
    <div className={styles.emojis} data-columns={COLUMNS}>
      {items.map(({emoji, words: names}) => (
        <button aria-label={names} key={emoji} onClick={() => pick(emoji)} title={names} type="button">
          {emoji}
        </button>
      ))}
    </div>
  );

  return (
    <div className={styles.emojiPicker}>
      <input
        aria-label="Search emoji"
        autoComplete="off"
        autoFocus
        className={ui.field}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && found?.length) {
            e.preventDefault();
            pick(found[0].emoji);
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.currentTarget.parentElement?.querySelector<HTMLElement>('button')?.focus();
          }
        }}
        placeholder="Search, like “rocket” or “happy”"
        type="search"
        value={query}
      />
      <div className={styles.emojiList}>
        {found ? (
          found.length ? (
            grid(found)
          ) : (
            <p>No emoji for “{query.trim()}”.</p>
          )
        ) : (
          <>
            {recent.length > 0 && (
              <section>
                <h3>Recent</h3>
                {grid(recent.map(emoji => ({emoji, words: nameOf(emoji)})))}
              </section>
            )}
            {EMOJI_GROUPS.map(({items, label}) => (
              <section key={label}>
                <h3>{label}</h3>
                {grid(items)}
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
