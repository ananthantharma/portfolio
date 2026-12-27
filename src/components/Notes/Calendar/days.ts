/** Days are written 'YYYY-MM-DD' and always mean the day where you are. */

interface Moment {
  date?: string;
  dateTime?: string;
}
/** An event as Google gives it. */
export interface CalendarEvent {
  description?: string;
  end?: Moment;
  hangoutLink?: string;
  htmlLink?: string;
  id: string;
  location?: string;
  start?: Moment;
  summary?: string;
}
/** An event, and the days it is on (the last one included). */
export interface Placed {
  end: Date;
  event: CalendarEvent;
  first: string;
  isAllDay: boolean;
  last: string;
  start: Date;
}
export interface Draft {
  day: string;
  endDay: string;
  from: string;
  isAllDay: boolean;
  notes: string;
  place: string;
  title: string;
  to: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Midnight of that day, here. (`new Date('2026-12-27')` is midnight in London: the evening before in America.) */
export function dayOf(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}
export function addDays(key: string, days: number) {
  const date = dayOf(key);
  date.setDate(date.getDate() + days);
  return keyOf(date);
}
export const nameOfMonth = (month: string) => dayOf(`${month}-01`).toLocaleDateString('en-US', {month: 'long', year: 'numeric'});

export function placeEvent(event: CalendarEvent): Placed | null {
  const {end, start} = event;
  if (!start?.dateTime && !start?.date) return null;
  const from = start.dateTime ? new Date(start.dateTime) : dayOf(start.date || '');
  const to = end?.dateTime ? new Date(end.dateTime) : end?.date ? dayOf(end.date) : from;
  // Google names the day (or the minute) after the last one
  return {end: to, event, first: keyOf(from), isAllDay: !start.dateTime, last: keyOf(to > from ? new Date(to.getTime() - 1) : from), start: from};
}
export const isOn = (day: string, placed: Placed) => day >= placed.first && day <= placed.last;
const isLong = (placed: Placed) => placed.isAllDay || placed.first !== placed.last;
/** Whole days first, then by the hour. */
export const inOrder = (a: Placed, b: Placed) => Number(isLong(b)) - Number(isLong(a)) || a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime();

/** The weeks a month is drawn in, Sunday to Saturday, with the days around it. (January is 0.) */
export function weeksOf(year: number, month: number): string[][] {
  const before = new Date(year, month, 1).getDay();
  const count = Math.ceil((before + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({length: count}, (_, week) => Array.from({length: 7}, (_, day) => keyOf(new Date(year, month, 1 - before + week * 7 + day))));
}

/** The lines of each day of a week. An event of several days is on the same line in each; `null` is a gap. */
export function rowsOf(days: string[], all: Placed[]): (Placed | null)[][] {
  const rows: (Placed | null)[][] = days.map(() => []);
  [...all].sort(inOrder).forEach(placed => {
    const on = rows.filter((_, i) => isOn(days[i], placed));
    let line = 0;
    while (on.some(row => row[line])) line++;
    on.forEach(row => {
      while (row.length < line) row.push(null);
      row[line] = placed;
    });
  });
  return rows;
}

const clock = (date: Date) => date.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
/** "9:30am", "2pm": short enough for a line in the month. */
export const shortClock = (date: Date) => clock(date).replace(':00', '').replace(/\s/g, '').toLowerCase();
const DAY: Intl.DateTimeFormatOptions = {day: 'numeric', month: 'long', weekday: 'long'};
const DAY_AND_TIME = new Intl.DateTimeFormat('en-US', {...DAY, hour: 'numeric', minute: '2-digit'});
export const nameOfDay = (key: string) => dayOf(key).toLocaleDateString('en-US', DAY);
/** "Thursday, December 10, 9:30 – 10:30 AM" */
export function whenOf({end, first, isAllDay, last, start}: Placed) {
  return isAllDay ? `${new Intl.DateTimeFormat('en-US', DAY).formatRange(dayOf(first), dayOf(last))}, all day` : DAY_AND_TIME.formatRange(start, end);
}
/** What an event says about its time on one of its days. */
export function hoursOf({end, first, isAllDay, last, start}: Placed, day: string) {
  if (isAllDay || (day !== first && day !== last)) return 'All day';
  if (first === last) return end > start ? `${clock(start)} – ${clock(end)}` : clock(start);
  return day === first ? `From ${clock(start)}` : `Until ${clock(end)}`;
}

/** Descriptions often come with HTML in them: only the words, line by line. */
export function textOf(html = '') {
  const body = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, '\n'), 'text/html').body;
  return (body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

// ─── A new one ───────────────────────────────────────────────────────────────
const at = (day: string, time: string) => new Date(`${day}T${time || '00:00'}`);
const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** An hour on that day: the next full one when it is today. */
export function blank(day: string, now = new Date()): Draft {
  const hour = day === keyOf(now) && now.getHours() < 22 ? now.getHours() + 1 : 9;
  return {day, endDay: day, from: `${pad(hour)}:00`, isAllDay: false, notes: '', place: '', title: '', to: `${pad(hour + 1)}:00`};
}
/** Moves the start, and the end along with it. */
export function withStart(draft: Draft, day: string, from: string): Draft {
  const length = at(draft.endDay, draft.to).getTime() - at(draft.day, draft.from).getTime();
  const end = new Date(at(day, from).getTime() + length);
  // A date that is being typed isn't one yet
  if (Number.isNaN(end.getTime()) || length < 0) return {...draft, day, endDay: draft.endDay < day ? day : draft.endDay, from};
  return {...draft, day, endDay: keyOf(end), from, to: timeOf(end)};
}
/** What still has to change before it can be saved, or nothing. */
export function trouble({day, endDay, from, isAllDay, title, to}: Draft) {
  if (!title.trim()) return 'Give it a title.';
  if (!day || !endDay) return 'Choose the day.';
  if (!isAllDay && (!from || !to)) return 'Choose the time.';
  if (isAllDay ? endDay < day : at(endDay, to) <= at(day, from)) return 'It ends before it starts.';
  return '';
}
export function bodyOf({day, endDay, from, isAllDay, notes, place, title, to}: Draft) {
  const {timeZone} = Intl.DateTimeFormat().resolvedOptions();
  return {
    description: notes.trim(),
    end: isAllDay ? {date: addDays(endDay, 1)} : {dateTime: at(endDay, to).toISOString(), timeZone},
    location: place.trim(),
    start: isAllDay ? {date: day} : {dateTime: at(day, from).toISOString(), timeZone},
    summary: title.trim(),
  };
}
