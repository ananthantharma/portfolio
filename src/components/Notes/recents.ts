import {isNoteId} from '@/lib/notes/place';

/** The notes opened last in this browser, newest first. */
export interface RecentPage {
  categoryId: string;
  categoryName: string;
  id: string;
  sectionId: string;
  sectionName: string;
  timestamp: number;
  title: string;
}

const KEY = 'NOTES_RECENT_PAGES';
const MAX = 8;

export function readRecents(): RecentPage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(item => item && isNoteId(item.id)) : [];
  } catch {
    return [];
  }
}

export function saveRecents(items: RecentPage[]) {
  const next = items.slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable
  }
  return next;
}
