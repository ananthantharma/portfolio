/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {CalendarHeart, Home, Pencil, Plus, Trash2, Undo2, X} from 'lucide-react';
import Link from 'next/link';
import {type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {contactKey, displayName, dueOn, getsHoliday, type GreetingsState, type Holiday, nextBirthday, nextHoliday, type Person} from '@/lib/greetings';

type Tab = 'people' | 'holidays' | 'sent';
type Change = Record<string, unknown> & {action: string};
type Save = (change: Change, done?: string) => Promise<string>;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STATUS = {sent: 'Sent', sending: 'Not confirmed', failed: 'Not sent', already_wished: 'Already wished'};
const field = 'w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';
const primary = 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50';
const ghost = 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const card = 'rounded-2xl border border-slate-200 bg-white';

const say = (date: string, withYear = false) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-CA', {timeZone: 'UTC', month: 'short', day: 'numeric', ...(withYear ? {year: 'numeric'} : {weekday: 'short'})});
const daysTo = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
const inDays = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);

function Sheet({title, onClose, children}: {title: string; onClose: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto max-h-[92vh] w-[min(520px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/40">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
const Label = ({text, children}: {text: string; children: ReactNode}) => (
  <label className="block text-sm font-medium text-slate-700">
    <span className="mb-1 block">{text}</span>
    {children}
  </label>
);
const Check = ({checked, onChange, children}: {checked: boolean; onChange: (on: boolean) => void; children: ReactNode}) => (
  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] text-slate-800">
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
    <span>{children}</span>
  </label>
);

function PersonForm({person, state, save, onClose}: {person: Person | null; state: GreetingsState; save: Save; onClose: () => void}) {
  const [p, setP] = useState(person || {name: '', nickname: '', contact: '', month: 0, day: 0, isChild: false, note: '', holidays: [] as string[]});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (v: Partial<typeof p>) => setP(x => ({...x, ...v}));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const {name, nickname, contact, month, day, isChild, note, holidays} = p;
    const problem = await save({action: 'savePerson', id: person?._id, name, nickname, contact, month, day, isChild, note, holidays}, `Saved ${nickname || name}.`);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };
  const unknown = p.contact && state.contacts.length > 0 && !state.contacts.some(c => contactKey(c) === contactKey(p.contact));
  return (
    <Sheet title={person ? `Edit ${displayName(person)}` : 'Add a person'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Label text="Name">
          <input className={field} value={p.name} maxLength={80} required onChange={e => set({name: e.target.value})} />
        </Label>
        <Label text="What I call them">
          <input className={field} value={p.nickname} maxLength={80} onChange={e => set({nickname: e.target.value})} />
        </Label>
        <div>
          <Label text="Phone contact">
            <input className={field} list="greeting-contacts" value={p.contact} maxLength={120} placeholder="Type to search" onChange={e => set({contact: e.target.value})} />
          </Label>
          <datalist id="greeting-contacts">
            {state.contacts.map(c => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {unknown && <p className="mt-1 text-sm text-amber-700">This isn’t in your saved phone list. It must match the name in WhatsApp exactly.</p>}
        </div>
        <div className="grid grid-cols-[2fr_1fr] gap-3">
          <Label text="Birthday month">
            <select className={field} value={p.month} onChange={e => set({month: Number(e.target.value)})}>
              <option value={0}>Not set</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Day">
            <input className={field} type="number" inputMode="numeric" min={1} max={31} value={p.day || ''} onChange={e => set({day: Number(e.target.value)})} />
          </Label>
        </div>
        <Check checked={p.isChild} onChange={isChild => set({isChild})}>
          This is a child, and the contact is the parent or guardian
        </Check>
        {!p.isChild && state.holidays.length > 0 && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Holidays that apply</legend>
            {state.holidays.map(h => (
              <Check key={h._id} checked={p.holidays.includes(h._id)} onChange={on => set({holidays: on ? [...p.holidays, h._id] : p.holidays.filter(x => x !== h._id)})}>
                {h.name}
              </Check>
            ))}
          </fieldset>
        )}
        <Label text="Note">
          <textarea className={field} rows={2} maxLength={1000} value={p.note} onChange={e => set({note: e.target.value})} />
        </Label>
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
        <button className={`${primary} w-full`} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>
    </Sheet>
  );
}

function HolidayForm({holiday, save, onClose}: {holiday: Holiday | null; save: Save; onClose: () => void}) {
  const [h, setH] = useState(holiday || {name: '', date: '', repeats: false, sample: ''});
  const [everyone, setEveryone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (v: Partial<typeof h>) => setH(x => ({...x, ...v}));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const problem = await save({action: 'saveHoliday', id: holiday?._id, name: h.name, date: h.date, repeats: h.repeats, sample: h.sample, everyone}, `Saved ${h.name}.`);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };
  return (
    <Sheet title={holiday ? `Edit ${holiday.name}` : 'Add a holiday'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Label text="Holiday">
          <input className={field} value={h.name} maxLength={80} required placeholder="Diwali" onChange={e => set({name: e.target.value})} />
        </Label>
        <Label text="Date">
          <input className={field} type="date" value={h.date} required onChange={e => set({date: e.target.value})} />
        </Label>
        <Check checked={h.repeats} onChange={repeats => set({repeats})}>
          Same date every year
        </Check>
        {!h.repeats && <p className="-mt-3 text-sm text-slate-500">For holidays that move, such as Eid or Diwali, set the new date each year.</p>}
        <Label text="Sample message">
          <textarea className={field} rows={3} maxLength={500} value={h.sample} placeholder="Happy Diwali! Hope you and the family have a great one" onChange={e => set({sample: e.target.value})} />
        </Label>
        <p className="-mt-2 text-sm text-slate-500">Sets the tone. Each person gets their own wording.</p>
        {!holiday && (
          <Check checked={everyone} onChange={setEveryone}>
            Tick this for everyone now (not children)
          </Check>
        )}
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
        <button className={`${primary} w-full`} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>
    </Sheet>
  );
}

function ImportCard({save}: {save: Save}) {
  const [error, setError] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    try {
      setError(await save({action: 'import', data: JSON.parse(await file.text())}, 'Imported your list.'));
    } catch {
      setError('That file could not be read.');
    }
  };
  return (
    <div className={`${card} p-5`}>
      <h2 className="font-bold">Bring in your birthday list</h2>
      <p className="mt-1 text-[15px] text-slate-600">Choose the greetings import file, or add people one at a time.</p>
      <input aria-label="Import file" type="file" accept="application/json,.json" className="mt-3 block w-full text-sm" onChange={e => pick(e.target.files?.[0])} />
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

export default function GreetingsApp() {
  const [state, setState] = useState<GreetingsState | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState<Tab>('people');
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<'all' | 'removed'>('all');
  const [editing, setEditing] = useState<{person?: Person | null; holiday?: Holiday | null} | null>(null);
  const [deleting, setDeleting] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await fetch('/api/greetings', {cache: 'no-store'});
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setState(d);
    } catch (e) {
      setError((e as Error).message || 'Your list could not be loaded.');
    }
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /** Saves one change; returns what went wrong, or ''. */
  const save: Save = useCallback(async (change, done) => {
    try {
      const r = await fetch('/api/greetings', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(change)});
      const d = await r.json();
      if (!r.ok) return d.error || 'That did not save. Please try again.';
      setState(d);
      if (done) setToast(done);
      return '';
    } catch {
      return 'That did not save. Check your connection and try again.';
    }
  }, []);
  const quick = async (change: Change, done?: string) => {
    const problem = await save(change, done);
    if (problem) setToast(problem);
  };

  const upcoming = useMemo(() => {
    if (!state) return [];
    const dates = new Set<string>();
    for (const p of state.people) if (!p.removed && p.month) dates.add(nextBirthday(p, state.today));
    for (const h of state.holidays) if (nextHoliday(h, state.today)) dates.add(nextHoliday(h, state.today));
    return [...dates]
      .sort()
      .map(date => ({date, ...dueOn(date, state.people, state.holidays)}))
      .filter(d => d.messages.length)
      .slice(0, 3)
      .map(d => {
        const names = [...new Set(d.messages.flatMap(m => m.occasions.flatMap(o => (o.type === 'holiday' ? [o.name] : o.about.map(a => a.name)))))];
        return {date: d.date, title: names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : ''), count: d.messages.length};
      });
  }, [state]);

  if (!state)
    return (
      <main className="grid min-h-screen place-items-center bg-[#f3f5f8] p-6 text-slate-700">
        {error ? (
          <div className="text-center">
            <p role="alert" className="mb-3">{error}</p>
            <button className={primary} onClick={load}>Try again</button>
          </div>
        ) : (
          <p>Loading…</p>
        )}
      </main>
    );

  const removed = state.people.filter(p => p.removed);
  const q = query.trim().toLowerCase();
  const people = (show === 'removed' ? removed : state.people.filter(p => !p.removed))
    .filter(p => !q || [p.name, p.nickname, p.contact].some(x => x.toLowerCase().includes(q)))
    .sort((a, b) => (nextBirthday(a, state.today) || '9').localeCompare(nextBirthday(b, state.today) || '9'));
  const adults = state.people.filter(p => !p.removed && !p.isChild);

  return (
    <main className="min-h-screen bg-[#f3f5f8] pb-20 text-slate-900">
      <div className="mx-auto max-w-5xl px-4 pt-4">
        <header className="flex items-center gap-2">
          <Link href="/" aria-label="Home" className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-white">
            <Home className="h-5 w-5" />
          </Link>
          <h1 className="flex-1 text-2xl font-bold">Greetings</h1>
          <button
            role="switch"
            aria-checked={!state.paused}
            onClick={() => quick({action: 'setPaused', on: !state.paused}, state.paused ? 'Messages will go out.' : 'Messages are paused.')}
            className={`min-h-[44px] rounded-xl px-3 text-sm font-semibold ${state.paused ? 'bg-amber-100 text-amber-900' : 'bg-white text-emerald-800'}`}>
            {state.paused ? 'Paused' : 'Sending is on'}
          </button>
        </header>

        {upcoming.length > 0 && (
          <section aria-label="Coming up" className="mt-4 grid gap-3 rounded-2xl bg-indigo-700 p-4 text-white sm:grid-cols-3">
            {upcoming.map(u => (
              <div key={u.date} className="flex items-start gap-3">
                <CalendarHeart className="mt-1 h-5 w-5 shrink-0 text-indigo-200" />
                <div className="min-w-0">
                  <p className="break-words text-lg font-bold leading-tight">{u.title}</p>
                  <p className="text-sm text-indigo-100">
                    {inDays(daysTo(u.date, state.today))}, {say(u.date)}. {u.count === 1 ? '1 message' : `${u.count} messages`}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}

        <div role="tablist" className="mt-4 flex gap-1 rounded-xl bg-slate-200/70 p-1">
          {(['people', 'holidays', 'sent'] as Tab[]).map(t => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-[40px] flex-1 rounded-lg text-sm font-semibold capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
              {t}
            </button>
          ))}
        </div>

        {tab === 'people' && (
          <section className="mt-4 space-y-3">
            {!state.people.length && <ImportCard save={save} />}
            <div className="flex flex-wrap gap-2">
              <input type="search" aria-label="Search people" placeholder="Search people" value={query} onChange={e => setQuery(e.target.value)} className={`${field} flex-1 basis-48`} />
              <button className={ghost} aria-pressed={show === 'removed'} onClick={() => setShow(show === 'removed' ? 'all' : 'removed')}>
                {show === 'removed' ? 'Back to list' : `Removed ${removed.length}`}
              </button>
              <button className={primary} onClick={() => setEditing({person: null})}>
                <Plus className="h-4 w-4" /> Add person
              </button>
            </div>
            <ul className={`${card} divide-y divide-slate-100`}>
              {people.map(p => {
                const b = nextBirthday(p, state.today);
                return (
                  <li key={p._id} className="flex gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold">
                        {displayName(p)}
                        {p.nickname && p.nickname !== p.name && <span className="font-normal text-slate-500"> ({p.name})</span>}
                      </p>
                      <p className="break-words text-sm text-slate-600">
                        {b ? `${MONTHS[p.month - 1].slice(0, 3)} ${p.day}` : 'No birthday set'}
                        {'. '}
                        {p.contact ? `${p.isChild ? 'Parent' : 'Contact'}: ${p.contact}` : <span className="font-medium text-amber-700">No contact, so no messages</span>}
                      </p>
                      {p.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-500">{p.note}</p>}
                      {!p.removed && !p.isChild && state.holidays.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-x-5">
                          {state.holidays.map(h => (
                            <Check key={h._id} checked={p.holidays.includes(h._id)} onChange={on => quick({action: 'tick', id: p._id, holidayId: h._id, on})}>
                              {h.name}
                            </Check>
                          ))}
                        </div>
                      )}
                    </div>
                    {p.removed ? (
                      <button className={ghost} onClick={() => quick({action: 'setRemoved', id: p._id, on: false}, `${displayName(p)} is back on the list.`)}>
                        <Undo2 className="h-4 w-4" /> Add back
                      </button>
                    ) : (
                      <div className="flex shrink-0 gap-1">
                        <button aria-label={`Edit ${displayName(p)}`} className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" onClick={() => setEditing({person: p})}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button aria-label={`Remove ${displayName(p)}`} className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" onClick={() => quick({action: 'setRemoved', id: p._id, on: true}, `Removed ${displayName(p)}. Find them under Removed.`)}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
              {!people.length && <li className="p-6 text-center text-slate-500">{q ? 'Nobody matches that.' : show === 'removed' ? 'Nobody removed.' : 'No people yet.'}</li>}
            </ul>
          </section>
        )}

        {tab === 'holidays' && (
          <section className="mt-4 space-y-3">
            <button className={primary} onClick={() => setEditing({holiday: null})}>
              <Plus className="h-4 w-4" /> Add holiday
            </button>
            {!state.holidays.length && <p className={`${card} p-6 text-center text-slate-500`}>No holidays yet. Add one, then tick who it applies to.</p>}
            {state.holidays.map(h => {
              const next = nextHoliday(h, state.today);
              const count = adults.filter(p => getsHoliday(p, h)).length;
              return (
                <article key={h._id} className={`${card} p-4`}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words text-lg font-bold">{h.name}</h2>
                      <p className="text-sm text-slate-600">
                        {next ? `${say(next, true)}${h.repeats ? ', every year' : ''}` : <span className="font-medium text-amber-700">{say(h.date, true)} has passed. Set the next date.</span>}
                      </p>
                    </div>
                    <button aria-label={`Edit ${h.name}`} className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" onClick={() => setEditing({holiday: h})}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      aria-label={`Delete ${h.name}`}
                      className={deleting === h._id ? 'min-h-[44px] rounded-xl bg-red-700 px-3 text-sm font-semibold text-white' : 'grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100'}
                      onBlur={() => setDeleting('')}
                      onClick={() => (deleting === h._id ? quick({action: 'deleteHoliday', id: h._id}, `Deleted ${h.name}.`) : setDeleting(h._id))}>
                      {deleting === h._id ? 'Delete?' : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                  {h.sample && <p className="mt-3 break-words rounded-xl bg-emerald-50 px-3 py-2 text-[15px] text-emerald-950">{h.sample}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <p className="flex-1 basis-40 text-sm text-slate-600">
                      Ticked for {count} of {adults.length}
                    </p>
                    <button className={ghost} onClick={() => quick({action: 'tickAll', holidayId: h._id, on: true}, `Ticked ${h.name} for everyone.`)}>
                      Tick everyone
                    </button>
                    <button className={ghost} onClick={() => quick({action: 'tickAll', holidayId: h._id, on: false}, `Cleared ${h.name}.`)}>
                      Clear all
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {tab === 'sent' && (
          <section className="mt-4">
            <ul className={`${card} divide-y divide-slate-100`}>
              {state.sent.map(s => (
                <li key={s._id} className="p-4">
                  <p className="font-semibold">
                    {s.contact} <span className="font-normal text-slate-500">{s.occasion}, {say(s.date, true)}</span>
                  </p>
                  <p className="break-words text-[15px]">{s.text}</p>
                  <p className={`text-sm ${s.status === 'sent' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {STATUS[s.status]}
                    {s.detail && `: ${s.detail}`}
                  </p>
                </li>
              ))}
              {!state.sent.length && <li className="p-6 text-center text-slate-500">Messages will be listed here once they’re sent.</li>}
            </ul>
          </section>
        )}
      </div>

      {editing && editing.person !== undefined && <PersonForm person={editing.person} state={state} save={save} onClose={() => setEditing(null)} />}
      {editing && editing.holiday !== undefined && <HolidayForm holiday={editing.holiday} save={save} onClose={() => setEditing(null)} />}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
        {toast && <p className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">{toast}</p>}
      </div>
    </main>
  );
}
