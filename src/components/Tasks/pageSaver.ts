/*
 * Saves the text of a task's page, without any screen in it. One save at a time and the newest text
 * last, so an older one can never land on top of it. Text that can't be saved is kept and tried
 * again, also after the page is closed.
 */
export type PageState = 'failed' | 'saved' | 'saving' | 'waiting';
export interface PageSnapshot {
  error: string | null;
  state: PageState;
}
/** Sends the text; answers with the HTTP status. `leaving`: the page is closing. */
export type SendPage = (text: string, leaving: boolean) => Promise<number>;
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
  let snapshot: PageSnapshot = {error: null, state: 'saved'};
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;
  let isOpen = false;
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

  async function run() {
    while (left !== null) {
      const sent = left;
      show('saving');
      const status = await send(sent, !isOpen).catch(() => 0);
      if (status !== 200) {
        show('failed', pageError(status));
        if (!isFinal(status)) wait(RETRY[Math.min(tries++, RETRY.length - 1)]);
        return;
      }
      tries = 0;
      if (left === sent) left = null;
      saver.onSaved?.(sent);
      // More was typed in the meantime
      if (left !== null && isOpen) {
        show('waiting');
        wait(PAUSE);
        return;
      }
    }
    show('saved');
  }

  function save(): Promise<void> {
    clearTimeout(timer);
    if (running) return running;
    if (left !== null)
      running = run().finally(() => {
        running = null;
        if (left === null && !isOpen) saver.onIdle?.();
      });
    return running || Promise.resolve();
  }

  const saver = {
    /** The page was closed and everything in it is saved */
    onIdle: null as (() => void) | null,
    onSaved: null as ((text: string) => void) | null,

    read: () => snapshot,
    subscribe(tell: () => void) {
      listeners.add(tell);
      return () => {
        listeners.delete(tell);
      };
    },
    /** What isn't saved yet, if anything */
    unsaved: () => left,

    write(text: string) {
      left = text;
      tries = 0;
      if (running) return;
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
    open() {
      isOpen = true;
    },
    close() {
      isOpen = false;
      if (left !== null) void save();
      else if (!running) saver.onIdle?.();
    },
    /** The browser is about to go: send what is left without waiting for an answer. */
    leave() {
      if (left !== null) void send(left, true).catch(() => 0);
    },
  };
  return saver;
}
