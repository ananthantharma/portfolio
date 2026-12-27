'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, drawn again when the page changes */
import {Check, NotebookPen, Plus, X} from 'lucide-react';
import React, {useState} from 'react';

import {INotePage} from '@/models/NotePage';

import {Task} from '../../Tasks/types';
import PersonOrgCard from '../OrgChart/PersonOrgCard';
import {notify} from '../shell/feedback';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import InlineNote from './InlineNote';
import styles from './page.module.css';
import {Block, ChipMenu, InlineField, notSaved} from './parts';
import {daysToBirthday} from './PersonHeader';
import {OpenTasks, RecentActivity, RecentNotes} from './ProjectOverview';
import type {ProfileStore} from './useProfile';
import {ActivityItem, CHECK_IN_OPTIONS, dateInputToIso, daysUntil, isoToDateInput, normalizeUrl, PersonInfo, TalkingPoint, VendorProfile} from './vendorApi';

export type PersonTab = 'activity' | 'documents' | 'notes' | 'overview' | 'saved' | 'tasks';

/** When you last talked, and when the next time is due. */
export function checkInOf(person: PersonInfo) {
  const since = person.lastContactedAt ? -(daysUntil(person.lastContactedAt) ?? 0) : null;
  const every = person.checkInDays || 0;
  const dueIn = every ? (since === null ? 0 : every - since) : null;
  return {dueIn, every, isDue: dueIn !== null && dueIn <= 0, since};
}
const ago = (days: number) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What to bring up the next time you talk: written down with Enter, ticked off once discussed. */
function TalkingPoints({first, points, store}: {first: string; points: TalkingPoint[]; store: ProfileStore}) {
  const [draft, setDraft] = useState('');
  const done = points.filter(p => p.done);
  const save = (next: TalkingPoint[]) => store.patch({talkingPoints: next});
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    save([...points, {createdAt: new Date().toISOString(), done: false, text}]).catch(cause => {
      setDraft(now => now || text);
      notSaved(cause);
    });
  };
  // The server gives a new one its id a moment later: until then it is known by when it was written
  const isSame = (a: TalkingPoint, b: TalkingPoint) => a.createdAt === b.createdAt && a.text === b.text;
  return (
    <Block
      count={points.length - done.length}
      end={
        done.length > 0 && (
          <button className={styles.link} onClick={() => store.takeOut('talkingPoints', done.filter(p => p._id), `${plural(done.length, 'point')} cleared`)} type="button">
            Clear {done.length} discussed
          </button>
        )
      }
      title="Next conversation">
      <form className={styles.add} onSubmit={add}>
        <Plus />
        <input aria-label={`Add something to discuss with ${first}`} maxLength={300} onChange={e => setDraft(e.target.value)} placeholder={`Something to bring up with ${first}`} type="text" value={draft} />
      </form>
      {!points.length ? (
        <p className={styles.nothing}>Write topics down as they come up, so you’re ready when you talk.</p>
      ) : (
        <ul className={styles.rows}>
          {points.map(point => (
            <li className={styles.point} data-done={point.done} key={`${point.createdAt} ${point.text}`}>
              <button
                aria-label={`${point.done ? 'Not discussed yet' : 'Discussed'}: ${point.text}`}
                aria-pressed={point.done}
                className={styles.check}
                onClick={() => void save(points.map(p => (isSame(p, point) ? {...p, done: !p.done} : p))).catch(notSaved)}
                type="button">
                <Check />
              </button>
              <span>{point.text}</span>
              {point._id && (
                <button aria-label={`Remove ${point.text}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Remove" onClick={() => store.takeOut('talkingPoints', point, 'Point removed')} type="button">
                  <X />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

const REMIND = CHECK_IN_OPTIONS.map(([days, label]) => ({id: String(days), label}));

/** The last conversation, the next one, and a note about this one. */
function KeepInTouch({first, onLog, openPoints, person, save}: {first: string; onLog: () => void; openPoints: number; person: PersonInfo; save: (fields: Partial<PersonInfo>) => void}) {
  const {dueIn, every, isDue, since} = checkInOf(person);
  const talked = () => {
    save({lastContactedAt: new Date().toISOString()});
    notify(`Talked with ${first} today`, {action: {label: 'Undo', run: () => save({lastContactedAt: person.lastContactedAt || null})}});
  };
  return (
    <Block
      end={<ChipMenu label="Remind me" onChange={days => save({checkInDays: Number(days)})} options={REMIND} value={String(every)} />}
      id="keep-in-touch"
      title="Keep in touch">
      <p className={styles.touch}>
        {since === null ? 'No conversation logged yet.' : `Last talked ${ago(since)}, ${shortDate(person.lastContactedAt)}.`} {isDue && <b>Time to check in.</b>}
        {!isDue && every > 0 && `Next check-in in ${plural(dueIn || 0, 'day')}.`}
      </p>
      <div className={styles.does}>
        <button className={`${ui.btn} ${ui.outline}`} onClick={onLog} type="button">
          <NotebookPen /> Log a conversation
        </button>
        <button className={ui.btn} data-tip="Without a note" onClick={talked} type="button">
          <Check /> Talked today
        </button>
      </div>
      {openPoints > 0 && <p className={styles.nothing}>The note starts with your {plural(openPoints, 'open point')} as its agenda.</p>}
    </Block>
  );
}

const birthdayText = (value?: string | null) => {
  if (!value) return '';
  const day = new Date(value).toLocaleDateString('en-US', {day: 'numeric', month: 'long', timeZone: 'UTC'});
  const left = daysToBirthday(value);
  return left !== null && left <= 30 ? `${day}, ${left === 0 ? 'today' : `in ${plural(left, 'day')}`}` : day;
};

/** What is known about someone, each changed with a click. */
function Details({onSince, person, save, since}: {onSince: (date: string | null) => void; person: PersonInfo; save: (fields: Partial<PersonInfo>) => void; since?: string | null}) {
  const line = (label: string, field: React.ReactNode, name = label) => (
    <div>
      <dt>{name}</dt>
      <dd>{field}</dd>
    </div>
  );
  const email = (value: string) => {
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) notify('That email address doesn’t look right.', {tone: 'error'});
    else save({email: value});
  };
  const linkedin = (value: string) => {
    const url = value ? normalizeUrl(value) : '';
    if (url === null) notify('That isn’t a web address. It looks like linkedin.com/in/name.', {tone: 'error'});
    else save({linkedin: url});
  };
  return (
    <Block title="Details">
      <dl className={styles.details}>
        {line('Email', <InlineField label="Email" maxLength={200} onSave={email} placeholder="Add email" value={person.email} />)}
        {line('Phone', <InlineField label="Phone" maxLength={60} onSave={phone => save({phone})} placeholder="Add phone" type="tel" value={person.phone} />)}
        {line('Location', <InlineField label="Location" maxLength={120} onSave={location => save({location})} placeholder="City, office or time zone" value={person.location} />)}
        {line('Reports to', <InlineField label="Reports to" maxLength={120} onSave={manager => save({manager})} placeholder="Add manager" value={person.manager} />)}
        {line(
          'LinkedIn',
          <InlineField display={person.linkedin.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} label="LinkedIn profile" maxLength={300} onSave={linkedin} placeholder="Add profile link" value={person.linkedin} />,
        )}
        {line('Birthday', <InlineField display={birthdayText(person.birthday)} label="Birthday" onSave={day => save({birthday: dateInputToIso(day)})} placeholder="Add birthday" type="date" value={isoToDateInput(person.birthday)} />)}
        {line('Known since', <InlineField display={shortDate(since)} label="Known since" onSave={day => onSince(dateInputToIso(day))} placeholder="When you started working together" type="date" value={isoToDateInput(since)} />)}
      </dl>
    </Block>
  );
}

interface Props {
  activity: ActivityItem[] | null;
  /** What ties a task to them */
  about: (task: Task) => string;
  /** How they are spoken of: their first name */
  first: string;
  notes: INotePage[];
  onGo: (tab: PersonTab, focusId?: string) => void;
  onJumpActivity: (item: ActivityItem) => void;
  onLog: () => void;
  onOpenNote: (id: string) => void;
  onToggleTask: (task: Task) => void;
  person: PersonInfo;
  profile: VendorProfile;
  save: (fields: Partial<PersonInfo>) => void;
  sectionId: string;
  store: ProfileStore;
  tasks: Task[];
}

/** Someone at a glance: what to talk about next, what they are doing for you, and who they are. */
export default function PersonOverview({about, activity, first, notes, onGo, onJumpActivity, onLog, onOpenNote, onToggleTask, person, profile, save, sectionId, store, tasks}: Props) {
  const points = profile.talkingPoints || [];
  return (
    <div className={`${styles.two} ${styles.first}`}>
      <div>
        <TalkingPoints first={first} points={points} store={store} />
        <KeepInTouch first={first} onLog={onLog} openPoints={points.filter(p => !p.done).length} person={person} save={save} />
        <OpenTasks about={about} empty={`Nothing open. Give ${first} a task on the Tasks tab, or under “Assigned to” on any task.`} onGo={focusId => onGo('tasks', focusId)} onToggle={onToggleTask} tasks={tasks} />
        <RecentNotes empty="No notes yet. Log a conversation to start one." notes={notes} onGo={() => onGo('notes')} onOpen={onOpenNote} />
      </div>
      <div>
        <Details onSince={startDate => void store.patch({startDate}).catch(notSaved)} person={person} save={save} since={profile.startDate} />
        <Block title="About">
          <InlineNote
            addLabel={`Write a few lines about ${first}`}
            clampLines={5}
            editLabel="Edit what is written about them"
            label={`About ${first}`}
            maxLength={3000}
            onSave={text => store.patch({brief: {text}})}
            placeholder={`What ${first} does and is great at, what they’re working toward, and how they like to work.`}
            value={profile.brief?.text || ''}
          />
        </Block>
        <Block title="Things to remember">
          <InlineNote
            addLabel="Add something to remember"
            clampLines={6}
            editLabel="Edit things to remember"
            label="Things to remember"
            maxLength={3000}
            onSave={remember => store.patch({person: {remember}})}
            placeholder="Family, interests, how they take their coffee, what they’re proud of, topics to avoid…"
            value={person.remember}
          />
        </Block>
        <PersonOrgCard sectionId={sectionId} />
        <RecentActivity activity={activity} empty="Notes, documents, linked tasks and logged conversations show up here." onGo={() => onGo('activity')} onJump={onJumpActivity} />
      </div>
    </div>
  );
}
