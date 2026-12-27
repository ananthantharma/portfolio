/**
 * Where someone is in their notes: a notebook, maybe a section, maybe a page. The browser keeps
 * it in the address (so Back works) and in this browser's storage, plus a small cookie so the
 * server can send the right notes along with the page.
 */
export interface Place {
  categoryId: string | null;
  pageId: string | null;
  sectionId: string | null;
}

export const NOWHERE: Place = {categoryId: null, pageId: null, sectionId: null};
export const PLACE_COOKIE = 'notes_at';

export const isNoteId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
const idOrNull = (value: unknown) => (isNoteId(value) ? value : null);

export const samePlace = (a: Place, b: Place) => a.categoryId === b.categoryId && a.sectionId === b.sectionId && a.pageId === b.pageId;

/** "notebook.section.page"; a missing part is "-". Only ids, never names. */
export const packPlace = (place: Place, separator = '.') => [place.categoryId, place.sectionId, place.pageId].map(id => id || '-').join(separator);

export function unpackPlace(text: string | null | undefined, separator = '.'): Place | null {
  const parts = String(text || '').split(separator);
  if (parts.length !== 3) return null;
  const [categoryId, sectionId, pageId] = parts.map(idOrNull);
  // Nothing can be open outside a notebook
  return categoryId ? {categoryId, pageId, sectionId} : NOWHERE;
}

/** The part of the address after "#", e.g. "#/notebook/section/page" ("#/" is the notes home). */
export const placeToHash = (place: Place) => (place.categoryId ? `#/${packPlace(place, '/')}`.replace(/(\/-)+$/, '') : '#/');

export function placeFromHash(hash: string): Place | null {
  if (!hash.startsWith('#/')) return null;
  const parts = hash.slice(2).split('/').filter(Boolean);
  return unpackPlace([0, 1, 2].map(i => parts[i] || '-').join('.'));
}
