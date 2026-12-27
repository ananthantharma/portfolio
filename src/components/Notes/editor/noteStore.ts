import type {INotePage, INoteTab} from '@/models/NotePage';

import {isOffline, isShort, lookAfter} from '../shell/unsaved';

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
/** The same tab was changed here and on another device (`theirs` is the other text) */
interface Clash {
  key: string;
  theirs: string;
}
export interface NoteSnapshot {
  /** The one to choose about now; the next one follows */
  clash: Clash | null;
  error: string | null;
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

const nameOf = ({title}: Pick<NoteTab, 'title'>) => title.trim() || 'Untitled';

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
      title: nameOf({title}),
      ...(id && known.get(id) === content ? {} : {content}),
    })),
  };
}

/** Changes made here (`mine`) and elsewhere (`theirs`) since `base`, put together. A tab has the same key in all three. */
export function mergeTabs(base: NoteTab[], mine: NoteTab[], theirs: NoteTab[]) {
  const find = (tabs: NoteTab[], key: string) => tabs.find(tab => tab.key === key);
  const clashes: Clash[] = [];
  const tabs: NoteTab[] = [];
  mine.forEach(tab => {
    const old = find(base, tab.key);
    const other = find(theirs, tab.key);
    if (!other) {
      // New here, or deleted there. In that case what was written here since then stays, as a new tab.
      if (!old || !isSame(tab, old)) tabs.push({...tab, id: undefined});
      return;
    }
    const pick = <K extends keyof NoteTab>(field: K) => (old && tab[field] === old[field] ? other[field] : tab[field]);
    if (tab.content !== other.content && old?.content !== tab.content && old?.content !== other.content) clashes.push({key: tab.key, theirs: other.content});
    tabs.push({
      color: pick('color'),
      content: pick('content'),
      id: other.id,
      isFlagged: pick('isFlagged'),
      isImportant: pick('isImportant'),
      key: tab.key,
      title: pick('title'),
    });
  });
  theirs.forEach(other => {
    if (find(mine, other.key)) return;
    const old = find(base, other.key);
    // Deleted here, unless it was written in there since
    if (!old || old.content !== other.content) tabs.push(other);
  });
  return {clashes, tabs: tabs.length ? inOrder(base, mine, theirs, tabs) : theirs.length ? theirs : mine.slice(0, 1)};
}
/** The order chosen here if tabs were moved here, else the one from there. A tab only known here stays behind the one it follows. */
function inOrder(base: NoteTab[], mine: NoteTab[], theirs: NoteTab[], tabs: NoteTab[]) {
  const shared = (from: NoteTab[], other: NoteTab[]) => from.filter(tab => other.some(one => one.key === tab.key)).map(tab => tab.key);
  if (shared(mine, base).join() !== shared(base, mine).join()) return tabs;
  const keys = shared(theirs, tabs);
  let at = 0;
  mine.forEach(({key}) => {
    if (keys.includes(key)) at = keys.indexOf(key) + 1;
    else if (tabs.some(tab => tab.key === key)) keys.splice(at++, 0, key);
  });
  return [...tabs].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
}

const messageFor = (status: number) => {
  if (status === 401) return 'You’ve been signed out. Sign in again in another tab, then save.';
  if (status === 404) return 'This note was deleted on another device. Copy what you still need.';
  if (status === 413) return 'This tab is too large to save. Take out a picture, or attach it as a file.';
  if (status === 400) return 'This change couldn’t be saved.';
  return 'Not saved yet. Trying again by itself.';
};
/** Answers that will be the same however often it's tried */
const isFinal = (status: number) => status === 400 || status === 404 || status === 413;

export type NoteStore = ReturnType<typeof createNoteStore>;
interface Options {
  /** Closed, and nothing is left to save */
  onIdle?: () => void;
  /** Open, or its editor handed over the last words just after it was closed */
  onNeeded?: () => void;
  onSaved: (page: INotePage) => void;
  /** Closed, and something in it isn't saved: why. Null: now it is after all. */
  onStuck?: (why: string | null) => void;
  send: Send;
}

export function createNoteStore(page: INotePage, options: Options) {
  let tabs = tabsOf(page);
  /** The note as the server has it, as far as we know */
  let base = tabs;
  let updatedAt = page.updatedAt;
  let snapshot: NoteSnapshot = {clash: null, error: null, state: 'saved', tabs};
  let clashes: Clash[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let tries = 0;
  /** The last save failed: true until one gets through, whatever is typed in the meantime */
  let isStuck = false;
  /** Saves without an answer. One of them may have been stored all the same. */
  const unanswered = new Set<NoteTab[]>();
  /** The editors that show this note. Each hands over text it is still holding back. */
  const editors = new Set<() => void>();
  const collect = () => editors.forEach(hand => hand());
  let isOpen = true;
  /** It was said that something in the closed note isn't saved */
  let isTold = false;
  const listeners = new Set<() => void>();
  const onSaved = new Set([options.onSaved]);

  const show = (next: Partial<NoteSnapshot>) => {
    snapshot = {...snapshot, clash: clashes[0] || null, tabs, ...next};
    listeners.forEach(tell => tell());
  };
  const isDirty = () => !areSame(tabs, base) || unanswered.size > 0;
  const wait = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void save(), ms);
  };
  /** Something changed: show it and save it soon. Long tabs wait a little longer. */
  const changed = (ms = PAUSE) => {
    if (clashes.length) {
      show({});
      return;
    }
    tries = 0;
    if (!isOpen && isDirty()) options.onNeeded?.();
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
  /** What a save sends, remembered for when its answer never comes. */
  const bodyToSend = () => {
    if (!isOffline()) unanswered.add(tabs);
    if (unanswered.size > 10) unanswered.delete(Array.from(unanswered)[0]);
    return bodyOf(tabs, base);
  };
  /** The server's copy becomes the base; what was changed here stays on top of it. */
  const takeIn = (note: INotePage) => {
    updatedAt = note.updatedAt;
    const sent = Array.from(unanswered).reverse().flat();
    unanswered.clear();
    const stored = tabsOf(note);
    // A note from before there were tabs has one without an id
    const [only] = base.length === 1 && !base[0].id ? base : [];
    const isOnly = only && (stored.find(tab => tab.content === only.content) || stored.find(tab => tab.title === only.title) || stored[0]);
    const known = new Map(base.map(tab => [tab.key, tab]));
    const taken = new Set<string>();
    const theirs = stored.map(tab => {
      const same =
        [...tabs, ...base].find(one => !!one.id && one.id === tab.id) ||
        sent.find(one => !one.id && !taken.has(one.key) && one.content === tab.content && nameOf(one) === tab.title) ||
        (tab === isOnly ? only : tab);
      taken.add(same.key);
      // This is what was sent from here: a change of ours, not one made elsewhere
      const ours = sent.find(one => one.key === same.key && one.content === tab.content);
      if (ours) known.set(ours.key, ours);
      return {...tab, key: same.key};
    });
    const merged = mergeTabs(Array.from(known.values()), tabs, theirs);
    base = theirs;
    tabs = merged.tabs;
    // Choices still to be made stay, with the newest text from there
    clashes = [...clashes.filter(old => !merged.clashes.some(one => one.key === old.key)), ...merged.clashes];
  };

  async function run() {
    for (let round = 0; round < 6; round++) {
      if (clashes.length || !isDirty()) break;
      const sent = tabs;
      const isRepeat = unanswered.has(sent);
      show({state: 'saving'});
      let answer: Awaited<ReturnType<Send>>;
      try {
        answer = await options.send({baseUpdatedAt: updatedAt as unknown as string, ...bodyToSend()}, false);
      } catch {
        answer = {status: 0};
      }
      isStuck = !answer.data || (answer.status !== 200 && answer.status !== 409);
      // Refused, so it wasn't stored
      if (answer.status >= 400 && answer.status < 500 && !isRepeat) unanswered.delete(sent);
      if (answer.status === 409 && answer.data) {
        collect();
        takeIn(answer.data);
        if (clashes.length) {
          show({error: null, state: 'clash'});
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
      unanswered.clear();
      const {summary: _summary, ...saved} = answer.data as INotePage & {summary?: boolean};
      // The answer lists the tabs in the order they were sent: new ones learn their id
      const ids = new Map(sent.map((tab, i) => [tab.key, tab.id || (saved.tabs?.[i]?._id ? String(saved.tabs[i]._id) : undefined)]));
      base = sent.map(tab => (tab.id ? tab : {...tab, id: ids.get(tab.key)}));
      tabs = tabs === sent ? base : tabs.map(tab => (tab.id || !ids.has(tab.key) ? tab : {...tab, id: ids.get(tab.key)}));
      updatedAt = saved.updatedAt;
      const note = {...saved, tabs: base.map(({content, id, key: _key, ...rest}, order) => ({...rest, _id: id, content, order}))} as INotePage;
      onSaved.forEach(tell => tell(note));
      show({error: null, state: isDirty() ? 'waiting' : 'saved'});
      if (isDirty() && isOpen) {
        wait(PAUSE);
        return;
      }
    }
    if (!clashes.length) show({state: isDirty() ? 'waiting' : 'saved'});
  }

  /** Closed: what couldn't be saved is said, once. An open note shows it itself. */
  const rest = () => {
    if (isOpen) return;
    if (!isDirty()) {
      if (isTold) options.onStuck?.(null);
      isTold = false;
      options.onIdle?.();
    } else if (!isTold && (clashes.length || snapshot.error)) {
      isTold = true;
      options.onStuck?.(clashes.length ? 'It was changed on another device as well. Open it to choose which text stays.' : snapshot.error);
    }
  };

  function save(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    collect();
    if (running) return running.then(() => (isDirty() && !clashes.length && snapshot.state !== 'failed' ? save() : undefined));
    if (!isDirty() || clashes.length) {
      rest();
      return Promise.resolve();
    }
    running = run().finally(() => {
      running = null;
      rest();
    });
    return running;
  }

  const store = {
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
      const [clash, ...others] = clashes;
      if (!clash) return;
      clashes = others;
      const at = tabs.findIndex(tab => tab.key === clash.key);
      if (at !== -1 && choice === 'theirs') change(clash.key, {content: clash.theirs});
      else if (choice !== 'mine') {
        // If the tab was deleted here since, the other text comes last
        const like = tabs[at] || base.find(tab => tab.key === clash.key) || tabs[0];
        const copy: NoteTab = {...like, content: clash.theirs, id: undefined, key: newKey(), title: at === -1 ? like.title : `${like.title} (other device)`};
        const to = at === -1 ? tabs.length : at + 1;
        tabs = [...tabs.slice(0, to), copy, ...tabs.slice(to)];
      }
      changed(0);
    },
    /** A copy of the note arrived (it was opened again, or changed on another device). */
    receive(note: INotePage) {
      if (stamp(note.updatedAt) <= stamp(updatedAt)) return;
      collect();
      takeIn(note);
      if (clashes.length) show({state: 'clash'});
      else changed();
    },
    /** Only the note's details changed (its name, a pin): the text the server has is still the one we know. */
    follow(from: unknown, to: unknown) {
      if (from && stamp(from) === stamp(updatedAt)) updatedAt = to as typeof updatedAt;
    },
    /** Whether closing the browser now loses nothing. */
    isSafeToLeave() {
      collect();
      return !isDirty() || (!clashes.length && !isStuck && !isOffline() && isShort(JSON.stringify(bodyOf(tabs, base))));
    },
    /** The browser is about to go: send what is left without waiting for an answer. */
    leave() {
      collect();
      if (!isDirty() || clashes.length) return;
      const body = bodyToSend();
      // While another save is on its way its result isn't known yet, so this one isn't tied to it
      void options.send(running ? body : {baseUpdatedAt: updatedAt as unknown as string, ...body}, isShort(JSON.stringify(body))).catch(() => undefined);
    },
    /** An editor shows the note. Call what it returns when it no longer does: the last one to go saves at once. */
    join(hand: () => void) {
      editors.add(hand);
      isOpen = true;
      isTold = false;
      options.onNeeded?.();
      return () => {
        editors.delete(hand);
        if (editors.size) return;
        isOpen = false;
        void save();
      };
    },
    /** On screen somewhere, or something in it isn't saved yet */
    isNeeded: () => editors.size > 0 || isDirty(),
    alsoTell: (tell: Options['onSaved']) => void onSaved.add(tell),
  };
  return store;
}

// Notes that are open, or closed with something still to save: going back to one finds the same text
const kept = new Map<string, NoteStore>();

/** The store of a note: the one that is open somewhere or still saving, if there is one, or a new one. */
export function openNoteStore(page: INotePage, options: Pick<Options, 'onSaved' | 'onStuck' | 'send'>): NoteStore {
  lookAfter(kept);
  const id = String(page._id);
  const there = kept.get(id);
  if (there?.isNeeded()) {
    there.alsoTell(options.onSaved);
    return there;
  }
  const store = createNoteStore(page, {
    ...options,
    onIdle: () => {
      if (kept.get(id) === store) kept.delete(id);
    },
    onNeeded: () => kept.set(id, store),
  });
  kept.set(id, store);
  return store;
}
