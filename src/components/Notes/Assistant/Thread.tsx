'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn when its chat changes; the turns in it are memoised */
import {ArrowDown} from 'lucide-react';
import React, {startTransition, useEffect, useLayoutEffect, useRef, useState} from 'react';

import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import {useMedia} from '../useMedia';
import {type Chat, isRefiner} from './chat';
import styles from './Thread.module.css';
import TurnView, {GreyLines, type TurnActions} from './TurnView';

/** Where a chat was left: at its end, or at a turn, that far from the top of the view. */
export type Place = 'end' | {by: number; id: string};

interface Props {
  chat: Chat;
  on: TurnActions;
  onRead: () => void;
  places: Map<string, Place>;
}

const NEAR = 32;
const FAR = 160;
/** How many turns are drawn at once */
const FIRST = 10;
const leftOf = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight;

/**
 * What was said. The view goes along only while you are at the end: further up, nothing moves under
 * your eyes. An answer that is longer than the view is shown from its question on.
 */
export default function Thread({chat, on, onRead, places}: Props) {
  const {key, loadProblem, turns} = chat;
  const hasTurns = !!turns?.length;
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const isAtEnd = useRef(true);
  /** How much there is from the top of the view to the end */
  const below = useRef(0);
  /** How high the view and what is in it were, the last time it was looked at */
  const size = useRef('');
  const [place] = useState(() => places.get(key));
  const [isAway, setIsAway] = useState(false);
  const [hasNew, setHasNew] = useState(false);
  const [isWhole, setIsWhole] = useState(false);

  const view = useStable({
    go: (to: number) => {
      if (!box.current) return;
      box.current.scrollTop = to;
      isAtEnd.current = leftOf(box.current) < NEAR;
      view.look();
    },
    look: () => {
      if (!box.current) return;
      const left = leftOf(box.current);
      const now = `${box.current.clientHeight}/${box.current.scrollHeight}`;
      // When something grew, the browser may have moved the view by itself: that is nobody leaving the end
      if (left < NEAR || now === size.current) isAtEnd.current = left < NEAR;
      size.current = now;
      below.current = left + box.current.clientHeight;
      setIsAway(left > FAR);
      if (isAtEnd.current) setHasNew(false);
    },
    toEnd: () => view.go(box.current?.scrollHeight || 0),
  });

  // The latest turns, or the ones you were at, are there at once. The rest follows without holding up the keyboard.
  const at = place && place !== 'end' ? turns?.findIndex(turn => turn.id === place.id) ?? -1 : -1;
  const from = isWhole || !turns ? 0 : Math.max(0, (at < 0 ? turns.length : at) - FIRST);
  useEffect(() => {
    if (hasTurns) startTransition(() => setIsWhole(true));
  }, [hasTurns]);
  useLayoutEffect(() => {
    if (isWhole && !isAtEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight - below.current;
  }, [isWhole]);

  // Back to where it was left
  useLayoutEffect(() => {
    const [el, all] = [box.current, list.current];
    if (!hasTurns || !el || !all) return;
    const turn = place && place !== 'end' ? all.querySelector<HTMLElement>(`[data-turn="${place.id}"]`) : null;
    if (turn && place && place !== 'end') view.go(turn.offsetTop - place.by);
    else view.toEnd();
    return () => {
      const top = Array.from(all.children as HTMLCollectionOf<HTMLElement>).find(each => each.offsetTop + each.offsetHeight > el.scrollTop);
      places.set(key, isAtEnd.current || !top ? 'end' : {by: top.offsetTop - el.scrollTop, id: top.dataset.turn || ''});
    };
  }, [hasTurns, key, place, places, view]);

  const last = turns?.[turns.length - 1];
  const before = useRef(last);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = last;
    if (!box.current || !last || last === was) return;
    if (last.state === 'busy' && last.id !== was?.id) return view.toEnd();
    if (was?.state !== 'busy' || last.id !== was.id || last.state === 'busy') return;
    if (!isAtEnd.current) return setHasNew(!!last.answer);
    const turn = list.current?.lastElementChild as HTMLElement;
    if (turn.offsetHeight < box.current.clientHeight) view.toEnd();
    else view.go(turn.offsetTop - 12);
  }, [last, view]);

  // Text that is drawn a moment later, a picture, a box that grows: the end stays in view
  useEffect(() => {
    if (!box.current || !list.current) return;
    const watch = new ResizeObserver(() => (isAtEnd.current ? view.toEnd() : view.look()));
    watch.observe(box.current);
    watch.observe(list.current);
    return () => watch.disconnect();
  }, [hasTurns, view]);

  return (
    <div className={styles.thread}>
      <div aria-label="Conversation" className={styles.log} onScroll={view.look} ref={box} role="log" tabIndex={0}>
        {turns ? (
          hasTurns ? (
            <div className={styles.list} ref={list}>
              {turns.slice(from).map(turn => (
                <TurnView key={turn.id} on={on} turn={turn} />
              ))}
            </div>
          ) : (
            <Empty isForEmail={isRefiner(chat)} />
          )
        ) : loadProblem ? (
          <div className={styles.empty} role="alert">
            <b>This chat didn’t open</b>
            <p>{loadProblem}</p>
            <button className={`${ui.btn} ${ui.outline}`} onClick={onRead} type="button">
              Try again
            </button>
          </div>
        ) : (
          <div aria-label="Opening the chat" className={styles.list} role="status">
            <GreyLines />
          </div>
        )}
      </div>
      {(isAway || hasNew) && (
        <button aria-label={hasNew ? undefined : 'Go to the latest'} className={`${ui.btn} ${ui.outline} ${styles.down}`} data-tip={hasNew ? undefined : 'Go to the latest'} onClick={view.toEnd} type="button">
          {hasNew && 'New answer'}
          <ArrowDown />
        </button>
      )}
    </div>
  );
}

function Empty({isForEmail}: {isForEmail: boolean}) {
  const isTouch = useMedia('(pointer: coarse)');
  const how = isTouch ? 'add them with the paper clip' : 'paste them, or drop them anywhere in this window';
  return (
    <div className={styles.empty}>
      <b>{isForEmail ? 'Paste an email or a rough note' : 'What can I help you with?'}</b>
      <p>{isForEmail ? 'It comes back clear and friendly, in everyday office words. Then say what should be different.' : `Type your question below. Pictures, PDFs, Word and Excel files can go along: ${how}.`}</p>
    </div>
  );
}
