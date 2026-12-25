// Greetings: whose birthday or holiday it is, and what may be saved. Pure functions, used by the page, the API and the MCP tools.

export const TIME_ZONE = 'America/Toronto';

export interface Person {
  _id: string;
  name: string;
  /** What you call them. */
  nickname: string;
  /** The exact name in the phone's contacts. Messages go here. */
  contact: string;
  /** Birthday; 0 when not known. */
  month: number;
  day: number;
  /** The birthday is a child's, and the contact is the parent or guardian. */
  isChild: boolean;
  note: string;
  removed: boolean;
  /** Ids of the holidays that apply to this person. */
  holidays: string[];
}
export interface Holiday {
  _id: string;
  name: string;
  /** YYYY-MM-DD; when it repeats, only the month and day count. */
  date: string;
  repeats: boolean;
  sample: string;
}
export interface SentMessage {
  _id: string;
  date: string;
  contact: string;
  occasion: string;
  text: string;
  status: 'sending' | 'sent' | 'failed' | 'already_wished';
  detail: string;
}
export interface GreetingsState {
  people: Person[];
  holidays: Holiday[];
  sent: SentMessage[];
  contacts: string[];
  paused: boolean;
  today: string;
}

export interface Occasion {
  type: 'birthday' | 'holiday';
  name: string;
  /** Birthday people this message is about. */
  about: {name: string; isChild: boolean; note: string}[];
  sample: string;
}
export interface DueMessage {
  contact: string;
  /** What to call the contact, when known. */
  callThem: string;
  occasions: Occasion[];
}

export const contactKey = (contact: string) => contact.trim().toLowerCase();
export const displayName = (p: Pick<Person, 'name' | 'nickname'>) => p.nickname || p.name;

/** Today as YYYY-MM-DD in Toronto. */
export const todayIn = (now = new Date(), timeZone = TIME_ZONE) =>
  new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);

export function isRealDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}
const isLeap = (y: number) => new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
const mmdd = (m: number, d: number) => `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** The date a month and day fall on in a year (Feb 29 becomes Feb 28 in ordinary years). */
const inYear = (year: number, md: string) => `${year}-${md === '02-29' && !isLeap(year) ? '02-28' : md}`;

/** The next time it comes round, today included. A holiday with its own date each year gives '' once it has passed. */
export function nextDate(md: string, today: string) {
  const year = Number(today.slice(0, 4));
  const thisYear = inYear(year, md);
  return thisYear >= today ? thisYear : inYear(year + 1, md);
}
export const nextBirthday = (p: Person, today: string) => (p.month && p.day ? nextDate(mmdd(p.month, p.day), today) : '');
export const nextHoliday = (h: Holiday, today: string) => (h.repeats ? nextDate(h.date.slice(5), today) : h.date >= today ? h.date : '');

/** Holiday greetings go to the contact themselves, so they never apply to a child's entry. */
export const getsHoliday = (p: Person, h: Holiday) => !p.removed && !p.isChild && p.holidays.includes(h._id);

/** One message per contact for a day, however many birthdays and holidays it covers. */
export function dueOn(date: string, people: Person[], holidays: Holiday[]) {
  const messages = new Map<string, DueMessage>();
  const noContact: string[] = [];
  const add = (p: Person, type: Occasion['type'], name: string, sample: string) => {
    if (!p.contact) {
      noContact.push(`${displayName(p)} (${name})`);
      return;
    }
    const key = contactKey(p.contact);
    const message = messages.get(key) || {contact: p.contact, callThem: '', occasions: []};
    messages.set(key, message);
    if (!p.isChild && !message.callThem) message.callThem = displayName(p);
    let occasion = message.occasions.find(o => o.type === type && o.name === name);
    if (!occasion) {
      occasion = {type, name, about: [], sample};
      message.occasions.push(occasion);
    }
    if (type !== 'birthday') return;
    const known = occasion.about.find(a => a.name.toLowerCase() === displayName(p).toLowerCase());
    if (known) known.isChild = known.isChild || p.isChild; // the same person entered twice
    else occasion.about.push({name: displayName(p), isChild: p.isChild, note: p.note});
  };
  for (const p of people) if (!p.removed && nextBirthday(p, date) === date) add(p, 'birthday', 'Birthday', '');
  for (const h of holidays) if (nextHoliday(h, date) === date) for (const p of people) if (getsHoliday(p, h)) add(p, 'holiday', h.name, h.sample);
  // Names from other entries of the same contact ("Amma"), even when today is about someone else
  for (const m of messages.values()) {
    if (!m.callThem) {
      const self = people.find(p => !p.removed && !p.isChild && contactKey(p.contact) === contactKey(m.contact));
      if (self) m.callThem = displayName(self);
    }
  }
  return {messages: [...messages.values()], noContact};
}

// ── What may be saved ─────────────────────────────────────────────────────────
export class InputError extends Error {}
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanPerson(b: Record<string, unknown>) {
  const name = text(b.name, 80);
  if (!name) throw new InputError('Enter a name.');
  const month = Number(b.month) || 0;
  const day = Number(b.day) || 0;
  if ((month || day) && !isRealDate(`2028-${mmdd(month, day)}`)) throw new InputError('That birthday is not a real date.');
  return {name, nickname: text(b.nickname, 80), contact: text(b.contact, 120), month, day, isChild: b.isChild === true, note: text(b.note, 1000)};
}
export function cleanHoliday(b: Record<string, unknown>) {
  const name = text(b.name, 80);
  const date = text(b.date, 10);
  if (!name) throw new InputError('Enter the holiday’s name.');
  if (!isRealDate(date)) throw new InputError('Choose the holiday’s date.');
  return {name, date, repeats: b.repeats === true, sample: text(b.sample, 500)};
}
