'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one window; the long lists in it are memoised */
import {Copy, CornerDownLeft, Mail, MoreHorizontal, PanelLeft, Pencil, Plus, Sparkles, Trash2} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import type {ModelOption, Provider} from '../ai/ask';
import AskText from '../shell/AskText';
import {notify} from '../shell/feedback';
import lazyPart from '../shell/lazyPart';
import lib from '../shell/library.module.css';
import {Popover, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {type Pasted} from '../shell/Window';
import {readyMarkdown} from './Answer';
import styles from './Assistant.module.css';
import type {Attached} from './attach';
import {type Chat, chatText, isBlank, isBusy, isRefiner, nameOf} from './chat';
import Composer, {type ComposerHandle, type Draft, Note} from './Composer';
import Rail, {type RailActions} from './Rail';
import type {Chats, ChatsState} from './store';
import Thread, {type Place} from './Thread';
import type {TurnActions} from './TurnView';

const PictureViewer = lazyPart(() => import('../shell/PictureViewer'));

interface Props {
  allowed: Record<Provider, boolean>;
  chats: Chats;
  drafts: Map<string, Draft>;
  hasRail: boolean;
  isNarrow: boolean;
  onClose: () => void;
  onModel: (key: string, model: ModelOption) => void;
  onRail: (hasRail: boolean) => void;
  onRemove: (key: string) => void;
  places: Map<string, Place>;
  state: ChatsState;
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify(done);
  } catch {
    notify('Could not copy. Select the text and copy it yourself.', {tone: 'error'});
  }
}

/** What there is to see: the chats on the left, what was said in one of them, and the box to go on with it. */
export default function Board({allowed, chats, drafts, hasRail, isNarrow, onClose, onModel, onRail, onRemove, places, state}: Props) {
  const chat = state.chats.find(each => each.key === state.current) as Chat;
  const {key} = chat;
  const composer = useRef<ComposerHandle>(null);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const [renaming, setRenaming] = useState<{anchor: HTMLElement; chat: Chat} | null>(null);
  const [viewed, setViewed] = useState<{at: number; pictures: Attached[]} | null>(null);
  const [isOver, setIsOver] = useState(false);
  const {menu, open: openMenu} = useMenu();

  const copyChat = async (what: Chat) => {
    if (!what.turns) await chats.read(what.key);
    const turns = chats.get().chats.find(each => each.key === what.key)?.turns;
    if (turns) await copy(chatText(turns), 'Chat copied');
    else notify('The chat couldn’t be opened to copy it. Try again.', {tone: 'error'});
  };
  const chatMenu = (e: React.MouseEvent, what: Chat) => {
    const anchor = e.currentTarget as HTMLElement;
    openMenu(
      e,
      [
        {Icon: Pencil, label: 'Rename', onSelect: () => setRenaming({anchor, chat: what})},
        {Icon: Copy, label: 'Copy the chat', onSelect: () => void copyChat(what)},
        {kind: 'separator'},
        {Icon: Trash2, danger: true, label: 'Delete', onSelect: () => onRemove(what.key)},
      ],
      'What to do with the chat',
      'end',
    );
  };

  const onRow = useStable<RailActions>({
    menu: chatMenu,
    open: next => {
      setSheet(null);
      chats.open(next);
    },
    refresh: () => void chats.refresh(),
    remove: onRemove,
    start: isForEmail => {
      setSheet(null);
      chats.start(isForEmail);
    },
  });
  const onTurn = useStable<TurnActions>({
    again: id => {
      void readyMarkdown();
      chats.answer(key, id);
    },
    change: id => {
      const draft = chats.takeBack(key, id);
      if (draft) composer.current?.put(draft);
    },
    menu: (e, {files, question}) =>
      openMenu(
        e,
        [
          !!question?.text && {Icon: Copy, label: 'Copy the question', onSelect: () => void copy(question.text, 'Question copied')},
          {Icon: CornerDownLeft, label: 'Use the question again', onSelect: () => composer.current?.put({files, text: question?.text || ''})},
        ],
        'What to do with the question',
      ),
    show: (pictures, at) => setViewed({at, pictures}),
  });

  const onPaste = (e: Pasted) => {
    const files = Array.from(e.clipboardData?.files || []);
    const text = e.clipboardData?.getData('text/plain') || '';
    // Copied cells come as text and as a picture of them: the text is meant. A copied file comes with its name.
    const isOnlyNames = text.split(/\r?\n/).every(line => !line.trim() || files.some(file => line.trim().endsWith(file.name)));
    if (files.length && isOnlyNames) composer.current?.add(files);
    else if (text.trim() && !isTyping(e.target)) composer.current?.insert(text);
    else return;
    e.preventDefault();
  };

  const name = isBlank(chat) && !isRefiner(chat) ? '' : nameOf(chat);
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => (isNarrow ? setSheet(sheet ? null : e.currentTarget) : onRail(!hasRail));
  return (
    <>
      <Window
        Icon={Sparkles}
        actions={
          <>
            {!isBlank(chat) && !isNarrow && (
              <button aria-haspopup="menu" aria-label="More for this chat" className={ui.iconBtn} data-tip="More" onClick={e => chatMenu(e, chat)} type="button">
                <MoreHorizontal />
              </button>
            )}
            {(isNarrow || !hasRail) && (
              <button aria-label="New chat" className={ui.iconBtn} data-tip="New chat" onClick={() => chats.start()} type="button">
                <Plus />
              </button>
            )}
            <button aria-expanded={isNarrow ? !!sheet : hasRail} aria-label="Chats" className={`${ui.iconBtn} ${styles.toggle}`} data-tip={hasRail && !isNarrow ? 'Hide the chats' : 'Show the chats'} onClick={toggle} type="button">
              <PanelLeft />
            </button>
          </>
        }
        height="min(820px, 92dvh)"
        isFree
        label="AI assistant"
        maxKey="ASSISTANT_WINDOW_MAX"
        onClose={onClose}
        onPaste={onPaste}
        title={
          <span className={styles.heading} data-rail={hasRail}>
            <span>AI assistant</span>
            {name && (
              <b>
                {isRefiner(chat) && <Mail aria-label="Email refiner" data-tip="Email refiner" role="img" />}
                {name}
              </b>
            )}
            {chat.save === 'saving' && <small>Saving…</small>}
          </span>
        }
        width={hasRail ? '1060px' : '680px'}>
        <div
          className={lib.body}
          onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
          }}
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setIsOver(true);
          }}
          onDrop={e => {
            setIsOver(false);
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            composer.current?.add(Array.from(e.dataTransfer.files));
          }}>
          {hasRail && !isNarrow && <Rail on={onRow} state={state} />}
          <div className={styles.main}>
            <Thread chat={chat} key={key} on={onTurn} onRead={() => void chats.read(key)} places={places} />
            <Composer
              allowed={allowed}
              canAsk={!!chat.turns}
              chatKey={key}
              drafts={drafts}
              isBusy={isBusy(chat)}
              isForEmail={isRefiner(chat)}
              key={`box-${key}`}
              model={chat.model}
              note={
                chat.save === 'failed' && (
                  <Note action={{label: 'Try again', run: () => void chats.save(key)}}>This chat isn’t saved. {chat.saveProblem}</Note>
                )
              }
              onAsk={(text, files) => {
                void readyMarkdown();
                return chats.ask(key, text, files);
              }}
              onModel={next => onModel(key, next)}
              onStop={() => chats.stop(key)}
              ref={composer}
            />
          </div>
          {isOver && <div className={lib.drop}>Drop it to add it to your question</div>}
        </div>
        {sheet && isNarrow && (
          <Popover anchor={sheet} label="Chats" onClose={() => setSheet(null)}>
            <Rail isSheet on={onRow} state={state} />
          </Popover>
        )}
        {menu}
        {renaming && (
          <AskText align="end" anchor={renaming.anchor} done="Rename" label="Rename the chat" onClose={() => setRenaming(null)} onDone={text => void chats.rename(renaming.chat.key, text)} value={nameOf(renaming.chat)} />
        )}
      </Window>
      {viewed && <Viewer {...viewed} onAt={at => setViewed({...viewed, at})} onClose={() => setViewed(null)} />}
    </>
  );
}

/** The pictures of a question as they came, not as small as they were sent. */
function Viewer({at, onAt, onClose, pictures}: {at: number; onAt: (at: number) => void; onClose: () => void; pictures: Attached[]}) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const made = pictures.map(({file}) => URL.createObjectURL(file));
    setUrls(made);
    return () => made.forEach(url => URL.revokeObjectURL(url));
  }, [pictures]);
  return <PictureViewer at={at} onAt={onAt} onClose={onClose} pictures={pictures.map(({name}, i) => ({name, src: urls[i]}))} />;
}
