'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- what was found, drawn again with every letter anyway */
import {Bookmark, FileText, Gavel, Globe, ListTodo, NotebookPen, Siren, UserRound} from 'lucide-react';
import React from 'react';

import type {Bm} from '@/lib/bookmarksClient';
import {INotePage} from '@/models/NotePage';

import {Task} from '../../Tasks/types';
import {noteSnippet} from './notes';
import styles from './page.module.css';
import {AttentionItem, ProjectDecision, VendorDocument, VendorKeyContact, VendorLink} from './vendorApi';

export type SearchKind = 'attention' | 'contact' | 'decision' | 'document' | 'link' | 'note' | 'saved' | 'task';

export interface SearchResult {
  excerpt: string;
  id: string;
  kind: SearchKind;
  title: string;
}

const KINDS: {Icon: typeof FileText; kind: SearchKind; label: string}[] = [
  {Icon: NotebookPen, kind: 'note', label: 'Notes'},
  {Icon: ListTodo, kind: 'task', label: 'Tasks'},
  {Icon: Gavel, kind: 'decision', label: 'Decisions'},
  {Icon: Siren, kind: 'attention', label: 'Attention'},
  {Icon: FileText, kind: 'document', label: 'Documents'},
  {Icon: Globe, kind: 'link', label: 'Links'},
  {Icon: Bookmark, kind: 'saved', label: 'Saved'},
  {Icon: UserRound, kind: 'contact', label: 'Contacts'},
];
const MOST = 25;

export interface Sources {
  attention: AttentionItem[];
  contacts: VendorKeyContact[];
  decisions: ProjectDecision[];
  documents: VendorDocument[];
  links: VendorLink[];
  notes: INotePage[];
  saved: Bm[];
  tasks: Task[];
}

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');
const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);

/** Everything that has all the words in it, wherever they are ("SAP plan" finds both), kind by kind. */
export function searchProject(query: string, from: Sources): SearchResult[] {
  const words = wordsOf(query);
  if (!words.length) return [];
  const found: SearchResult[] = [];
  const consider = (kind: SearchKind, id: string, title: string, body: string) => {
    const lower = body.toLowerCase();
    const hay = `${title.toLowerCase()}\n${lower}`;
    if (!words.every(w => hay.includes(w))) return;
    // The part of the text where the first of the words is
    const at = Math.min(...words.map(w => lower.indexOf(w)).filter(i => i >= 0));
    const excerpt = Number.isFinite(at) ? `${at > 40 ? '…' : ''}${body.slice(Math.max(0, at - 40), at + 110).trim()}${at + 110 < body.length ? '…' : ''}` : body.slice(0, 140);
    found.push({excerpt, id, kind, title: title || 'Untitled'});
  };
  from.notes.forEach(n => consider('note', String(n._id), n.title, noteSnippet(n, 20000)));
  from.tasks.forEach(t => consider('task', t._id, t.title, join(t.notes, t.category, ...(t.tags || []))));
  from.decisions.forEach(d => consider('decision', d._id, d.title, join(d.details, d.reason)));
  from.attention.forEach(a => consider('attention', a._id, a.title, join(a.type, a.description, a.resolution)));
  from.documents.forEach(d => consider('document', String(d._id), d.title, join(d.docType, d.fileName, d.notes)));
  from.links.forEach(l => consider('link', String(l._id), l.title, l.url));
  from.saved.forEach(b => consider('saved', b._id, b.title, join(b.description, b.url, ...(b.tags || []))));
  from.contacts.forEach(({contactId: c, note, role}) => consider('contact', c._id, c.name, join(role || c.position, c.email, c.phone, note)));
  const rank = new Map(KINDS.map((k, i) => [k.kind, i]));
  return found.sort((a, b) => (rank.get(a.kind) || 0) - (rank.get(b.kind) || 0));
}

function Highlight({text, words}: {text: string; words: string[]}) {
  const pattern = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

/** What was found, under what it is. */
export default function ProjectSearchResults({onOpen, query, results}: {onOpen: (result: SearchResult) => void; query: string; results: SearchResult[]}) {
  const words = wordsOf(query);
  return (
    <section aria-label="Search results" className={styles.part}>
      {!results.length && <p className={styles.empty}>Nothing here has “{query.trim()}” in it. Try fewer or other words.</p>}
      {KINDS.map(({Icon, kind, label}) => {
        const items = results.filter(r => r.kind === kind);
        if (!items.length) return null;
        return (
          <React.Fragment key={kind}>
            <h2 className={styles.day}>
              {label} <small>{items.length}</small>
            </h2>
            <ul className={styles.rows}>
              {items.slice(0, MOST).map(r => (
                <li key={r.id}>
                  <button className={styles.row} onClick={() => onOpen(r)} type="button">
                    <Icon />
                    <span className={styles.found}>
                      <span>
                        <Highlight text={r.title} words={words} />
                      </span>
                      {r.excerpt && (
                        <span>
                          <Highlight text={r.excerpt} words={words} />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </React.Fragment>
        );
      })}
    </section>
  );
}
