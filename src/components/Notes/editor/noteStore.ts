import type {INotePage, INoteTab} from '@/models/NotePage';

/*
 * The tabs of the open note and their saving, without any screen in it. Text saves by itself a
 * moment after the last change and only what changed is sent. An edit made on another device is
 * merged in; when the same tab was changed in both places nothing is overwritten until the
 * person chooses.
 */

/** A tab on screen. `key` stays the same while the note is open; `id` is the server's, once it has one. */
export interface NoteTab {
  color: string;
  content: string;
  id?: string;
  isFlagged: boolean;
  isImportant: boolean;
  key: string;
  title: string;
}
export type SaveState = 'clash' | 'failed' | 'saved' | 'saving' | 'waiting';
export type ClashChoice = 'both' | 'mine' | 'theirs';
export interface NoteSnapshot {
  /** The same tab was changed here and on another device (`theirs` is the other text) */
  clash: {key: string; theirs: string} | null;
  error: string | null;
  /** Saved at least once since the note was opened */
  isSavedHere: boolean;
  state: SaveState;
  tabs: NoteTab[];
}
export interface SaveBody {
  baseUpdatedAt?: string;
  tabs: Array<Omit<INoteTab, 'content'> & {content?: string}>;
}
export type Send = (body: SaveBody, leaving: boolean) => Promise<{data?: INotePage; status: number}>;

const WHITE = '#ffffff';
const PAUSE = 1500;
const RETRY = [4_000, 10_000, 30_000, 60_000];
const FIELDS = ['title', 'color', 'isImportant', 'isFlagged', 'content'] as const;

let made = 0;
const newKey = () => `t${++made}`;
const stamp = (value: unknown) => (value ? new Date(value as string).getTime() : 0);

/** The tabs of a note in their order. A note from before there were tabs shows as one. */
export function tabsOf(page: Pick<INotePage, 'content' | 'isFlagged' | 'isImportant' | 'tabs' | 'title'>): NoteTab[] {
  if (page.tabs?.length)
    return [...page.tabs]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map(tab => ({
        color: tab.color || WHITE,
        content: tab.content || '',
        id: tab._id ? String(tab._id) : undefined,
        isFlagged: !!tab.isFlagged,
        isImportant: !!tab.isImportant,
        key: newKey(),
        title: tab.title,
      }));
  return [{color: WHITE, content: page.content || '', isFlagged: !!page.isFlagged, isImportant: !!page.isImportant, key: newKey(), title: page.title || 'General'}];
}

const isSame = (a: NoteTab, b: NoteTab) => FIELDS.every(field => a[field] === b[field]);
const areSame = (a: NoteTab[], b: NoteTab[]) => a.length === b.length && a.every((tab, i) => tab.key === b[i].key && isSame(tab, b[i]));

/** What to send: every tab's details, but the text only of tabs whose text changed. */
function bodyOf(tabs: NoteTab[], base: NoteTab[]): SaveBody {
  const known = new Map(base.filter(tab => tab.id).map(tab => [tab.id, tab.content]));
  return {
    tabs: tabs.map(({color, content, id, isFlagged, isImportant, title}, order) => ({
      ...(id ? {_id: id} : {}),
      color,
      isFlagged,
      isImportant,
      order,
      title: title.trim() || 'Untitled',
      ...(id && known.get(id) === content ? {} : {content}),
    })),
  };
}

/** Changes made here (`mine`) and elsewhere (`theirs`) since `base`, put together. */
export function mergeTabs(base: NoteTab[], mine: NoteTab[], theirs: NoteTab[]) {
  const find = (tabs: NoteTab[], id?: string) => (id ? tabs.find(tab => tab.id === id) : undefined);
  let clash: NoteSnapshot['clash'] = null;
  const tabs: NoteTab[] = [];
  mine.forEach(tab => {
    if (!tab.id) {
      tabs.push(tab);
      return;
    }
    const old = find(base, tab.id);
    const other = find(theirs, tab.id);
    if (!other) {
      // Deleted there. What was written here since then stays, as a new tab.
      if (!old || !isSame(tab, old)) tabs.push({...tab, id: undefined});
      return;
    }
    const pick = <K extends keyof NoteTab>(field: K) => (old && tab[field] === old[field] ? other[field] : tab[field]);
    if (tab.content !== other.content && old?.content !== tab.content && old?.content !== other.content) clash = clash || {key: tab.key, theirs: other.content};
    tabs.push({
      color: pick('color'),
      content: pick('content'),
      id: tab.id,
      isFlagged: pick('isFlagged'),
      isImportant: pick('isImportant'),
      key: tab.key,
      title: pick('title'),
    });
  });
  theirs.forEach(other => {
    if (find(mine, other.id)) return;
    const old = find(base, other.id);
    // Deleted here, unless it was written in there since
    if (!old || old.content !== other.content) tabs.push(other);
  });
  return {clash: clash as NoteSnapshot['clash'], tabs: tabs.length ? tabs : theirs.length ? theirs : mine.slice(0, 1)};
}

const messageFor = (status: number) => {
  if (status === 401) return 'You’ve been signed out. Sign in again in another tab, then save.';
  if (status === 404) return 'This note was deleted on another device. Copy what you still need.';
  if (status === 413) return 'This tab is too large to save. Take out a picture, or attach it as a file.';
  if (status === 400) return 'This change couldn’t be saved.';
  return 'Not saved yet. Trying again by itself.';
};
/** Browsers let a closing page send about this much */
const isShort = (body: SaveBody) => new Blob([JSON.stringify(body)]).size < 60_000;
/** Answers that will be the same however often it's tried */
const isFinal = (status: number) => status === 400 || status === 404 || status === 413;

export type NoteStore = ReturnType<typeof createNoteStore>;

export function createNoteStore(page: INotePage, options: {onSaved: (page: INotePage) => void; send: Send}) {
  let tabs = tabsOf(page);
  /** The note as the server has it, as far as we know */
  let base = tabs;
  let updatedAt = page.updatedAt;
  let snapshot: NoteSnapshot = {clash: null, error: null, isSavedHere: false, state: 'saved', tabs};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let tries = 0;
  let isOpen = true;
  let onIdle: (() => void) | null = null;
  const listeners = new Set<() => void>();

  const show = (next: Partial<NoteSnapshot>) => {
    snapshot = {...snapshot, tabs, ...next};
    listeners.forEach(tell => tell());
  };
  const isDirty = () => !areSame(tabs, base);
  const wait = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void save(), ms);
  };
  /** Something changed: show it and save it soon. Long tabs wait a little longer. */
  const changed = (ms = PAUSE) => {
    if (snapshot.clash) {
      show({});
      return;
    }
    tries = 0;
    show({error: null, state: running ? 'saving' : isDirty() ? 'waiting' : 'saved'});
    if (!isDirty() || running) return;
    if (!isOpen || !ms) void save();
    else wait(ms);
  };
  const change = (key: string, next: Partial<NoteTab>) => {
    const now = tabs.find(tab => tab.key === key);
    if (!now || isSame(now, {...now, ...next})) return false;
    tabs = tabs.map(tab => (tab === now ? {...tab, ...next} : tab));
    return true;
  };
  /** The server's copy becomes the base; what was changed here stays on top of it. */
  const takeIn = (note: INotePage) => {
    updatedAt = note.updatedAt;
    const theirs = tabsOf(note).map(tab => ({...tab, key: tabs.find(mine => mine.id && mine.id === tab.id)?.key || tab.key}));
    const merged = mergeTabs(base, tabs, theirs);
    base = theirs;
    tabs = merged.tabs;
    return merged.clash;
  };

  async function run() {
    for (let round = 0; round < 6; round++) {
      if (snapshot.clash || !isDirty()) break;
      const sent = tabs;
      show({state: 'saving'});
      let answer: Awaited<ReturnType<Send>>;
      try {
        answer = await options.send({baseUpdatedAt: updatedAt as unknown as string, ...bodyOf(sent, base)}, false);
      } catch {
        answer = {status: 0};
      }
      if (answer.status === 409 && answer.data) {
        store.collect?.();
        const clash = takeIn(answer.data);
        if (clash) {
          show({clash, state: 'clash'});
          return;
        }
        continue;
      }
      if (answer.status !== 200 || !answer.data) {
        show({error: messageFor(answer.status), state: 'failed'});
        if (!isFinal(answer.status)) wait(RETRY[Math.min(tries++, RETRY.length - 1)]);
        return;
      }
      tries = 0;
      const {summary: _summary, ...saved} = answer.data as INotePage & {summary?: boolean};
      // The answer lists the tabs in the order they were sent: new ones learn their id
      const ids = new Map(sent.map((tab, i) => [tab.key, tab.id || (saved.tabs?.[i]?._id ? String(saved.tabs[i]._id) : undefined)]));
      base = sent.map(tab => (tab.id ? tab : {...tab, id: ids.get(tab.key)}));
      tabs = tabs === sent ? base : tabs.map(tab => (tab.id || !ids.has(tab.key) ? tab : {...tab, id: ids.get(tab.key)}));
      updatedAt = saved.updatedAt;
      options.onSaved({...saved, tabs: base.map(({content, id, key: _key, ...rest}, order) => ({...rest, _id: id, content, order}))} as INotePage);
      show({error: null, isSavedHere: true, state: isDirty() ? 'waiting' : 'saved'});
      if (isDirty() && isOpen) {
        wait(PAUSE);
        return;
      }
    }
    if (!snapshot.clash) show({state: isDirty() ? 'waiting' : 'saved'});
  }

  function save(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    store.collect?.();
    if (running) return running.then(() => (isDirty() && !snapshot.clash && snapshot.state !== 'failed' ? save() : undefined));
    if (!isDirty() || snapshot.clash) {
      if (!isDirty()) onIdle?.();
      return Promise.resolve();
    }
    running = run().finally(() => {
      running = null;
      if (!isDirty()) onIdle?.();
    });
    return running;
  }

  const store = {
    /** Set by the editor: hands over text it is still holding back */
    collect: null as (() => void) | null,

    read: () => snapshot,
    subscribe(tell: () => void) {
      listeners.add(tell);
      return () => {
        listeners.delete(tell);
      };
    },
    isDirty,

    /** The text of a tab changed. */
    write(key: string, content: string) {
      if (change(key, {content})) changed(content.length > 300_000 ? 5000 : content.length > 60_000 ? 2500 : PAUSE);
      else store.typing(false);
    },
    /** Typing has started and its text follows in a moment, or it turned out to change nothing. */
    typing(isTyping: boolean) {
      if (isTyping && snapshot.state === 'saved') show({state: 'waiting'});
      else if (!isTyping && snapshot.state === 'waiting' && !isDirty()) show({state: 'saved'});
    },
    update(key: string, next: Partial<Pick<NoteTab, 'color' | 'isFlagged' | 'isImportant' | 'title'>>) {
      if (change(key, next)) changed(400);
    },
    /** Without a name it becomes "Tab 3", or the next number that is free. */
    add(next: Partial<NoteTab> = {}, at = tabs.length) {
      const taken = new Set(tabs.map(tab => tab.title));
      let number = tabs.length + 1;
      while (taken.has(`Tab ${number}`)) number++;
      const tab: NoteTab = {color: WHITE, content: '', isFlagged: false, isImportant: false, title: `Tab ${number}`, ...next, id: undefined, key: newKey()};
      tabs = [...tabs.slice(0, at), tab, ...tabs.slice(at)];
      changed(0);
      return tab.key;
    },
    remove(key: string) {
      if (tabs.length < 2) return;
      tabs = tabs.filter(tab => tab.key !== key);
      changed(0);
    },
    move(key: string, to: number) {
      const from = tabs.findIndex(tab => tab.key === key);
      if (from === -1 || from === to || to < 0 || to >= tabs.length) return;
      const next = [...tabs];
      next.splice(to, 0, ...next.splice(from, 1));
      tabs = next;
      changed(400);
    },

    save,
    /** The person chose what to do with a tab that was changed in two places. */
    settle(choice: ClashChoice) {
      const {clash} = snapshot;
      if (!clash) return;
      const at = tabs.findIndex(tab => tab.key === clash.key);
      snapshot = {...snapshot, clash: null};
      if (choice === 'theirs') change(clash.key, {content: clash.theirs});
      if (choice === 'both') {
        const copy: NoteTab = {...tabs[at], content: clash.theirs, id: undefined, key: newKey(), title: `${tabs[at].title} (other device)`};
        tabs = [...tabs.slice(0, at + 1), copy, ...tabs.slice(at + 1)];
      }
      changed(0);
    },
    /** A copy of the note arrived (it was opened again, or changed on another device). */
    receive(note: INotePage) {
      if (stamp(note.updatedAt) <= stamp(updatedAt)) return;
      store.collect?.();
      const clash = takeIn(note);
      if (clash) show({clash, state: 'clash'});
      else changed();
    },
    /** Only the note's details changed (its name, a pin): the text the server has is still the one we know. */
    follow(from: unknown, to: unknown) {
      if (from && stamp(from) === stamp(updatedAt)) updatedAt = to as typeof updatedAt;
    },
    /** Whether closing the browser now loses nothing. */
    isSafeToLeave() {
      store.collect?.();
      return !isDirty() || (!snapshot.clash && isShort(bodyOf(tabs, base)));
    },
    /** The browser is about to go: send what is left without waiting for an answer. */
    leave() {
      store.collect?.();
      if (!isDirty() || snapshot.clash) return;
      const body = bodyOf(tabs, base);
      // While another save is on its way its result isn't known yet, so this one isn't tied to it
      void options.send(running ? body : {baseUpdatedAt: updatedAt as unknown as string, ...body}, isShort(body)).catch(() => undefined);
    },
    open() {
      isOpen = true;
      onIdle = null;
    },
    /** The note is no longer on screen: save now rather than in a moment. */
    close(whenIdle?: () => void) {
      isOpen = false;
      onIdle = whenIdle || null;
      return save();
    },
  };
  return store;
}

// Notes that still have something to save stay here, so going back to one finds the same text
const kept = new Map<string, NoteStore>();

let isWatching = false;
/** Hidden, closed or back online: every note with something left to save is taken care of, open or not. */
function watchPage() {
  if (isWatching || typeof window === 'undefined') return;
  isWatching = true;
  const saveAll = () => kept.forEach(store => void store.save());
  window.addEventListener('online', saveAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveAll();
  });
  window.addEventListener('pagehide', () => kept.forEach(store => store.leave()));
  window.addEventListener('beforeunload', event => {
    // Asks only when closing now would lose something
    if (Array.from(kept.values()).every(store => store.isSafeToLeave())) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

/** The store of a note: the one still saving, if there is one, or a new one. */
export function openNoteStore(page: INotePage, options: {onSaved: (page: INotePage) => void; send: Send}): NoteStore {
  watchPage();
  const id = String(page._id);
  const unfinished = kept.get(id);
  if (unfinished?.isDirty()) {
    unfinished.open();
    unfinished.receive(page);
    return unfinished;
  }
  const store = createNoteStore(page, options);
  const {close, open} = store;
  store.open = () => {
    open();
    kept.set(id, store);
  };
  store.close = () =>
    close(() => {
      if (kept.get(id) === store) kept.delete(id);
    });
  store.open();
  return store;
}
