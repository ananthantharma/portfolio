/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The lists the notes page is built from, shared by its APIs and by the page itself (which
 * sends the first ones along with the HTML so the browser doesn't have to ask for them).
 */
import type {Model} from 'mongoose';

import {pageText} from '@/lib/notes/searchText';
import NoteCategory from '@/models/NoteCategory';
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection';
import ToDo from '@/models/ToDo';

/**
 * A list entry without the note bodies. `text` keeps the words (for previews and vendor search);
 * `summary: true` tells the app to load the full note before opening it in the editor.
 */
export function summarizePage(page: any, text?: string) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const {content: _legacy, searchText: _s, searchTextAt: _a, ...rest} = page;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const tabs = (Array.isArray(page.tabs) ? page.tabs : []).map(({content: _c, ...tab}: any) => tab);
  return text === undefined ? {...rest, tabs, summary: true} : {...rest, tabs, text, summary: true};
}

// List queries leave the note bodies in the database (pasted pictures make them megabytes each)
export const LIST_FIELDS = '-content -tabs.content';
const LIST_FIELDS_WITH_TEXT = LIST_FIELDS + ' +searchText +searchTextAt';
const stamp = (value: any) => (value ? new Date(value).getTime() : 0);

/**
 * Words for each listed page without loading its body: each page keeps a copy of its words
 * (`searchText`) stamped with the `updatedAt` it was made from. Pages edited since, or never
 * copied, are read in full once and their copy refreshed.
 */
async function attachText(pages: any[]) {
  const stale = pages.filter(p => typeof p.searchText !== 'string' || stamp(p.searchTextAt) !== stamp(p.updatedAt));
  const fresh = new Map<string, string>();
  if (stale.length) {
    const full = await NotePage.find({_id: {$in: stale.map(p => p._id)}}).select('tabs content updatedAt').lean();
    await Promise.allSettled(
      full.map((page: any) => {
        const text = pageText(page);
        fresh.set(String(page._id), text);
        // Straight to the collection so saving the copy doesn't count as an edit (updatedAt stays put)
        return NotePage.collection.updateOne({_id: page._id}, {$set: {searchText: text, searchTextAt: page.updatedAt || null}});
      }),
    );
  }
  return pages.map(p => summarizePage(p, fresh.get(String(p._id)) ?? p.searchText ?? ''));
}

/** Own order. Of two items with the same place, the newer one goes last. */
export const OWN_ORDER = {order: 1, _id: 1} as const;

/** The place after the last one. (How many there are isn't it: once something was deleted, that place can be taken.) */
export async function nextPlace(model: Model<any>, siblings: Record<string, unknown>): Promise<number> {
  const last = await model.findOne(siblings).sort({order: -1}).select('order').lean<{order?: number} | null>();
  return last ? (last.order || 0) + 1 : 0;
}

/**
 * Pages matching `query`, in their own order, with each page's open to-do count.
 * `summary`: 'text' leaves the bodies out but keeps the words, 'titles' leaves both out,
 * null returns whole notes.
 */
export async function listPages(userEmail: string, query: Record<string, unknown>, summary: 'text' | 'titles' | null) {
  // Ensure models are registered to avoid MissingSchemaError during population
  void NoteSection.modelName;
  void NoteCategory.modelName;

  const listQuery = () =>
    NotePage.find(query)
      .sort(OWN_ORDER)
      .populate({
        path: 'sectionId',
        select: 'categoryId name', // Populate categoryId to allow full navigation
        match: {userEmail},
      })
      .populate({
        path: 'categoryId',
        select: 'name', // For category-level pages
        match: {userEmail},
      });

  let pages: any[] | null = null;
  let bodiesLoaded = false;
  if (summary) {
    try {
      pages = (await listQuery().select(summary === 'text' ? LIST_FIELDS_WITH_TEXT : LIST_FIELDS)).map(p => p.toObject());
    } catch (projectionError) {
      console.error('Pages: list projection failed, loading whole pages:', projectionError);
    }
  }
  if (!pages) {
    pages = (await listQuery()).map(p => p.toObject());
    bodiesLoaded = true;
  }

  // Aggregate active To-Do counts
  const activeToDos = await ToDo.find({
    userEmail,
    isCompleted: false,
    sourcePageId: {$in: pages.map((p: any) => p._id)},
  }).select('sourcePageId');
  const toDoCounts: Record<string, number> = {};
  activeToDos.forEach((todo: any) => {
    const pid = todo.sourcePageId?.toString();
    if (pid) toDoCounts[pid] = (toDoCounts[pid] || 0) + 1;
  });
  const counted = pages.map(p => ({...p, todoCount: toDoCounts[p._id.toString()] || 0}));

  if (!summary) return counted;
  if (summary === 'titles') return counted.map(p => summarizePage(p));
  if (bodiesLoaded) return counted.map(p => summarizePage(p, pageText(p)));
  try {
    return await attachText(counted);
  } catch (textError) {
    console.error('Pages: stored text unavailable, reading whole pages:', textError);
    const full = new Map((await listQuery()).map(p => [String(p._id), pageText(p.toObject())]));
    return counted.map(p => summarizePage(p, full.get(String(p._id)) ?? ''));
  }
}

/** Which pages a section, or a notebook's own (section-less) list, holds. */
export const inSection = (userEmail: string, sectionId: string) => ({userEmail, sectionId});
export const inNotebook = (userEmail: string, categoryId: string) => ({userEmail, categoryId, sectionId: null});

/** One whole note, with its section filled in (the editor needs to know where it lives). */
export const findNote = (userEmail: string, id: string) => NotePage.findOne({_id: id, userEmail}).populate({path: 'sectionId', match: {userEmail}});

/** Notebooks in their own order. Counting what is flagged in each costs four more queries, so only on request. */
export async function listNotebooks(userEmail: string) {
  return (await NoteCategory.find({userEmail}).sort(OWN_ORDER)).map(notebook => notebook.toObject());
}

/** Sections in their own order: one notebook's, or all of them. */
export async function listSections(userEmail: string, categoryId?: string | null) {
  return (await NoteSection.find(categoryId ? {userEmail, categoryId} : {userEmail}).sort(OWN_ORDER)).map(section => section.toObject());
}
