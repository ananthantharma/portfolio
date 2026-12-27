'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one window; the long lists in it are memoised */
import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';

import {useModel} from '../ai/ask';
import {notify} from '../shell/feedback';
import {useRemoval} from '../shell/useRemoval';
import {useMedia} from '../useMedia';
import Board from './Board';
import {type Chat, isBlank, isBusy, nameOf} from './chat';
import type {Draft} from './Composer';
import {makeChats} from './store';
import type {Place} from './Thread';

interface Props {
  /** Without it, this account may not use the Google models */
  geminiApiKey: string | null;
  isOpen: boolean;
  onClose: () => void;
  /** Without it, this account may not use the OpenAI models */
  openaiApiKey: string | null;
}

const RAIL_KEY = 'ASSISTANT_RAIL_V1';
const readRail = () => {
  try {
    return localStorage.getItem(RAIL_KEY) !== 'false';
  } catch {
    return true;
  }
};

/**
 * Chats with an AI. This part stays when the window is closed: the chat that was open, what was
 * typed in each, where you were reading, and an answer that is still on its way.
 */
export default function AssistantWindow({geminiApiKey, isOpen, onClose, openaiApiKey}: Props) {
  const [model, setModel] = useModel('assistant');
  const [hasRail, setHasRail] = useState(readRail);
  const isNarrow = useMedia('(max-width: 760px)');
  const drafts = useRef(new Map<string, Draft>());
  const places = useRef(new Map<string, Place>());

  /** Nobody sees the chat it is in */
  const tell = (chat: Chat, isAnswered: boolean) => {
    if (isOpen && hasRail && !isNarrow) return;
    const text = isAnswered ? `There is an answer in “${nameOf(chat)}”.` : `“${nameOf(chat)}” wasn’t answered. Open the chat to try again.`;
    notify(text, {action: isOpen ? {label: 'Show', run: () => chats.open(chat.key)} : undefined, tone: isAnswered ? 'ok' : 'error'});
  };
  const latest = useRef({keys: {gemini: geminiApiKey, openai: openaiApiKey}, tell});
  latest.current = {keys: {gemini: geminiApiKey, openai: openaiApiKey}, tell};
  const [chats] = useState(() => makeChats({keys: () => latest.current.keys, model, onDone: (chat, isAnswered) => latest.current.tell(chat, isAnswered)}));
  const state = useSyncExternalStore(chats.subscribe, chats.get, chats.get);

  useEffect(() => chats.show(isOpen), [chats, isOpen]);
  useEffect(() => {
    window.addEventListener('online', chats.saveAll);
    return () => window.removeEventListener('online', chats.saveAll);
  }, [chats]);

  // What only exists on this page isn't left behind without a question
  const isAtRisk = state.chats.some(chat => chat.save === 'failed' || isBusy(chat));
  useEffect(() => {
    if (!isAtRisk) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [isAtRisk]);

  const {remove: removeSoon} = useRemoval<{key: string; wasOpen: boolean}>('chats', {
    onBack: ([{item}]) => {
      chats.putBack(item.key);
      const {chats: all, current} = chats.get();
      const shown = all.find(chat => chat.key === current);
      if (item.wasOpen && shown && isBlank(shown)) chats.open(item.key);
    },
    send: ([key], isLeaving) => chats.destroy(key, isLeaving),
  });
  const remove = (key: string) => {
    const wasOpen = chats.get().current === key;
    chats.take(key);
    removeSoon([{at: 0, item: {key, wasOpen}}], [key], 'Chat deleted');
  };

  if (!isOpen) return null;
  return (
    <Board
      allowed={{gemini: !!geminiApiKey, openai: !!openaiApiKey}}
      chats={chats}
      drafts={drafts.current}
      hasRail={hasRail}
      isNarrow={isNarrow}
      onClose={onClose}
      onModel={(key, next) => {
        setModel(next);
        chats.pick(key, next);
      }}
      onRail={next => {
        setHasRail(next);
        try {
          localStorage.setItem(RAIL_KEY, String(next));
        } catch {
          // storage unavailable: it still holds for this visit
        }
      }}
      onRemove={remove}
      places={places.current}
      state={state}
    />
  );
}
