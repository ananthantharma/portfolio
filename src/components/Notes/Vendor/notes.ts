// What the notes of a vendor, project or person say about themselves, and the orders they can stand in.
import {INoteClass} from '@/models/NoteCategory';
import {INotePage} from '@/models/NotePage';

export type NoteSort = 'class' | 'custom' | 'newest' | 'oldest' | 'title' | 'updated';
export const NOTE_SORTS: {id: NoteSort; label: string}[] = [
  {id: 'custom', label: 'My order'},
  {id: 'updated', label: 'Last edited'},
  {id: 'newest', label: 'Newest first'},
  {id: 'oldest', label: 'Oldest first'},
  {id: 'title', label: 'A to Z'},
  {id: 'class', label: 'Grouped by classification'},
];
export const CLASS_COLORS = ['#46674d', '#3f6f9f', '#b4532a', '#8a6a14', '#6a4fa3', '#9a3e5c', '#2f7d7a', '#5f5e5a'];

const ENTITIES: Record<string, string> = {amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"', '#39': "'"};

/** The first words of a note, without its formatting. */
export function noteSnippet(page: INotePage, max = 160) {
  const tabs = [...(page.tabs || [])].sort((a, b) => a.order - b.order);
  const html = tabs.map(t => t.content || '').join(' ') || page.content || '';
  // Lists carry the words of a note instead of its HTML
  const {text} = page as INotePage & {text?: string};
  if (!html.trim() && text) return text.slice(0, max);
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // Paragraphs and cells stand apart; bold or coloured letters inside a word don't
    .replace(/<\/?(p|div|br|li|ul|ol|h\d|tr|td|th|table|blockquote)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (all, name) => ENTITIES[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** The classifications of a note (older notes have a single one), without those that no longer exist. */
export function classesOf(page: Pick<INotePage, 'noteClass' | 'noteClasses'>, known: Map<string, INoteClass>): string[] {
  const own = page.noteClasses?.length ? page.noteClasses.map(String) : page.noteClass ? [String(page.noteClass)] : [];
  return own.filter(id => known.has(id));
}

/** The day a note is about: its own date, else the day it was made. */
export const noteDateOf = (page: INotePage) => page.noteDate || page.createdAt;

const time = (value: Date | string) => new Date(value).getTime();
const COMPARE: Record<Exclude<NoteSort, 'class' | 'custom'>, (a: INotePage, b: INotePage) => number> = {
  newest: (a, b) => time(noteDateOf(b)) - time(noteDateOf(a)),
  oldest: (a, b) => time(noteDateOf(a)) - time(noteDateOf(b)),
  title: (a, b) => (a.title || '').localeCompare(b.title || '', undefined, {numeric: true, sensitivity: 'base'}),
  updated: (a, b) => time(b.updatedAt) - time(a.updatedAt),
};

export interface NoteGroup {
  class?: INoteClass;
  id: string;
  /** Only when the list is grouped */
  name?: string;
  pages: INotePage[];
}

/** The notes as they are listed: pinned ones on top, or each under its first classification. */
export function groupNotes(pages: INotePage[], sort: NoteSort, classes: INoteClass[], known: Map<string, INoteClass>): NoteGroup[] {
  if (sort !== 'class') {
    // Pages come in your own order already
    const list = sort === 'custom' ? pages : [...pages].sort(COMPARE[sort]);
    return [{id: 'all', pages: [...list.filter(p => p.isPinned), ...list.filter(p => !p.isPinned)]}];
  }
  const left = [...pages].sort(COMPARE.updated);
  const groups: NoteGroup[] = classes.map(c => ({class: c, id: String(c._id), name: c.name, pages: []}));
  const none: NoteGroup = {id: 'none', name: 'Unclassified', pages: []};
  for (const page of left) {
    const own = classesOf(page, known);
    (groups.find(g => own.includes(g.id)) || none).pages.push(page);
  }
  return [...groups, none].filter(g => g.pages.length);
}
