/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from 'mongoose';

import {ADMIN_EMAIL} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {cleanHoliday, cleanPerson, contactKey, dueOn, type GreetingsState, type Holiday, InputError, type Person, type SentMessage, todayIn} from '@/lib/greetings';
import {GreetingHoliday, GreetingPerson, GreetingSent, GreetingSettings} from '@/models/Greeting';

/** Greetings belong to the site's owner alone. */
export const isGreetingsAdmin = (email?: string | null) => (email || '').trim().toLowerCase() === ADMIN_EMAIL;

const person = (p: any): Person => ({
  _id: String(p._id),
  name: p.name,
  nickname: p.nickname || '',
  contact: p.contact || '',
  month: p.month || 0,
  day: p.day || 0,
  isChild: !!p.isChild,
  note: p.note || '',
  removed: !!p.removed,
  holidays: (p.holidays || []).map(String),
});
const holiday = (h: any): Holiday => ({_id: String(h._id), name: h.name, date: h.date, repeats: !!h.repeats, sample: h.sample || ''});
const sent = (s: any): SentMessage => ({_id: s._id, date: s.date, contact: s.contact, occasion: s.occasion || '', text: s.text, status: s.status, detail: s.detail || ''});

export async function loadState(userEmail: string, now = new Date()): Promise<GreetingsState> {
  await dbConnect();
  const [people, holidays, log, settings] = await Promise.all([
    GreetingPerson.find({userEmail}).lean(),
    GreetingHoliday.find({userEmail}).lean(),
    GreetingSent.find({userEmail}).sort({date: -1}).limit(200).lean(),
    GreetingSettings.findOne({userEmail}).lean() as Promise<any>,
  ]);
  return {
    people: people.map(person).sort((a, b) => a.name.localeCompare(b.name)),
    holidays: holidays.map(holiday).sort((a, b) => a.date.localeCompare(b.date)),
    sent: log.map(sent),
    contacts: settings?.contacts || [],
    paused: !!settings?.paused,
    today: todayIn(now),
  };
}

const idIn = (v: unknown) => {
  if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw new InputError('That item could not be found.');
  return v;
};
const must = (r: {matchedCount: number}) => {
  if (!r.matchedCount) throw new InputError('That item could not be found. Reload the page.');
};

/** Every change the page can make. */
export async function change(userEmail: string, b: Record<string, any>) {
  await dbConnect();
  const mine = (id: unknown) => ({_id: idIn(id), userEmail});
  switch (b.action) {
    case 'savePerson': {
      const fields = cleanPerson(b);
      const known = new Set((await GreetingHoliday.find({userEmail}).select('_id').lean()).map((h: any) => String(h._id)));
      const holidays = Array.isArray(b.holidays) ? [...new Set<string>(b.holidays.map(String))].filter(h => known.has(h)) : [];
      if (b.id) must(await GreetingPerson.updateOne(mine(b.id), {$set: {...fields, holidays}}));
      else await GreetingPerson.create({...fields, holidays, userEmail});
      return;
    }
    case 'setRemoved':
      must(await GreetingPerson.updateOne(mine(b.id), {$set: {removed: b.on === true}}));
      return;
    case 'tick': {
      const h = await GreetingHoliday.findOne(mine(b.holidayId)).lean();
      if (!h) throw new InputError('That holiday could not be found. Reload the page.');
      must(await GreetingPerson.updateOne(mine(b.id), b.on === true ? {$addToSet: {holidays: String(b.holidayId)}} : {$pull: {holidays: String(b.holidayId)}}));
      return;
    }
    case 'tickAll': {
      const id = idIn(b.holidayId);
      if (b.on === true) await GreetingPerson.updateMany({userEmail, removed: {$ne: true}, isChild: {$ne: true}}, {$addToSet: {holidays: id}});
      else await GreetingPerson.updateMany({userEmail}, {$pull: {holidays: id}});
      return;
    }
    case 'saveHoliday': {
      const fields = cleanHoliday(b);
      if (b.id) must(await GreetingHoliday.updateOne(mine(b.id), {$set: fields}));
      else {
        const made = await GreetingHoliday.create({...fields, userEmail});
        if (b.everyone === true) await change(userEmail, {action: 'tickAll', holidayId: String(made._id), on: true});
      }
      return;
    }
    case 'deleteHoliday': {
      const id = idIn(b.id);
      await GreetingPerson.updateMany({userEmail}, {$pull: {holidays: id}});
      await GreetingHoliday.deleteOne({_id: id, userEmail});
      return;
    }
    case 'setPaused':
      await GreetingSettings.updateOne({userEmail}, {$set: {paused: b.on === true}}, {upsert: true});
      return;
    case 'import': {
      if (await GreetingPerson.findOne({userEmail}).select('_id').lean()) throw new InputError('Your list already has people, so nothing was imported.');
      const list = Array.isArray(b.data?.people) ? b.data.people.slice(0, 2000) : [];
      if (!list.length) throw new InputError('That file has no people in it.');
      const days = (Array.isArray(b.data.holidays) ? b.data.holidays.slice(0, 100) : []).map(cleanHoliday);
      const people = list.map((p: any) => ({...cleanPerson(p), removed: p.removed === true, wants: Array.isArray(p.holidays) ? p.holidays.map(String) : []}));
      const ids = new Map<string, string>();
      for (const h of days) ids.set(h.name, String((await GreetingHoliday.create({...h, userEmail}))._id));
      await GreetingPerson.insertMany(people.map(({wants, ...p}: any) => ({...p, userEmail, holidays: wants.map((n: string) => ids.get(n)).filter(Boolean)})));
      const contacts = (Array.isArray(b.data.contacts) ? b.data.contacts : []).filter((c: unknown) => typeof c === 'string').map((c: string) => c.slice(0, 120)).slice(0, 5000);
      await GreetingSettings.updateOne({userEmail}, {$set: {contacts}}, {upsert: true});
      return;
    }
    default:
      throw new InputError('Unknown action.');
  }
}

// ── For the daily task ────────────────────────────────────────────────────────
/** Today's messages that nobody has claimed yet. A certain failure may be tried again the same day. */
export async function dueToday(userEmail: string, now = new Date()) {
  const state = await loadState(userEmail, now);
  const done = new Map(state.sent.filter(s => s.date === state.today && s.status !== 'failed').map(s => [contactKey(s.contact), s]));
  const {messages, noContact} = dueOn(state.today, state.people, state.holidays);
  return {
    date: state.today,
    paused: state.paused,
    peopleCount: state.people.filter(p => !p.removed).length,
    due: messages.filter(m => !done.has(contactKey(m.contact))),
    handled: [...done.values()],
    noContact,
    recentTexts: state.sent.map(s => s.text).slice(0, 60),
  };
}

const sentId = (userEmail: string, date: string, contact: string) => `${userEmail}|${date}|${contactKey(contact)}`;

/** Reserve a message before Send is tapped. Only succeeds once per contact per day. */
export async function claimMessage(userEmail: string, contact: string, text: string, now = new Date()) {
  const today = await dueToday(userEmail, now);
  if (today.paused) throw new InputError('Sending is switched off on the Greetings page. Do not send.');
  const m = today.due.find(d => contactKey(d.contact) === contactKey(contact));
  if (!m) throw new InputError(`Do not send: "${contact}" is not due today, or was already handled today.`);
  if (today.recentTexts.some(t => t.trim().toLowerCase() === text.trim().toLowerCase())) throw new InputError('That exact text was used before. Write it differently and claim again.');
  const _id = sentId(userEmail, today.date, m.contact);
  const occasion = m.occasions.map(o => o.name).join(', ');
  try {
    await GreetingSent.create({_id, userEmail, date: today.date, contact: m.contact, occasion, text, status: 'sending'});
  } catch (e: any) {
    if (e?.code !== 11000) throw e;
    const r = await GreetingSent.updateOne({_id, status: 'failed'}, {$set: {text, occasion, status: 'sending', detail: ''}});
    if (!r.matchedCount) throw new InputError(`Do not send: "${contact}" was already claimed today.`);
  }
  return {id: _id, contact: m.contact};
}

export async function finishMessage(userEmail: string, contact: string, status: string, detail: string, now = new Date()) {
  if (!['sent', 'failed', 'already_wished'].includes(status)) throw new InputError('"status" must be sent, failed or already_wished.');
  await dbConnect();
  const r = await GreetingSent.updateOne({_id: sentId(userEmail, todayIn(now), contact), status: 'sending'}, {$set: {status, detail: detail.slice(0, 300)}});
  if (!r.matchedCount) throw new InputError(`There is no open claim for "${contact}" today.`);
}
