import {type Gone, type List, listCalled} from '../shell/removals';
import {isOffline, isShort, type Keeper, lookAfter} from '../shell/unsaved';
import {type AttentionItem, deleteRecord, fetchVendor, NOBODY, type ProjectDecision, type SavedLists, saveVendor, type VendorPatch, type VendorProfile} from './vendorApi';

/** Lists that are saved with the page, one entry at a time. */
type SavedList = keyof SavedLists;
const SAVED: SavedList[] = ['documents', 'internalContacts', 'keyContacts', 'links', 'talkingPoints'];
/** The entries of these are kept, changed and deleted by themselves. */
type RecordList = 'attention' | 'decisions';
const RECORDS: RecordList[] = ['attention', 'decisions'];

interface Entries extends SavedLists {
  attention: AttentionItem;
  decisions: ProjectDecision;
}
export type ListName = keyof Entries;
export type Entry<L extends ListName> = Entries[L];
type AnyEntry = Entry<ListName>;
interface Taken {
  item: AnyEntry;
  list: ListName;
}
/** What is to be saved: fields of the page, and entries of its lists. People still have all their details here. */
export interface Change extends VendorPatch {
  add?: {[L in SavedList]?: Entry<L>[]};
  change?: {[L in SavedList]?: {fields: Partial<Entry<L>>; id: string}[]};
  remove?: {[L in SavedList]?: string[]};
}
interface Waiting {
  /** It went along when the browser was being closed: the answer to that */
  along?: Promise<VendorProfile>;
  change: Change;
}
export interface ProfileApi {
  deleteRecord: (list: RecordList, id: string, isLeaving?: boolean) => Promise<VendorProfile>;
  load: () => Promise<VendorProfile>;
  save: (body: Record<string, unknown>, isLeaving?: boolean) => Promise<VendorProfile>;
}

const idOf = (item: AnyEntry) => String('contactId' in item ? item.contactId._id : item._id);
const keyOf = ({item, list}: Taken) => `${list} ${idOf(item)}`;
/** An id like the database gives: something new can be changed before it is saved. */
const newId = () =>
  Math.floor(Date.now() / 1000)
    .toString(16)
    .padStart(8, '0') + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');

/** The page as it will be once `change` is saved. */
export function withChange(profile: VendorProfile, change: Change): VendorProfile {
  const {add, brief, change: changed, orgChart, person, ...plain} = change;
  // What is taken out is known by itself: it could still come back
  delete plain.remove;
  const lists = SAVED.filter(list => add?.[list] || changed?.[list]).map(list => {
    const now = (profile[list] || []) as AnyEntry[];
    const known = new Set(now.map(idOf));
    const all = [...now, ...((add?.[list] || []) as AnyEntry[]).filter(item => !known.has(idOf(item)))];
    const changes = (changed?.[list] || []) as {fields: object; id: string}[];
    return [list, all.map(item => changes.reduce((entry, {fields, id}) => (id === idOf(entry) ? ({...entry, ...fields} as AnyEntry) : entry), item))];
  });
  return {
    ...profile,
    ...plain,
    ...(brief && {brief: {source: 'manual' as const, ...profile.brief, text: brief.text}}),
    ...(orgChart && {orgChart: {...profile.orgChart, ...orgChart}}),
    ...(person && {person: {...NOBODY, ...profile.person, ...person}}),
    ...Object.fromEntries(lists),
  };
}

/** The page without what was just taken out of it. */
function without(profile: VendorProfile, taken: Gone<Taken>[]): VendorProfile {
  if (!taken.length) return profile;
  const keys = new Set(taken.map(({item}) => keyOf(item)));
  return {...profile, ...Object.fromEntries([...SAVED, ...RECORDS].map(list => [list, ((profile[list] || []) as AnyEntry[]).filter(item => !keys.has(keyOf({item, list})))]))};
}

type Lists<T> = {[L in SavedList]?: T[]};
const joined = <T>(a: Lists<T> | undefined, b: Lists<T>) => ({...a, ...Object.fromEntries(Object.entries(b).map(([list, items]) => [list, [...(a?.[list as SavedList] || []), ...(items || [])]]))}) as Lists<T>;
/** Several changes as one. */
const together = (changes: Change[]) =>
  changes.reduce<Change>((all, {add, change, orgChart, person, remove, ...plain}) => {
    // Taken out and added again: it stays
    const left = add && all.remove ? Object.fromEntries(Object.entries(all.remove).map(([list, ids]) => [list, ids?.filter(id => !add[list as SavedList]?.some(item => idOf(item) === id))])) : all.remove;
    return {
      ...all,
      ...plain,
      ...(orgChart && {orgChart: {...all.orgChart, ...orgChart}}),
      ...(person && {person: {...all.person, ...person}}),
      ...(add && {add: joined(all.add as Lists<AnyEntry>, add as Lists<AnyEntry>) as Change['add']}),
      ...(change && {change: joined(all.change as Lists<unknown>, change as Lists<unknown>) as Change['change']}),
      ...((left || remove) && {remove: joined(left, remove || {})}),
    };
  }, {});

/** As it is sent: people by their id. */
const sent = (item: AnyEntry) => ('contactId' in item ? {contactId: item.contactId._id, note: item.note || '', role: item.role || ''} : item);
function bodyOf({add, change, ...rest}: Change): Record<string, unknown> {
  const each = <T, R>(lists: Lists<T>, to: (item: T, list: SavedList) => R) => Object.fromEntries(Object.entries(lists).map(([list, items]) => [list, (items || []).map(item => to(item, list as SavedList))]));
  return {
    ...rest,
    ...(add && {add: each(add as Lists<AnyEntry>, sent)}),
    ...(change && {change: each(change as Lists<{fields: object; id: string}>, ({fields, id}, list) => ({[list === 'keyContacts' || list === 'internalContacts' ? 'contactId' : '_id']: id, ...fields}))}),
  };
}

/**
 * What is saved with a vendor, project or person. A change shows at once and is sent after the ones
 * before it; one that can't be saved is taken back, and its promise says why. Lists are changed one
 * entry at a time, so an older copy of the page can't undo what was added elsewhere. What is taken out
 * of a list can be brought back for a few seconds.
 */
function createProfile(sectionId: string, api: ProfileApi) {
  let saved: VendorProfile | null = null;
  let taken: Gone<Taken>[] = [];
  let waiting: Waiting[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  // Counts the answers to changes: the page as it was asked for before one of them is older than that
  let answers = 0;
  let state = {error: '', profile: null as VendorProfile | null, version: 0};
  const listeners = new Set<() => void>();

  const show = (more?: Partial<typeof state>) => {
    const profile = saved && without(waiting.map(w => w.change).reduce(withChange, saved), taken);
    state = {...state, ...more, profile};
    listeners.forEach(tell => tell());
  };
  /** What the server says it looks like now. */
  const take = (next: VendorProfile) => {
    saved = next;
    show({error: '', version: state.version + 1});
  };
  const load = async () => {
    const at = answers;
    try {
      const next = await api.load();
      if (at === answers) take(next);
    } catch (cause) {
      show({error: cause instanceof Error ? cause.message : 'Check your connection.'});
    }
  };

  /** One after the other; when the browser is being closed there is no time to wait. */
  const inTurn = (send: () => Promise<VendorProfile>, {isLeaving = false, onEnd = () => undefined}: {isLeaving?: boolean; onEnd?: () => void} = {}) => {
    const job = (isLeaving ? send() : queue.then(send)).then(
      next => {
        onEnd();
        answers += 1;
        take(next);
        return next;
      },
      cause => {
        onEnd();
        show();
        // Someone else changed it: then this isn't what it looks like any more
        if (cause instanceof Error && cause.name === 'Changed') void load();
        throw cause;
      },
    );
    queue = job.catch(() => undefined);
    return job;
  };
  const patch = (change: Change) => {
    const mine: Waiting = {change};
    waiting = [...waiting, mine];
    show();
    return inTurn(() => mine.along || api.save(bodyOf(change)), {
      onEnd: () => {
        waiting = waiting.filter(each => each !== mine);
      },
    });
  };

  const removals = listCalled<Taken>(`page ${sectionId}`);
  const list: List<Taken> = {
    onBack: back => {
      const keys = back.map(({item}) => keyOf(item));
      taken = taken.filter(({item}) => !keys.includes(keyOf(item)));
      show();
    },
    send: async (keys, isLeaving) => {
      const over = taken.filter(({item}) => keys.includes(keyOf(item)));
      const idsIn = (name: ListName) => over.filter(({item}) => item.list === name).map(({item}) => idOf(item.item));
      const remove = Object.fromEntries(SAVED.map(name => [name, idsIn(name)]).filter(([, ids]) => ids.length));
      try {
        await Promise.all([
          Object.keys(remove).length && patch({remove}),
          ...RECORDS.flatMap(name => idsIn(name).map(id => inTurn(() => api.deleteRecord(name, id, isLeaving), {isLeaving}))),
        ]);
      } finally {
        taken = taken.filter(each => !over.includes(each));
        show();
      }
    },
  };
  removals.join(list);

  /** What the server hasn't answered yet and that isn't on its way for the second time. */
  const left = () => waiting.filter(each => !each.along);
  const keeper: Keeper = {
    isSafeToLeave: () => !left().length || (!isOffline() && isShort(JSON.stringify(bodyOf(together(left().map(w => w.change)))))),
    leave: () => {
      const rest = left();
      if (!rest.length) return;
      const along = api.save(bodyOf(together(rest.map(w => w.change))), true);
      along.catch(() => undefined);
      rest.forEach(each => (each.along = along));
    },
    save: () => undefined,
  };

  return {
    ...keeper,
    /** Adds an entry to a list. Someone who was just taken out of it is simply brought back. */
    add: async <L extends SavedList>(name: L, item: Entry<L>) => {
      if ('contactId' in item) {
        if (removals.undo(keyOf({item, list: name}))) return;
        await patch({add: {[name]: [item]}});
      } else await patch({add: {[name]: [{...item, _id: item._id || newId()}]}});
    },
    change: async <L extends SavedList>(name: L, id: string, fields: Partial<Entry<L>>) => {
      await patch({change: {[name]: [{fields, id}]}});
    },
    get: () => state,
    /** For changes with an address of their own: decisions and attention items */
    inTurn: (send: () => Promise<VendorProfile>) => inTurn(send),
    load,
    patch: (changes: VendorPatch) => patch(changes),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Takes something, or several things, out of a list at once, with "Undo" for a few seconds. */
    takeOut: <L extends ListName>(name: L, items: Entry<L> | Entry<L>[], text: string) => {
      const gone = (Array.isArray(items) ? items : [items]).map((item): Gone<Taken> => ({at: 0, item: {item, list: name}}));
      taken = [...taken, ...gone];
      show();
      removals.remove(
        list,
        gone,
        gone.map(({item}) => keyOf(item)),
        text,
      );
    },
  };
}
type Profile = ReturnType<typeof createProfile>;
/** What the lists of a page need to change what is saved with it. */
export type ProfileStore = Pick<Profile, 'add' | 'change' | 'inTurn' | 'patch' | 'takeOut'>;

// Pages looked at before are there at once the next time, and are asked for again meanwhile
const profiles = new Map<string, Profile>();
export function openProfile(sectionId: string, api?: ProfileApi) {
  const known = profiles.get(sectionId);
  if (known) return known;
  const made = createProfile(
    sectionId,
    api || {
      deleteRecord: (list, id, isLeaving) => deleteRecord(sectionId, list, id, isLeaving),
      load: () => fetchVendor(sectionId),
      save: (body, isLeaving) => saveVendor(sectionId, body, isLeaving),
    },
  );
  profiles.set(sectionId, made);
  lookAfter(profiles, true);
  return made;
}
