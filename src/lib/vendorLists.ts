import mongoose from 'mongoose';

import {isHttpUrl, keepId, toDateOrNull} from '@/lib/vendorProfileServer';
import {VENDOR_DOC_TYPES} from '@/models/VendorProfile';

type Item = Record<string, unknown>;
const words = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
const isItem = (value: unknown): value is Item => !!value && typeof value === 'object' && !Array.isArray(value);
const itemsIn = (value: unknown) => (Array.isArray(value) ? value.filter(isItem) : []);

const readContact = (kc: Item) =>
  kc.contactId && mongoose.isValidObjectId(kc.contactId) ? {contactId: kc.contactId, note: String(kc.note || '').slice(0, 2000), role: String(kc.role || '').slice(0, 60)} : null;

/** The lists that are saved with a page: how an entry is told apart, and what is kept of it. An entry that makes no sense is null. */
const LISTS = {
  documents: {
    key: '_id',
    read: (doc: Item) => {
      const title = String(doc.title ?? '').trim();
      return title
        ? {
            ...keepId(doc._id),
            contentType: String(doc.contentType || ''),
            createdAt: toDateOrNull(doc.createdAt) || new Date(),
            docType: VENDOR_DOC_TYPES.includes(doc.docType as never) ? doc.docType : 'Other',
            expiryDate: toDateOrNull(doc.expiryDate),
            fileId: mongoose.isValidObjectId(doc.fileId) ? doc.fileId : null,
            fileName: String(doc.fileName || ''),
            notes: String(doc.notes || '').slice(0, 4000),
            pinned: !!doc.pinned,
            signedDate: toDateOrNull(doc.signedDate),
            size: Number(doc.size) || 0,
            title,
            url: isHttpUrl(doc.url) ? doc.url : '',
          }
        : null;
    },
  },
  internalContacts: {key: 'contactId', read: readContact},
  keyContacts: {key: 'contactId', read: readContact},
  links: {
    key: '_id',
    read: (link: Item) => {
      const title = String(link.title ?? '').trim();
      return title && isHttpUrl(link.url) ? {...keepId(link._id), pinned: !!link.pinned, title, url: link.url} : null;
    },
  },
  talkingPoints: {
    key: '_id',
    read: (point: Item) => {
      const text = typeof point.text === 'string' ? words(point.text, 300) : '';
      return text ? {...keepId(point._id), createdAt: toDateOrNull(point.createdAt) || new Date(), done: !!point.done, text} : null;
    },
  },
};
export type SavedList = keyof typeof LISTS;
export const SAVED_LISTS = Object.keys(LISTS) as SavedList[];

/** A change that can't be made, and why. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409,
  ) {
    super(message);
  }
}

/** A list as a whole. */
export const wholeList = (list: SavedList, value: unknown[]) => itemsIn(value).flatMap(item => LISTS[list].read(item) || []);

/** `now` with some of its entries added, changed or taken out. Everything else in it stays as it is, whatever the browser knew about. */
export function withEntries(list: SavedList, now: Item[], {add, change, remove}: {add?: unknown; change?: unknown; remove?: unknown}) {
  const {key, read} = LISTS[list];
  const idOf = (item: Item) => String(item[key]);
  const all = [...now];
  const must = (item: Item) => {
    const entry = read(item);
    if (!entry) throw new Refused('Something is missing. Check it and try again.', 400);
    return entry as Item;
  };
  for (const item of itemsIn(add)) {
    const entry = must(item);
    // Sent for the second time: it is there already
    if (!entry[key] || !all.some(each => idOf(each) === idOf(entry))) all.push(entry);
  }
  for (const item of itemsIn(change)) {
    const at = all.findIndex(each => idOf(each) === idOf(item));
    if (at < 0) throw new Refused('It was deleted in the meantime.', 409);
    all[at] = must({...all[at], ...item});
  }
  const gone = new Set(Array.isArray(remove) ? remove.map(String) : []);
  return all.filter(item => !gone.has(idOf(item)));
}
