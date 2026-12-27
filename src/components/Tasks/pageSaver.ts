/*
 * Saves the text of a task's page, without any screen in it. One save at a time and the newest text
 * last, so an older one can never land on top of it. Text that can't be saved is kept and tried
 * again, also after the page is closed. When the page was changed on another device as well, nothing
 * is overwritten until the person chooses.
 */
import {isOffline, isShort} from '../Notes/shell/unsaved';

export type PageState = 'clash' | 'failed' | 'saved' | 'saving' | 'waiting';
export type PageChoice = 'both' | 'mine' | 'theirs';
export interface PageSnapshot {
  error: string | null;
  state: PageState;
}
/** When a copy was saved. Null: nothing has been written on the page yet. Undefined: not known. */
type Stamp = string | null | undefined;
/** The HTTP status, when the page was saved, and (if it was changed elsewhere) its text there */
export interface PageAnswer {
  content?: string;
  status: number;
  updatedAt?: Stamp;
}
/** Sends the text. `base`: the copy it was written on. `leaving`: the page is closing. */
export type SendPage = (text: string, base: Stamp, leaving: boolean) => Promise<PageAnswer>;
export type PageSaver = ReturnType<typeof createPageSaver>;

const PAUSE = 900;
const RETRY = [4_000, 10_000, 30_000, 60_000];
/** Answers that will be the same however often it's tried */
const isFinal = (status: number) => status === 400 || status === 404 || status === 413;
export const pageError = (status: number) => {
  if (status === 401) return 'You’ve been signed out. Sign in again in another tab, then save.';
  if (status === 404) return 'This task was deleted on another device. Copy what you still need.';
  if (status === 413) return 'This page is too large to save. Take out a picture, or attach it as a file.';
  if (status === 400) return 'This page couldn’t be saved.';
  return 'Not saved yet. Trying again by itself.';
};

export function createPageSaver(send: SendPage) {
  let left: string | null = null;
  /** The page as the server has it, as far as we know */
  let known: {at: Stamp; text?: string} = {at: undefined};
  /** Saves without an answer. One of them may have been stored all the same. */
  const unanswered = new Set<string>();
  /** The text from another device, while it isn't decided yet */
  let theirs: string | null = null;
  /** The last save failed: true until one gets through, whatever is typed in the meantime */
  let isStuck = false;
  let snapshot: PageSnapshot = {error: null, state: 'saved'};
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;
  let isOpen = false;
  /** It was said that the closed page isn't saved */
  let isTold = false;
  const listeners = new Set<() => void>();

  const show = (state: PageState, error: string | null = null) => {
    if (snapshot.state === state && snapshot.error === error) return;
    snapshot = {error, state};
    listeners.forEach(tell => tell());
  };
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), ms);
  };
  const remember = (text: string) => {
    if (!isOffline()) unanswered.add(text);
    if (unanswered.size > 10) unanswered.delete(Array.from(unanswered)[0]);
  };

  async function run() {
    while (left !== null && theirs === null) {
      const sent = left;
      show('saving');
      remember(sent);
      const answer: PageAnswer = await send(sent, known.at, !isOpen).catch(() => ({status: 0}));
      isStuck = answer.status !== 200 && answer.status !== 409;
      if (answer.status === 409) {
        const other = answer.content || '';
        // Our own text from a save whose answer got lost, or the one we started from: not a change made elsewhere
        const isOurs = unanswered.has(other) || other === known.text;
        known = {at: answer.updatedAt, text: other};
        unanswered.clear();
        if (!isOurs) theirs = other;
        continue;
      }
      if (answer.status !== 200) {
        show('failed', pageError(answer.status));
        if (!isFinal(answer.status)) wait(RETRY[Math.min(tries++, RETRY.length - 1)]);
        return;
      }
      tries = 0;
      unanswered.clear();
      known = {at: answer.updatedAt, text: sent};
      if (left === sent) left = null;
      saver.onSaved?.(sent);
      // More was typed in the meantime
      if (left !== null && isOpen) {
        show('waiting');
        wait(PAUSE);
        return;
      }
    }
    show(theirs === null ? 'saved' : 'clash');
  }

  /** Closed: what couldn't be saved is said, once. An open page shows it itself. */
  const rest = () => {
    if (isOpen) return;
    if (left === null) {
      if (isTold) saver.onStuck?.(null);
      isTold = false;
      saver.onIdle?.();
    } else if (!isTold && (theirs !== null || snapshot.error)) {
      isTold = true;
      saver.onStuck?.(theirs !== null ? 'Its page was changed on another device as well. Open it to choose which text stays.' : snapshot.error);
    }
  };

  function save(): Promise<void> {
    clearTimeout(timer);
    if (running) return running;
    if (left === null || theirs !== null) {
      rest();
      return Promise.resolve();
    }
    running = run().finally(() => {
      running = null;
      rest();
    });
    return running;
  }

  const saver = {
    /** The page was closed and everything in it is saved */
    onIdle: null as (() => void) | null,
    /** Its editor handed over the last words just after it was closed */
    onNeeded: null as (() => void) | null,
    onSaved: null as ((text: string) => void) | null,
    /** The page was closed and something on it isn't saved: why. Null: now it is after all. */
    onStuck: null as ((why: string | null) => void) | null,

    read: () => snapshot,
    subscribe(tell: () => void) {
      listeners.add(tell);
      return () => {
        listeners.delete(tell);
      };
    },
    /** What isn't saved yet, if anything */
    unsaved: () => left,
    /** The page came from the server. */
    loaded(text: string, at: Stamp) {
      known = {at, text};
    },

    write(text: string) {
      left = text;
      tries = 0;
      if (!isOpen) saver.onNeeded?.();
      if (running || theirs !== null) return;
      show('waiting');
      if (isOpen) wait(PAUSE);
      else void save();
    },
    /** Typing has started and its text follows in a moment, or it turned out to change nothing. */
    typing(isTyping: boolean) {
      if (isTyping && snapshot.state === 'saved') show('waiting');
      else if (!isTyping && snapshot.state === 'waiting' && left === null) show('saved');
    },
    save,
    /** The person chose what to do with a page that was changed in two places. Returns the text it has now. */
    settle(choice: PageChoice) {
      const other = theirs || '';
      theirs = null;
      left = choice === 'theirs' ? null : choice === 'mine' ? left : `${left || ''}<hr>${other}`;
      if (left === null) show('saved');
      else void save();
      return left ?? other;
    },
    open() {
      isOpen = true;
      isTold = false;
    },
    close() {
      isOpen = false;
      void save();
    },
    /** Whether closing the browser now loses nothing. */
    isSafeToLeave: () => left === null || (theirs === null && !isStuck && !isOffline() && isShort(JSON.stringify(left))),
    /** The browser is about to go: send what is left without waiting for an answer. */
    leave() {
      if (left === null || theirs !== null) return;
      remember(left);
      // While another save is on its way its result isn't known yet, so this one isn't tied to it
      void send(left, running ? undefined : known.at, true).catch(() => undefined);
    },
  };
  return saver;
}
