'use client';
import {useCallback, useMemo, useRef, useState} from 'react';

import {addDays, bodyOf, type CalendarEvent, dayOf, type Draft, weeksOf} from './days';

export const weeksIn = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return weeksOf(year, number - 1);
};
async function answer(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Google asks you to sign in again.');
  if (!res.ok) throw new Error(data.error || 'Google Calendar didn’t answer.');
  return data.data;
}
const words = (cause: unknown) => (cause instanceof Error && cause.message ? cause.message : 'Try again.');

/** The events by month. A month that was seen before is there at once, and brought up to date behind it. */
export function useCalendar() {
  const [months, setMonths] = useState<Record<string, CalendarEvent[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string[]>([]);
  const turns = useRef<Record<string, number>>({});

  const load = useCallback(async (month: string) => {
    const turn = (turns.current[month] || 0) + 1;
    turns.current[month] = turn;
    const days = weeksIn(month).flat();
    const range = {maxResults: '250', timeMax: dayOf(addDays(days[days.length - 1], 1)).toISOString(), timeMin: dayOf(days[0]).toISOString()};
    setBusy(all => [...all, month]);
    try {
      const events: CalendarEvent[] = await answer(await fetch(`/api/calendar?${new URLSearchParams(range)}`));
      if (turn !== turns.current[month]) return;
      setMonths(all => ({...all, [month]: events}));
      setErrors(all => ({...all, [month]: ''}));
    } catch (cause) {
      if (turn === turns.current[month]) setErrors(all => ({...all, [month]: words(cause)}));
    } finally {
      setBusy(all => all.filter((_, i) => i !== all.indexOf(month)));
    }
  }, []);

  /** Throws with what went wrong. */
  const add = useCallback(async (draft: Draft) => {
    const body = bodyOf(draft);
    const made = await answer(await fetch('/api/calendar', {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, method: 'POST'}));
    // There at once; the other months it is in are asked for again when they are opened
    setMonths(all => Object.fromEntries(Object.entries(all).map(([month, events]) => [month, [...events, {...body, ...made}]])));
  }, []);

  return useMemo(() => ({add, busy, errors, load, months}), [add, busy, errors, load, months]);
}
export type Calendar = ReturnType<typeof useCalendar>;
