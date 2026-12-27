'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {askFirst, notify} from '../shell/feedback';
import {chartApi, type Everything, MOST, words} from './chartApi';
import {nameOf} from './people';
import {isUnder, newId, type OrgChartDoc, type OrgPerson, type StaffOption} from './types';

const LAST_KEY = 'ORG_CHART_LAST';
const STEPS = 50;
interface Board {
  /** The chart that is open, as it was saved last */
  chart: OrgChartDoc;
  charts: OrgChartDoc[];
  /** How it was before each change, the last one last */
  history: OrgPerson[][];
  name: string;
  /** Another number each time a chart is opened */
  opening: number;
  people: OrgPerson[];
}
let openings = 0;
const opened = (charts: OrgChartDoc[], chart: OrgChartDoc): Board => ({chart, charts, history: [], name: chart.name, opening: (openings += 1), people: chart.people});
const firstChart = (): OrgChartDoc => ({name: 'My team', people: []});
const isChanged = ({chart, name, people}: Board) => !chart._id || name !== chart.name || (people !== chart.people && JSON.stringify(people) !== JSON.stringify(chart.people));
const isAtRisk = (board: Board) => isChanged(board) && (!!board.chart._id || board.people.length > 0);
const remember = (id?: string) => {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
  } catch {
    // storage unavailable: next time the first chart opens
  }
};
const last = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};

/** What a person with a page takes care of is kept with them, so it is the same on every chart. */
const follow = (chart: OrgChartDoc, from: Map<string, OrgPerson>): OrgChartDoc =>
  chart.people.some(p => p.staffId && from.has(p.staffId))
    ? {
        ...chart,
        people: chart.people.map(p => {
          const same = p.staffId && from.get(p.staffId);
          if (!same) return p;
          const {bundles, comments, engagement, lobs, name, role, workload} = same;
          return {...p, bundles, comments, engagement, lobs, name, role, workload};
        }),
      }
    : chart;

export interface Added {
  /** Someone with a page in a People notebook */
  from?: StaffOption;
  isPlaceholder?: boolean;
  name?: string;
}

/** The charts, the one that is open, and everything that can be done with it. */
export function useChart(start: Everything) {
  const [board, setBoard] = useState(() => {
    const charts = start.charts.length ? start.charts : [firstChart()];
    return opened(charts, charts.find(c => c._id && c._id === last()) || charts[0]);
  });
  const [staff, setStaff] = useState(start.staff);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** People whose page is being made, or couldn't be */
  const [pages, setPages] = useState<Record<string, {error?: string}>>({});
  // What is there right now, also for what comes back from the server later
  const now = useRef(board);
  const set = useCallback((with_: Partial<Board>) => {
    now.current = {...now.current, ...with_};
    setBoard(now.current);
  }, []);
  const show = useCallback(
    (charts: OrgChartDoc[], chart: OrgChartDoc) => {
      remember(chart._id);
      setError(null);
      set(opened(charts, chart));
    },
    [set],
  );

  // ─── Changes: each can be undone, and typing in one field counts as one ────
  const lastEdit = useRef<{at: number; key: string} | null>(null);
  const commit = useCallback(
    (change: (people: OrgPerson[]) => OrgPerson[], key?: string) => {
      const {history, people} = now.current;
      const next = change(people);
      if (next === people) return;
      const at = Date.now();
      const isSameField = !!key && lastEdit.current?.key === key && at - lastEdit.current.at < 1500;
      lastEdit.current = key ? {at, key} : null;
      set({history: isSameField ? history : [...history.slice(1 - STEPS), people], people: next});
    },
    [set],
  );
  const undo = useCallback(() => {
    const {history} = now.current;
    if (!history.length) return;
    lastEdit.current = null;
    set({history: history.slice(0, -1), people: history[history.length - 1]});
  }, [set]);
  const update = useCallback((id: string, with_: Partial<OrgPerson>, field?: string) => commit(people => people.map(p => (p.id === id ? {...p, ...with_} : p)), field && `${id}:${field}`), [commit]);
  /** Nobody can report to someone in their own team. */
  const move = useCallback(
    (id: string, managerId: string | null) =>
      commit(people => {
        const isFine = people.some(p => p.id === id && p.managerId !== managerId) && !(managerId && isUnder(people, managerId, id));
        return isFine ? people.map(p => (p.id === id ? {...p, managerId} : p)) : people;
      }),
    [commit],
  );
  const add = useCallback(
    (managerId: string | null, {from, isPlaceholder = false, name}: Added) => {
      if (now.current.people.length >= MOST.people) {
        notify(`A chart holds up to ${MOST.people} people.`, {tone: 'error'});
        return null;
      }
      const person: OrgPerson = {
        id: newId(),
        placeholder: isPlaceholder,
        engagement: '',
        name: from?.name || name?.slice(0, MOST.name) || (isPlaceholder ? 'Open role' : 'New person'),
        role: from?.role || '',
        managerId,
        bundles: [],
        lobs: [],
        comments: '',
        workload: [],
        staffId: from?._id || null,
        sectionId: from?.sectionId || null,
        categoryId: from?.categoryId || null,
      };
      commit(people => [...people, person]);
      return person;
    },
    [commit],
  );
  /** Takes someone off the chart; their reports move up, and their page stays. */
  const remove = useCallback(
    (id: string) => {
      const {opening, people} = now.current;
      const at = people.findIndex(p => p.id === id);
      const gone = people[at];
      if (!gone) return;
      const reports = new Set(people.filter(p => p.managerId === id).map(p => p.id));
      commit(all => all.filter(p => p.id !== id).map(p => (reports.has(p.id) ? {...p, managerId: gone.managerId} : p)));
      const putBack = () => {
        if (now.current.opening !== opening || now.current.people.some(p => p.id === id)) return;
        commit(all => {
          const back = all.map(p => (reports.has(p.id) && p.managerId === gone.managerId ? {...p, managerId: id} : p));
          return [...back.slice(0, at), gone, ...back.slice(at)];
        });
      };
      notify(`Took ${nameOf(gone)} off the chart`, {action: {label: 'Undo', run: putBack}});
    },
    [commit],
  );

  // ─── Pages in the People notebooks ─────────────────────────────────────────
  /** Also how a placeholder is filled: its role and assignments stay. */
  const linkTo = (id: string, s: StaffOption) => (people: OrgPerson[]) =>
    people.map(p => (p.id === id ? {...p, placeholder: false, staffId: s._id, sectionId: s.sectionId, categoryId: s.categoryId, name: s.name, role: p.role || s.role || ''} : p));
  const link = useCallback((id: string, s: StaffOption) => commit(linkTo(id, s)), [commit]);
  const makePage = useCallback(
    async (id: string, {isNew = false} = {}) => {
      const person = now.current.people.find(p => p.id === id);
      if (!person) return;
      setPages(all => ({...all, [id]: {}}));
      try {
        const made = await chartApi.makePage({name: person.name, role: person.role});
        setStaff(all => [...all, made]);
        // For someone who was added a moment ago, one Undo takes back both
        if (isNew) set({people: linkTo(id, made)(now.current.people)});
        else link(id, made);
        setPages(({[id]: _done, ...rest}) => rest);
      } catch (cause) {
        setPages(all => ({...all, [id]: {error: words(cause)}}));
      }
    },
    [link, set],
  );

  // ─── Saving, and the other charts ──────────────────────────────────────────
  const saving = useRef<Promise<void> | null>(null);
  const save = useCallback(() => {
    if (saving.current) return saving.current;
    const sent = now.current;
    const work = async () => {
      setIsSaving(true);
      setError(null);
      try {
        const saved = await chartApi.save({...sent.chart, name: sent.name, people: sent.people});
        const fromServer = new Map(saved.people.map(p => [p.id, p]));
        const before = new Map(sent.people.map(p => [p.id, p]));
        // The server knows who is linked to which page; everything else is as it was typed, also what was done meanwhile
        const known = (p: OrgPerson) => {
          const {categoryId, name, placeholder, sectionId, staffId} = fromServer.get(p.id) || p;
          return {...p, categoryId, name: staffId ? name : p.name, placeholder, sectionId, staffId};
        };
        const isLinkedSince = (p: OrgPerson) => before.get(p.id)?.staffId !== p.staffId || before.get(p.id)?.placeholder !== p.placeholder;
        const {chart, charts, people} = now.current;
        const doc = {...saved, people: sent.people.map(known)};
        const withPage = new Map(doc.people.flatMap(p => (p.staffId ? [[p.staffId, p] as const] : [])));
        remember(doc._id);
        set({
          charts: charts.map(c => (c === sent.chart ? doc : follow(c, withPage))),
          ...(chart === sent.chart && {chart: doc, people: people.map(p => (isLinkedSince(p) ? p : known(p)))}),
        });
      } catch (cause) {
        setError(`Not saved. ${words(cause)}`);
      }
      saving.current = null;
      setIsSaving(false);
    };
    saving.current = work();
    return saving.current;
  }, [set]);

  /** Whether this chart can be left: asks first when something would be lost. */
  const leave = useCallback(async () => {
    await saving.current;
    const isNew = !now.current.chart._id;
    return (
      !isAtRisk(now.current) ||
      askFirst({
        body: isNew ? 'It isn’t saved yet.' : 'What you changed on this chart isn’t saved.',
        confirmLabel: isNew ? 'Discard it' : 'Discard the changes',
        danger: true,
        title: isNew ? `Leave the new chart “${now.current.name}”?` : 'Leave without saving?',
      })
    );
  }, []);
  /** The charts without one that was started here and never saved */
  const others = () => now.current.charts.filter(c => c._id || c !== now.current.chart);
  const open = useCallback((chart: OrgChartDoc) => show(others(), chart), [show]);
  const create = useCallback(
    (name: string) => {
      const chart = {name: name.slice(0, MOST.name), people: []};
      show([...others(), chart], chart);
    },
    [show],
  );
  const rename = useCallback((name: string) => set({name: name.slice(0, MOST.name)}), [set]);
  const removeChart = useCallback(async () => {
    const {chart, name} = now.current;
    const isSure = await askFirst({body: 'The pages of the people on it stay, with their details.', confirmLabel: 'Delete the chart', danger: true, title: `Delete the chart “${name}”?`});
    if (!isSure) return;
    await saving.current;
    const {_id} = now.current.chart;
    try {
      if (_id) await chartApi.remove(_id);
      const rest = now.current.charts.filter(c => c !== chart && (!_id || c._id !== _id));
      const next = rest.length ? rest : [firstChart()];
      show(next, next[0]);
    } catch (cause) {
      setError(`Not deleted. ${words(cause)}`);
    }
  }, [show]);

  const wouldLose = useMemo(() => isAtRisk(board), [board]);
  useEffect(() => {
    if (!wouldLose) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [wouldLose]);

  const clearError = useCallback(() => setError(null), []);
  return {...board, add, clearError, commit, create, error, isAtRisk: wouldLose, isChanged: useMemo(() => isChanged(board), [board]), isSaving, leave, link, makePage, move, now, open, pages, remove, removeChart, rename, save, staff, undo, update};
}
export type Chart = ReturnType<typeof useChart>;
