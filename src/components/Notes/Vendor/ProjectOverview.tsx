'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- short lists, drawn again when the page changes */
import {Check, FileText, Gavel, Globe, Mail, NotebookPen, Sparkles, X} from 'lucide-react';
import React from 'react';

import {INotePage} from '@/models/NotePage';

import {smartCompare, statusOf, Task} from '../../Tasks/types';
import {dueText, shortDate, timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import {ActivityRow} from './ActivityView';
import {ATTENTION_ICONS, isOpenAttention, isSerious, severityLook, sortAttention} from './AttentionCard';
import {docHref} from './DecisionsCard';
import InlineNote from './InlineNote';
import styles from './page.module.css';
import {Block, Bones, expiryOf, Look} from './parts';
import {ActivityItem, initials, VendorPatch, VendorProfile} from './vendorApi';

export type ProjectTab = 'activity' | 'attention' | 'contacts' | 'decisions' | 'documents' | 'notes' | 'overview' | 'saved' | 'tasks';

export interface SinceVisit {
  at: string;
  parts: string[];
}

const EXAMPLES = {
  project:
    'SAP EA analysis is underway. Architecture workshops are complete and the team is reviewing implementation options. Three tasks remain open and one schedule risk is being monitored. Next milestone: Steering Committee review on October 9.',
  vendor:
    'Acme hosts our billing platform under a 3-year MSA (renews Mar 2027). Service has been stable since the Q2 migration; one open issue on support response times. Next QBR is scheduled for October 14.',
};

/** The open tasks of a page: tick one off, or go to it. */
export function OpenTasks({about, empty, onGo, onToggle, tasks}: {about?: (task: Task) => string; empty: string; onGo: (focusId?: string) => void; onToggle: (task: Task) => void; tasks: Task[]}) {
  const open = tasks.filter(t => statusOf(t) !== 'done').sort(smartCompare);
  return (
    <Block count={open.length} onViewAll={() => onGo()} title="Open tasks">
      {!open.length ? (
        <p className={styles.nothing}>{empty}</p>
      ) : (
        <ul className={styles.rows}>
          {open.slice(0, 5).map(t => {
            const due = dueText(t.dueDate);
            return (
              <li className={styles.row} key={t._id}>
                <button aria-label={`Complete ${t.title}`} aria-pressed={false} className={styles.check} onClick={() => onToggle(t)} type="button">
                  <Check />
                </button>
                <button className={styles.open} onClick={() => onGo(`task-${t._id}`)} type="button">
                  <span className={styles.name}>{t.title}</span>
                  <span className={styles.side} data-look={due.late ? 'bad' : undefined}>
                    {[t.priority === 'High' && 'High', due.text || about?.(t)].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Block>
  );
}

/** The notes changed last. */
export function RecentNotes({empty = 'No notes yet.', notes, onGo, onOpen}: {empty?: string; notes: INotePage[]; onGo: () => void; onOpen: (id: string) => void}) {
  const recent = [...notes].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 4);
  return (
    <Block count={notes.length} onViewAll={onGo} title="Recent notes">
      {!recent.length ? (
        <p className={styles.nothing}>{empty}</p>
      ) : (
        <ul className={styles.rows}>
          {recent.map(n => (
            <li key={String(n._id)}>
              <button className={styles.row} onClick={() => onOpen(String(n._id))} type="button">
                <NotebookPen />
                <span className={styles.name}>{n.title || 'Untitled'}</span>
                <span className={styles.side}>{timeAgo(n.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

/** What happened last. */
export function RecentActivity({activity, empty, onGo, onJump}: {activity: ActivityItem[] | null; empty: string; onGo: () => void; onJump: (item: ActivityItem) => void}) {
  return (
    <Block onViewAll={onGo} title="Recent activity">
      {!activity ? (
        <Bones label="Loading recent activity" lines={4} />
      ) : !activity.length ? (
        <p className={styles.nothing}>{empty}</p>
      ) : (
        <ul className={styles.rows}>
          {activity.slice(0, 5).map(item => (
            <ActivityRow item={item} key={item._id} onJump={onJump} />
          ))}
        </ul>
      )}
    </Block>
  );
}

interface Props {
  activity: ActivityItem[] | null;
  /** Vendors have contacts and agreements where projects have decisions */
  kind: 'project' | 'vendor';
  notes: INotePage[];
  onDismissSince: () => void;
  onGo: (tab: ProjectTab, focusId?: string) => void;
  onJumpActivity: (item: ActivityItem) => void;
  onOpenNote: (id: string) => void;
  onPatch: (patch: VendorPatch) => Promise<unknown>;
  onToggleTask: (task: Task) => void;
  profile: VendorProfile;
  sectionId: string;
  sinceVisit: SinceVisit | null;
  tasks: Task[];
}

/** The page at a glance: what it is about, what needs doing, and what is kept with it. */
export default function ProjectOverview({activity, kind, notes, onDismissSince, onGo, onJumpActivity, onOpenNote, onPatch, onToggleTask, profile, sectionId, sinceVisit, tasks}: Props) {
  const isVendor = kind === 'vendor';
  const documents = profile.documents || [];
  const attention = profile.attention || [];
  const openAttention = attention.filter(isOpenAttention).length;
  const serious = sortAttention(attention.filter(isSerious));
  const others = openAttention - serious.length;
  const decisions = [...(profile.decisions || [])].sort((a, b) => new Date(b.decisionDate || b.createdAt || 0).getTime() - new Date(a.decisionDate || a.createdAt || 0).getTime());

  type Kept = {Icon: typeof FileText; href?: string; key: string; look?: Look; onClick?: () => void; side: string; title: string};
  // Vendors: agreements that have run out or soon will come first
  const expiring = isVendor ? documents.filter(d => expiryOf(d.expiryDate)?.isEnding).sort((a, b) => new Date(a.expiryDate || 0).getTime() - new Date(b.expiryDate || 0).getTime()) : [];
  const kept: Kept[] = [
    ...expiring.map(d => ({Icon: FileText, href: docHref(d), key: `d${d._id}`, look: expiryOf(d.expiryDate)?.look, side: expiryOf(d.expiryDate)?.text || '', title: d.title})),
    ...documents.filter(d => d.pinned && !expiring.includes(d)).map(d => ({Icon: FileText, href: docHref(d), key: `d${d._id}`, side: d.docType, title: d.title})),
    ...notes.filter(n => n.isPinned).map(n => ({Icon: NotebookPen, key: `n${n._id}`, onClick: () => onOpenNote(String(n._id)), side: 'Note', title: n.title})),
    ...decisions.filter(d => d.pinned).map(d => ({Icon: Gavel, key: `c${d._id}`, onClick: () => onGo('decisions', `decision-${d._id}`), side: 'Decision', title: d.title})),
    ...(profile.links || []).filter(l => l.pinned).map(l => ({Icon: Globe, href: l.url, key: `l${l._id}`, side: 'Link', title: l.title})),
  ];

  return (
    <>
      {sinceVisit && (
        <div className={styles.since} role="status">
          <Sparkles />
          <span>
            <b>Since {shortDate(sinceVisit.at)}</b>: {sinceVisit.parts.join(', ')}
          </span>
          <button aria-label="Dismiss" className={`${ui.iconBtn} ${ui.small}`} onClick={onDismissSince} type="button">
            <X />
          </button>
        </div>
      )}
      <Block count={profile.brief?.text && profile.brief.updatedAt ? `Written ${timeAgo(profile.brief.updatedAt)}` : undefined} title={isVendor ? 'Vendor summary' : 'Project brief'}>
        <InlineNote
          addLabel={isVendor ? 'Write a vendor summary' : 'Write the project brief'}
          clampLines={5}
          editLabel={isVendor ? 'Edit summary' : 'Edit brief'}
          id={`about ${sectionId}`}
          label={isVendor ? 'Vendor summary' : 'Project brief'}
          maxLength={3000}
          onSave={text => onPatch({brief: {text}})}
          placeholder={EXAMPLES[kind]}
          value={profile.brief?.text || ''}
        />
      </Block>

      <div className={styles.two}>
        <div>
          <Block count={openAttention} onViewAll={() => onGo('attention')} title="Attention">
            {serious.length > 0 && (
              <ul className={styles.rows}>
                {serious.slice(0, 4).map(a => {
                  const Icon = ATTENTION_ICONS[a.type];
                  const due = dueText(a.dueDate);
                  return (
                    <li key={a._id}>
                      <button className={styles.row} onClick={() => onGo('attention', `attention-${a._id}`)} type="button">
                        <Icon data-look={severityLook(a.severity)} />
                        <span className={styles.name}>{a.title}</span>
                        <span className={styles.side}>
                          <b data-look={severityLook(a.severity)}>{a.severity}</b>
                          {due.text && ` · ${due.text}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {others > 0 ? (
              <p className={styles.nothing}>{serious.length ? `${others} more of lower severity` : `Nothing serious, ${others} of lower severity`}</p>
            ) : (
              !serious.length && <p className={styles.nothing}>Nothing needs attention.</p>
            )}
          </Block>
          <OpenTasks empty="No open tasks." onGo={focusId => onGo('tasks', focusId)} onToggle={onToggleTask} tasks={tasks} />
          <RecentNotes notes={notes} onGo={() => onGo('notes')} onOpen={onOpenNote} />
        </div>
        <div>
          {isVendor && (
            <Block count={profile.keyContacts.length} onViewAll={() => onGo('contacts')} title="Key contacts">
              {!profile.keyContacts.length ? (
                <p className={styles.nothing}>Add the people you work with in the Contacts tab.</p>
              ) : (
                <ul className={styles.rows}>
                  {profile.keyContacts.slice(0, 4).map(({contactId: c, role}) => (
                    <li className={styles.row} key={c._id}>
                      <button className={styles.open} onClick={() => onGo('contacts')} type="button">
                        <span aria-hidden="true" className={styles.face}>
                          {initials(c.name)}
                        </span>
                        <span className={styles.name}>{c.name}</span>
                        <span className={styles.side}>{role || c.position || c.department}</span>
                      </button>
                      {c.email && (
                        <a aria-label={`Email ${c.name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip={c.email} href={`mailto:${c.email}`}>
                          <Mail />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          )}
          <Block count={kept.length} onViewAll={() => onGo('documents')} title={isVendor ? 'Agreements and pinned' : 'Pinned and key documents'}>
            {!kept.length ? (
              <p className={styles.nothing}>{isVendor ? 'Agreements that run out within 60 days and what you pin show up here.' : 'Pin documents, notes, decisions or links to keep them here.'}</p>
            ) : (
              <ul className={styles.rows}>
                {kept.slice(0, 6).map(({Icon, href, key, look, onClick, side, title}) => {
                  const line = (
                    <>
                      <Icon />
                      <span className={styles.name}>{title}</span>
                      <span className={styles.side} data-look={look}>
                        {side}
                      </span>
                    </>
                  );
                  return (
                    <li key={key}>
                      {href ? (
                        <a className={styles.row} href={href} rel="noopener noreferrer" target="_blank">
                          {line}
                        </a>
                      ) : (
                        <button className={styles.row} onClick={onClick || (() => onGo('documents', key.slice(1) && `doc-${key.slice(1)}`))} type="button">
                          {line}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Block>
          {!isVendor && (
            <Block count={decisions.length} onViewAll={() => onGo('decisions')} title="Recent decisions">
              {!decisions.length ? (
                <p className={styles.nothing}>No decisions written down yet.</p>
              ) : (
                <ul className={styles.rows}>
                  {decisions.slice(0, 4).map(d => (
                    <li key={d._id}>
                      <button className={styles.row} onClick={() => onGo('decisions', `decision-${d._id}`)} type="button">
                        <Gavel />
                        <span className={styles.name}>{d.title}</span>
                        <span className={styles.side}>{d.status === 'Active' ? shortDate(d.decisionDate || d.createdAt) : d.status}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          )}
          <RecentActivity activity={activity} empty="What happens here shows up by itself." onGo={() => onGo('activity')} onJump={onJumpActivity} />
        </div>
      </div>
    </>
  );
}

/** For the card with someone's place in the company. */
export {Block as Card} from './parts';
