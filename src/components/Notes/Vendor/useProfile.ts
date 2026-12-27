'use client';
import {useCallback, useEffect, useRef, useState} from 'react';

import {type Gone, putBack, useRemoval} from '../shell/useRemoval';
import {deleteRecord, fetchVendor, NOBODY, saveVendor, VendorKeyContact, VendorPatch, VendorProfile} from './vendorApi';

/** The lists something can be taken out of. */
type ListName = 'attention' | 'decisions' | 'documents' | 'internalContacts' | 'keyContacts' | 'links' | 'talkingPoints';
type Entry<L extends ListName> = NonNullable<VendorProfile[L]>[number];
type AnyEntry = Entry<ListName>;
interface Taken {
  item: AnyEntry;
  list: ListName;
}

const LISTS: ListName[] = ['attention', 'decisions', 'documents', 'internalContacts', 'keyContacts', 'links', 'talkingPoints'];
/** These two are deleted one by one; the other lists are saved as a whole. */
const isRecord = (list: ListName): list is 'attention' | 'decisions' => list === 'attention' || list === 'decisions';
const idOf = (item: AnyEntry) => String('contactId' in item ? item.contactId._id : item._id);
const keyOf = ({item, list}: Taken) => `${list} ${idOf(item)}`;
/** As it is sent: people by their id. */
const sent = (item: AnyEntry) => ('contactId' in item ? {contactId: item.contactId._id, note: item.note, role: item.role} : item);

// Pages looked at before are there at once the next time, and are asked for again meanwhile
const seen = new Map<string, VendorProfile>();

/** People already on the page keep what is known about them; a new one appears once the server has answered. */
const peopleAfter = (now: VendorKeyContact[], next: NonNullable<VendorPatch['keyContacts']>) =>
  next.flatMap(({contactId, note, role}) => {
    const known = now.find(k => k.contactId._id === contactId);
    return known ? [{...known, note, role}] : [];
  });

/** The page as it will be once `patch` is saved. */
export function withPatch(profile: VendorProfile, patch: VendorPatch): VendorProfile {
  const {brief, internalContacts, keyContacts, orgChart, person, ...plain} = patch;
  return {
    ...profile,
    ...plain,
    ...(brief && {brief: {source: 'manual' as const, ...profile.brief, text: brief.text}}),
    ...(internalContacts && {internalContacts: peopleAfter(profile.internalContacts || [], internalContacts)}),
    ...(keyContacts && {keyContacts: peopleAfter(profile.keyContacts, keyContacts)}),
    ...(orgChart && {orgChart: {...profile.orgChart, ...orgChart}}),
    ...(person && {person: {...NOBODY, ...profile.person, ...person}}),
  };
}

/** The page without what was just taken out of it. */
function without(profile: VendorProfile, taken: Gone<Taken>[]): VendorProfile {
  if (!taken.length) return profile;
  const keys = new Set(taken.map(t => keyOf(t.item)));
  const left = LISTS.map(list => [list, ((profile[list] || []) as AnyEntry[]).filter(item => !keys.has(keyOf({item, list})))]);
  return {...profile, ...Object.fromEntries(left)};
}

/** A list saved as a whole still has what can be brought back in it. */
function withTaken(patch: VendorPatch, taken: Gone<Taken>[]): VendorPatch {
  const whole: Record<string, unknown> = {...patch};
  for (const list of LISTS) {
    const back = taken.filter(t => t.item.list === list).map(t => ({at: t.at, item: sent(t.item.item)}));
    if (whole[list] && back.length) whole[list] = putBack(whole[list] as unknown[], back);
  }
  return whole as VendorPatch;
}

/**
 * Everything saved with a vendor, project or person. Changes show at once and are sent one after
 * the other, so none can undo another; one that can't be saved is taken back and `patch` rejects.
 * What is taken out of a list can be brought back for a few seconds.
 */
export function useProfile(sectionId: string) {
  const [profile, setProfile] = useState<VendorProfile | null>(() => seen.get(sectionId) || null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const saved = useRef<VendorProfile | null>(profile);
  const waiting = useRef<VendorPatch[]>([]);
  const taken = useRef<Gone<Taken>[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const show = useCallback(() => setProfile(saved.current && without(waiting.current.reduce(withPatch, saved.current), taken.current)), []);
  /** What the server says it looks like now. */
  const take = useCallback(
    (next: VendorProfile) => {
      saved.current = next;
      seen.set(sectionId, next);
      show();
      setVersion(v => v + 1);
    },
    [sectionId, show],
  );
  const load = useCallback(() => {
    setError('');
    queue.current = fetchVendor(sectionId).then(take, cause => setError(cause instanceof Error ? cause.message : 'Check your connection.'));
  }, [sectionId, take]);
  useEffect(load, [load]);

  /** One after the other; when the page is being left there is no time to wait. */
  const inTurn = useCallback(
    (send: () => Promise<VendorProfile>, isLeaving = false) => {
      const job = (isLeaving ? send() : queue.current.then(send)).then(take);
      queue.current = job.catch(() => undefined);
      return job;
    },
    [take],
  );
  const patch = useCallback(
    (changes: VendorPatch, isLeaving = false) => {
      waiting.current = [...waiting.current, changes];
      show();
      const done = () => {
        waiting.current = waiting.current.filter(c => c !== changes);
      };
      return inTurn(
        () =>
          saveVendor(sectionId, withTaken(changes, taken.current), isLeaving).then(
            next => {
              done();
              return next;
            },
            cause => {
              done();
              show();
              throw cause;
            },
          ),
        isLeaving,
      );
    },
    [inTurn, sectionId, show],
  );

  const {remove} = useRemoval<Taken>({
    onBack: back => {
      taken.current = taken.current.filter(t => !back.some(b => keyOf(b.item) === keyOf(t.item)));
      show();
    },
    send: async (keys, isLeaving) => {
      const over = taken.current.filter(t => keys.includes(keyOf(t.item)));
      try {
        for (const list of LISTS) {
          const ids = over.filter(t => t.item.list === list).map(t => idOf(t.item.item));
          if (isRecord(list)) for (const id of ids) await inTurn(() => deleteRecord(sectionId, list, id, isLeaving), isLeaving);
          else if (ids.length) {
            // Asked for when its turn comes: what was sent before it is in the list by then
            const left = () => {
              const now = isLeaving && saved.current ? waiting.current.reduce(withPatch, saved.current) : saved.current;
              return ((now?.[list] || []) as AnyEntry[]).filter(i => !ids.includes(idOf(i))).map(sent);
            };
            await inTurn(() => saveVendor(sectionId, {[list]: left()}, isLeaving), isLeaving);
          }
        }
      } finally {
        taken.current = taken.current.filter(t => !over.includes(t));
      }
    },
  });
  /** Takes something, or several things, out of a list at once, with "Undo" for a few seconds. */
  const takeOut = useCallback(
    <L extends ListName>(list: L, items: Entry<L> | Entry<L>[], text: string) => {
      const all = (saved.current?.[list] || []) as AnyEntry[];
      const entries = (Array.isArray(items) ? items : [items]).map((item): Gone<Taken> => ({at: all.findIndex(i => idOf(i) === idOf(item)), item: {item, list}}));
      taken.current = [...taken.current, ...entries];
      show();
      remove(
        entries,
        entries.map(e => keyOf(e.item)),
        text,
      );
    },
    [remove, show],
  );

  return {error, inTurn, load, patch, profile, takeOut, version};
}
/** What the lists of a page need to change what is saved with it. */
export type ProfileStore = Pick<ReturnType<typeof useProfile>, 'inTurn' | 'patch' | 'takeOut'>;
