/* eslint-disable @typescript-eslint/no-explicit-any */
import NotePage from '@/models/NotePage';

const BLOCK_TAGS = /<\/?(p|div|br|li|ul|ol|h\d|tr|td|th|table|blockquote)\b[^>]*>/gi;

/** Plain words from a note's HTML: no tags, no embedded pictures. */
export function plainText(html: string) {
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(BLOCK_TAGS, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A note's words, all tabs in order (falls back to the legacy single-body field). */
export function pageText(page: any) {
  const tabs: any[] = Array.isArray(page.tabs) ? page.tabs : [];
  const ordered = [...tabs].sort((a, b) => (a.order || 0) - (b.order || 0));
  return (ordered.map(t => plainText(t.content || '')).join(' ').trim() || plainText(page.content || '')).slice(0, 20000);
}

/**
 * Store a saved page's words beside it, stamped with the edit they came from, so lists and
 * search read the words instead of the note bodies (pasted pictures make those megabytes).
 * Written straight to the collection so it doesn't count as an edit. Never fails the save.
 */
export async function saveSearchText(page: any) {
  if (!page?._id) return;
  try {
    await NotePage.collection.updateOne({_id: page._id}, {$set: {searchText: pageText(page), searchTextAt: page.updatedAt || null}});
  } catch (error) {
    console.error('Notes: could not store search text:', error);
  }
}

// Accounts whose pages have all been given their words since this server started
const readyAccounts = new Set<string>();
const stamp = (value: any) => (value ? new Date(value).getTime() : 0);

/**
 * Make sure every page of an account has up-to-date words (pages saved before this was
 * kept, or changed some other way). Checks only small fields; reads a page body once, when
 * its words are missing or older than its last edit. Runs once per account per server.
 */
export async function ensureSearchText(userEmail: string) {
  if (readyAccounts.has(userEmail)) return;
  const pages: any[] = await NotePage.find({userEmail}).select('updatedAt +searchTextAt').lean();
  const stale = pages.filter(p => stamp(p.searchTextAt) !== stamp(p.updatedAt) || p.searchTextAt === undefined).map(p => p._id);
  for (let i = 0; i < stale.length; i += 25) {
    const batch: any[] = await NotePage.find({_id: {$in: stale.slice(i, i + 25)}}).select('tabs content updatedAt').lean();
    await Promise.all(batch.map(saveSearchText));
  }
  readyAccounts.add(userEmail);
}

/** A user's search words as a literal, case-insensitive pattern (no regex syntax from them). */
export function literalPattern(text: string) {
  return {$regex: text.trim().slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i'};
}
