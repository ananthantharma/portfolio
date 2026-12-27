'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form in a window of its own */
import {Check, Copy, Mail, Send, Sparkles} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {api} from '../Tasks/api';
import {PersonPicker} from '../Tasks/Pickers';
import {StaffListWindow} from '../Tasks/StaffListEditor';
import {assignable, AssigneePill, copyToClipboard, taskGroupsApi, useStaffList, useTaskGroups} from '../Tasks/TaskExtras';
import {defaultBucket, Task} from '../Tasks/types';
import pane from './ai/AiWindow.module.css';
import styles from './AssignWorkWindow.module.css';
import {askFirst} from './shell/feedback';
import ui from './shell/ui.module.css';
import Window from './shell/Window';

interface Draft {
  email: {body: string; subject: string};
  searchSubject: string;
  task: {dueDate: string | null; notes: string; priority: Task['priority']; subtasks: string[]; title: string};
}

const LAST_STAFF_KEY = 'ASSIGN_WORK_LAST_STAFF';
const FOLLOW_UP_GROUP = 'Follow Up';
const isFollowUpGroup = (name: string) => name.toLowerCase().replace(/[\s_-]/g, '') === 'followup';
const messageOf = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

/** When to follow up if the ask has no deadline: three working days from today, 5 pm. */
function defaultFollowUp() {
  const d = new Date();
  for (let added = 0; added < 3; ) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() % 6) added++;
  }
  d.setHours(17, 0, 0, 0);
  return d;
}
const dueOf = (d: Draft) => (d.task.dueDate ? new Date(`${d.task.dueDate}T17:00:00`) : defaultFollowUp());

/** Paste an ask and pick who should do it: the AI writes a short email, and a follow-up task if you want one. */
export default function AssignWorkWindow({onClose}: {onClose: () => void}) {
  const allStaff = useStaffList();
  // People you hid stay out of the picker
  const staff = allStaff && assignable(allStaff);
  const taskGroups = useTaskGroups();
  const [staffId, setStaffId] = useState('');
  const [isListOpen, setIsListOpen] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [task, setTask] = useState<Task | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const person = staff?.find(p => p._id === staffId) || null;
  const first = person?.name.split(' ')[0];

  // Starts with whoever you assigned to last
  useEffect(() => {
    if (!staff || staffId) return;
    try {
      const last = localStorage.getItem(LAST_STAFF_KEY);
      if (last && staff.some(p => p._id === last)) setStaffId(last);
    } catch {
      // storage unavailable
    }
  }, [staff, staffId]);
  const pickStaff = (id: string) => {
    setStaffId(id);
    try {
      localStorage.setItem(LAST_STAFF_KEY, id);
    } catch {
      // storage unavailable
    }
  };
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  /** The follow-up task, in your "Follow Up" group (made the first time if it isn't there). */
  const taskFields = async (d: Draft, knownGroupId: string | null) => {
    const groupId =
      knownGroupId ||
      taskGroups?.find(g => isFollowUpGroup(g.name))?._id ||
      (await taskGroupsApi.create(FOLLOW_UP_GROUP).then(
        g => g._id,
        () => null,
      ));
    return {
      aiGenerated: true,
      assignedTo: person ? {email: person.email || '', name: person.name, staffId: person._id} : null,
      bucket: defaultBucket(),
      dueDate: dueOf(d).toISOString(),
      emailSubject: d.searchSubject,
      notes: d.task.notes,
      priority: d.task.priority || 'None',
      subtasks: d.task.subtasks.map(title => ({isCompleted: false, title})),
      taskGroupId: groupId,
      title: d.task.title,
    };
  };
  const run = async () => {
    if (!person || !text.trim() || isDrafting) return;
    setIsDrafting(true);
    setError(null);
    setTaskError(null);
    try {
      const res = await fetch('/api/gemini/assign-work', {
        body: JSON.stringify({note, staff: {name: person.name, role: person.role}, text}),
        headers: {'Content-Type': 'application/json'},
        method: 'POST',
      });
      const answer = await res.json().catch(() => null);
      if (!res.ok || !answer?.success) throw new Error(answer?.error || `The AI didn’t answer (${res.status}). Try again.`);
      const made = answer.data as Draft;
      setDraft(made);
      setSubject(made.email.subject);
      setBody(made.email.body);
      // Tracked already? The task goes along with the new draft
      if (task) {
        try {
          setTask(await api.update(task._id, await taskFields(made, task.taskGroupId || null)));
        } catch (cause) {
          setTaskError(messageOf(cause, 'The follow-up task wasn’t updated.'));
        }
      }
    } catch (cause) {
      setError(messageOf(cause, 'The email wasn’t written. Try again.'));
    } finally {
      setIsDrafting(false);
    }
  };
  // Only saved as a task when you ask for it
  const track = async () => {
    if (!draft || !person || task || isTracking) return;
    setIsTracking(true);
    setTaskError(null);
    try {
      setTask(await api.create({...(await taskFields(draft, null)), isCompleted: false, status: 'todo'}));
    } catch (cause) {
      setTaskError(messageOf(cause, 'The follow-up task wasn’t saved.'));
    } finally {
      setIsTracking(false);
    }
  };
  const untrack = async () => {
    if (!task || !(await askFirst({body: 'The follow-up task will be deleted.', confirmLabel: 'Stop tracking', danger: true, title: 'Stop tracking this?'}))) return;
    try {
      await api.remove(task._id);
      setTask(null);
    } catch (cause) {
      setTaskError(messageOf(cause, 'The task wasn’t deleted.'));
    }
  };

  const copy = async (key: string, value: string) => {
    await copyToClipboard(value);
    setCopied(key);
  };
  const copyButton = (key: string, label: string, value: string) => (
    <button className={ui.btn} onClick={() => void copy(key, value)} type="button">
      {copied === key ? <Check /> : <Copy />}
      {label}
    </button>
  );
  const mailto = person?.email ? `mailto:${encodeURIComponent(person.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : null;
  const due = task?.dueDate ? new Date(task.dueDate) : draft ? dueOf(draft) : null;

  return (
    <>
      <Window
        Icon={Send}
        className={pane.frame}
        height="min(680px, calc(100vh - 32px))"
        isBusy={isDrafting}
        isFree
        label="Assign work"
        maxKey="ASSIGN_WORK_MAX"
        onClose={onClose}
        subtitle="Paste an ask and pick who should do it. Gemini writes a short email and a follow-up task."
        title="Assign work"
        width="min(980px, calc(100vw - 32px))">
        <div className={pane.body}>
          <form
            className={pane.ask}
            onSubmit={e => {
              e.preventDefault();
              void run();
            }}>
            <div className={pane.fields}>
              <div>
                <label className={pane.label} htmlFor="assign-staff">Assign to</label>
                <PersonPicker id="assign-staff" onChange={picked => pickStaff(picked?.staffId || '')} onEditList={() => setIsListOpen(true)} value={person && {email: person.email || '', name: person.name, staffId: person._id}} />
              </div>
              <div className={pane.grow}>
                <label className={pane.label} htmlFor="assign-text">Email chain or ask</label>
                <textarea className={ui.field} id="assign-text" onChange={e => setText(e.target.value)} placeholder="Paste the email chain, or say what needs doing" value={text} />
              </div>
              <div>
                <label className={pane.label} htmlFor="assign-note">Anything to add? (optional)</label>
                <input className={ui.field} id="assign-note" maxLength={1000} onChange={e => setNote(e.target.value)} placeholder="e.g. Needed by Friday, loop in procurement" type="text" value={note} />
              </div>
            </div>
            <div className={pane.go}>
              <button className={`${ui.btn} ${ui.primary}`} disabled={!person || !text.trim() || isDrafting} type="submit">
                <Sparkles />
                {isDrafting ? 'Writing…' : draft ? 'Write it again' : first ? `Draft email to ${first}` : 'Draft email'}
              </button>
            </div>
          </form>

          <section aria-label="Draft" className={pane.answer}>
            <div className={`${pane.out} ${styles.draft}`}>
            {error && (
              <p className={pane.error} role="alert">
                {error}
              </p>
            )}
            {isDrafting ? (
              <div className={pane.reading} role="status">
                <p>Reading the ask and writing a short email…</p>
                <i />
                <i />
                <i />
              </div>
            ) : !draft ? (
              !error && (
                <div className={pane.empty}>
                  <Mail />
                  <b>Your email appears here</b>
                  <p>You can change it, copy it or open it in your email app, and track it as a follow-up task.</p>
                </div>
              )
            ) : (
              <>
                <div className={styles.email}>
                  {person && (
                    <div>
                      <span>To</span>
                      <p>
                        {person.name} {person.email && <small>{person.email}</small>}
                      </p>
                    </div>
                  )}
                  <div>
                    <span>Subject</span>
                    <input aria-label="Email subject" onChange={e => setSubject(e.target.value)} type="text" value={subject} />
                    <button aria-label="Copy subject" className={ui.iconBtn} data-tip="Copy subject" onClick={() => void copy('subject', subject)} type="button">
                      {copied === 'subject' ? <Check /> : <Copy />}
                    </button>
                  </div>
                  <textarea aria-label="Email body" onChange={e => setBody(e.target.value)} value={body} />
                  <footer>
                    {copyButton('email', 'Copy email', `Subject: ${subject}\n\n${body}`)}
                    {copyButton('body', 'Copy body only', body)}
                    {mailto && (
                      <a className={`${ui.btn} ${ui.outline}`} href={mailto}>
                        <Mail />
                        Open in email app
                      </a>
                    )}
                  </footer>
                </div>

                <div className={styles.track} data-on={!!task}>
                  <header>
                    <div>
                      <b>{task ? 'Tracked in your Follow Up group' : 'Track this as a follow-up task?'}</b>
                      {!task && <small>Nothing is saved until you do.</small>}
                    </div>
                    {task ? (
                      <button className={ui.btn} onClick={() => void untrack()} type="button">
                        Stop tracking
                      </button>
                    ) : (
                      <button className={`${ui.btn} ${ui.primary}`} disabled={isTracking || !person} onClick={() => void track()} type="button">
                        <Check />
                        Track it
                      </button>
                    )}
                  </header>
                  {taskError && (
                    <p className={pane.error} role="alert" style={{marginTop: 10}}>
                      {taskError}
                    </p>
                  )}
                  <section>
                    <h3>{task?.title || draft.task.title}</h3>
                    <div>
                      <AssigneePill assignee={task?.assignedTo || (person ? {email: person.email || '', name: person.name, staffId: person._id} : null)} />
                      {due && <span>Follow up by {due.toLocaleDateString(undefined, {day: 'numeric', month: 'short', weekday: 'short'})}</span>}
                    </div>
                    {(task?.notes || draft.task.notes) && <p>{task?.notes || draft.task.notes}</p>}
                    {draft.task.subtasks.length > 0 && (
                      <ul>
                        {draft.task.subtasks.map(step => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </>
            )}
            </div>
          </section>
        </div>
      </Window>
      {isListOpen && (
        <StaffListWindow
          onClose={() => setIsListOpen(false)}
          onPicked={id => {
            pickStaff(id);
            setIsListOpen(false);
          }}
        />
      )}
    </>
  );
}
