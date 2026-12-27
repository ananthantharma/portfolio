import type {PromptLibraryItem} from './api';

export type Prompt = PromptLibraryItem;
/** Where a prompt goes when it has no category. */
export const GENERAL = 'General';
/** What the server keeps of each; the rest would be cut off without a word. */
export const LONGEST = {category: 60, description: 500, title: 200};
export const categoryOf = (p: {category?: string}) => p.category || GENERAL;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// ─── Blanks: the {{parts}} of a prompt that are filled in before copying ─────

const BLANK = /\{\{\s*([^{}]{1,40}?)\s*\}\}/g;
export type Values = Record<string, string>;
/** What was filled in for a blank (which may be called anything, also “constructor”). */
export const given = (values: Values | undefined, blank: string) => (values && Object.prototype.hasOwnProperty.call(values, blank) ? values[blank] : '');
export interface Piece {
  text: string;
  /** The name of the blank this stands for */
  blank?: string;
  isEmpty?: boolean;
}
/** The text of a prompt, with what was filled in where the blanks are. */
export function piecesOf(content: string, values?: Values): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const match of content.matchAll(BLANK)) {
    const [whole, blank] = match;
    const at = match.index || 0;
    if (at > from) pieces.push({text: content.slice(from, at)});
    const text = given(values, blank);
    pieces.push(text.trim() ? {blank, text} : {blank, isEmpty: true, text: whole});
    from = at + whole.length;
  }
  if (from < content.length) pieces.push({text: content.slice(from)});
  return pieces;
}
export const blanksOf = (content: string) => [...new Set(piecesOf(content).flatMap(piece => piece.blank ?? []))];
export const filledIn = (content: string, values?: Values) => piecesOf(content, values).map(piece => piece.text).join('');
export const emptyIn = (content: string, values?: Values) => [...new Set(piecesOf(content, values).flatMap(piece => (piece.isEmpty && piece.blank) || []))];

// ─── What is shown, and in which order ───────────────────────────────────────

export type View = {kind: 'all' | 'favorites' | 'pinned' | 'recent'} | {kind: 'category'; name: string};
export type Sort = 'alpha' | 'newest' | 'smart' | 'used';
export const SORTS: {id: Sort; label: string}[] = [
  {id: 'smart', label: 'Best first'},
  {id: 'used', label: 'Most used'},
  {id: 'alpha', label: 'A to Z'},
  {id: 'newest', label: 'Newest first'},
];
export const VIEW_NAMES = {all: 'All prompts', favorites: 'Favourites', pinned: 'Pinned', recent: 'Recently used'};
export const nameOf = (view: View) => (view.kind === 'category' ? view.name : VIEW_NAMES[view.kind]);
export const isSame = (a: View, b: View) => a.kind === b.kind && (a.kind !== 'category' || (b.kind === 'category' && a.name === b.name));

export function isInView(p: Prompt, view: View) {
  if (view.kind === 'category') return categoryOf(p) === view.name;
  return {all: true, favorites: !!p.favorite, pinned: !!p.pinned, recent: !!p.lastUsedAt}[view.kind];
}
export const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
export function isMatch(p: Prompt, words: string[]) {
  const text = [p.title, p.description, categoryOf(p), p.content].join(' ').toLowerCase();
  return words.every(word => text.includes(word));
}
/** Beside the name: the description, or the place in the text where a word was found that is nowhere else to be seen. */
export function aboutOf(p: Prompt, words: string[]) {
  const text = p.content.replace(/\s+/g, ' ').trim();
  const about = p.description || text.slice(0, 160) || 'Empty prompt';
  const seen = [p.title, about, categoryOf(p)].join(' ').toLowerCase();
  const hidden = words.find(word => !seen.includes(word));
  const at = hidden ? text.toLowerCase().indexOf(hidden) : -1;
  return at < 0 ? about : `${at > 24 ? '…' : ''}${text.slice(Math.max(0, at - 24), at + 160)}`;
}

/** How often and how lately each prompt was used. */
export type Ranks = Map<string, {last: number; uses: number}>;
const time = (value?: string | null) => (value ? new Date(value).getTime() : 0);
export const ranksOf = (all: Prompt[]): Ranks => new Map(all.map(p => [p._id, {last: time(p.lastUsedAt), uses: p.useCount || 0}]));

export function inOrder(some: Prompt[], {query, ranks, sort}: {query: string; ranks: Ranks; sort: Sort | 'recent'}) {
  const asked = query.trim().toLowerCase();
  const rank = (p: Prompt) => ranks.get(p._id) || {last: 0, uses: 0};
  const isNamed = (p: Prompt) => Number(!!asked && p.title.toLowerCase().includes(asked));
  const byName = (a: Prompt, b: Prompt) => a.title.localeCompare(b.title);
  const by: Record<typeof sort, (a: Prompt, b: Prompt) => number> = {
    alpha: byName,
    newest: (a, b) => time(b.createdAt) - time(a.createdAt),
    recent: (a, b) => rank(b).last - rank(a).last,
    // What the search names, what was pinned, favourites, and then what is used most
    smart: (a, b) =>
      isNamed(b) - isNamed(a) || Number(!!b.pinned) - Number(!!a.pinned) || Number(!!b.favorite) - Number(!!a.favorite) || rank(b).uses - rank(a).uses || rank(b).last - rank(a).last || byName(a, b),
    used: (a, b) => rank(b).uses - rank(a).uses || byName(a, b),
  };
  return [...some].sort(by[sort]);
}

// ─── What is remembered ──────────────────────────────────────────────────────

const VIEW_KEY = 'PROMPTS_VIEW';
const SORT_KEY = 'PROMPTS_SORT';
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable: the choice still holds until the window is closed
  }
};
export function readView(): View {
  try {
    const view = JSON.parse(read(VIEW_KEY) || 'null');
    if (view?.kind === 'category' ? typeof view.name === 'string' : view?.kind in VIEW_NAMES) return view;
  } catch {
    // not readable any more: start with everything
  }
  return {kind: 'all'};
}
export const keepView = (view: View) => keep(VIEW_KEY, JSON.stringify(view));
export const readSort = (): Sort => SORTS.find(s => s.id === read(SORT_KEY))?.id || 'smart';
export const keepSort = (sort: Sort) => keep(SORT_KEY, sort);

export interface Draft {
  category: string;
  content: string;
  description: string;
  title: string;
}
export interface Unsaved {
  /** As it was before anything was typed */
  start: Draft;
  id: string | null;
  /** What was typed so far */
  typed?: Draft;
}
const DRAFT_KEY = 'PROMPTS_DRAFT';
/** A prompt that was being written stays until it is saved or discarded, however the window was closed. */
export function readDraft(): Unsaved | null {
  try {
    const form = JSON.parse(read(DRAFT_KEY) || 'null');
    return typeof form?.start?.content === 'string' && typeof form.typed?.content === 'string' ? form : null;
  } catch {
    return null;
  }
}
export function keepDraft(form: Unsaved | null) {
  if (form) return keep(DRAFT_KEY, JSON.stringify(form));
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // storage unavailable: there is nothing to remove either
  }
}
/** What was filled in, and categories that have no prompt yet: as long as the page is open. */
export const kept: {categories: string[]; values: Record<string, Values>} = {categories: [], values: {}};
