'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn when the chats change; its rows are memoised */
import {Mail, MoreHorizontal, Plus, Search} from 'lucide-react';
import React, {useMemo, useState} from 'react';

import {dayLabel, whenText} from '../Remember/store';
import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import styles from './Assistant.module.css';
import {type Chat, isBlank, isBusy, isRefiner, isUnsaved, nameOf} from './chat';
import type {ChatsState} from './store';

export interface RailActions {
  menu: (e: React.MouseEvent, chat: Chat) => void;
  open: (key: string) => void;
  refresh: () => void;
  remove: (key: string) => void;
  start: (isForEmail: boolean) => void;
}

const MANY = 8;
const iso = (at: number) => new Date(at).toISOString();

/** The chats: a new one, then every saved one with the latest on top. On a phone it is a sheet. */
export default function Rail({isSheet = false, on, state}: {isSheet?: boolean; on: RailActions; state: ChatsState}) {
  const {chats, current, isListed, listProblem} = state;
  const [query, setQuery] = useState('');
  const asked = query.trim().toLowerCase();
  const shown = chats.find(chat => chat.key === current);
  const listed = useMemo(() => chats.filter(chat => !isBlank(chat)).sort((a, b) => b.at - a.at), [chats]);
  const days = useMemo(() => {
    const groups: {chats: Chat[]; label: string}[] = [];
    for (const chat of listed) {
      if (asked && !nameOf(chat).toLowerCase().includes(asked)) continue;
      const label = dayLabel(iso(chat.at));
      if (groups[groups.length - 1]?.label === label) groups[groups.length - 1].chats.push(chat);
      else groups.push({chats: [chat], label});
    }
    return groups;
  }, [asked, listed]);

  const starter = (isForEmail: boolean) => (
    <div className={lib.entry} data-on={!!shown && isBlank(shown) && isRefiner(shown) === isForEmail}>
      <button onClick={() => on.start(isForEmail)} type="button">
        {isForEmail ? <Mail /> : <Plus />}
        <span>{isForEmail ? 'Email refiner' : 'New chat'}</span>
      </button>
    </div>
  );
  // The arrow keys go from chat to chat
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const by = {ArrowDown: 1, ArrowUp: -1}[e.key];
    if (!by || e.target instanceof HTMLInputElement) return;
    const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(`.${lib.entry} > button:first-child`));
    const at = all.findIndex(each => each.parentElement?.contains(e.target as Node));
    if (at < 0) return;
    e.preventDefault();
    all[at + by]?.focus();
  };

  return (
    <nav aria-label="Chats" className={`${lib.rail} ${styles.rail} ${isSheet ? lib.sheet : ''}`} onKeyDown={onKeyDown}>
      {starter(false)}
      {starter(true)}
      {(listed.length >= MANY || query) && (
        <label className={`${ui.search} ${styles.find}`}>
          <Search />
          <input
            aria-label="Find a chat"
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Escape' || !query) return;
              e.preventDefault();
              setQuery('');
            }}
            placeholder="Find a chat"
            type="search"
            value={query}
          />
        </label>
      )}
      {days.map(day => (
        <section key={day.label}>
          <h3>{day.label}</h3>
          <ul>
            {day.chats.map(chat => (
              <Row chat={chat} isOn={chat.key === current} isSheet={isSheet} key={chat.key} on={on} />
            ))}
          </ul>
        </section>
      ))}
      {!isListed && !listProblem && (
        <div aria-label="Loading the chats" className={styles.lines} role="status">
          <i />
          <i />
          <i />
        </div>
      )}
      {!isListed && listProblem && (
        <div className={lib.note} role="alert">
          <p>The saved chats didn’t load. {listProblem}</p>
          <button className={`${ui.btn} ${ui.outline}`} onClick={on.refresh} type="button">
            Try again
          </button>
        </div>
      )}
      {isListed && !listed.length && <p className={lib.note}>Your chats are kept here, on every device.</p>}
      {!!asked && !days.length && <p className={lib.note}>No chat is called “{query.trim()}”.</p>}
    </nav>
  );
}

/** What there is to know about a chat at a glance. */
function markOf(chat: Chat): [kind: string, words: string] | null {
  if (isBusy(chat)) return ['busy', 'Answering'];
  if (chat.isNew) return ['new', 'New answer'];
  if (isUnsaved(chat)) return ['unsaved', 'Not saved'];
  return null;
}

const Row = React.memo(function Row({chat, isOn, isSheet, on}: {chat: Chat; isOn: boolean; isSheet: boolean; on: RailActions}) {
  const name = nameOf(chat);
  const mark = markOf(chat);
  const when = whenText(iso(chat.at));
  return (
    <li className={lib.entry} data-on={isOn} onContextMenu={e => on.menu(e, chat)}>
      <button
        aria-current={isOn || undefined}
        data-tip={isSheet ? undefined : `${name} (${mark ? `${mark[1].toLowerCase()}, ` : ''}${chat.model.label}, ${when})`}
        data-tip-side="right"
        onClick={() => on.open(chat.key)}
        onKeyDown={e => {
          if (e.key === 'Delete') on.remove(chat.key);
        }}
        type="button">
        <span>{name}</span>
        {isRefiner(chat) && <Mail aria-label="Email refiner" role="img" />}
        {mark && <i aria-hidden className={styles.mark} data-kind={mark[0]} />}
        {mark && <span className="sr-only">{mark[1]}</span>}
        {isSheet && <small>{when}</small>}
      </button>
      <button aria-haspopup="menu" aria-label={`More for ${name}`} className={`${ui.iconBtn} ${ui.small}`} onClick={e => on.menu(e, chat)} type="button">
        <MoreHorizontal />
      </button>
    </li>
  );
});
