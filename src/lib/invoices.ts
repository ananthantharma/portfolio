/**
 * Invoices: what can be saved, who sees which, and the totals. Shared by the website routes and the
 * phone app's requests, so both are checked the same way.
 */

/** These accounts share one set of invoices (a household); everyone else sees only their own. */
const SHARED_ACCESS_EMAILS = ['lankanprinze@gmail.com', 'saikantha@gmail.com'];

export function invoiceOwners(email: string): string[] {
  const me = email.trim().toLowerCase();
  return SHARED_ACCESS_EMAILS.includes(me) ? SHARED_ACCESS_EMAILS : [email];
}

export const INVOICE_STATUSES = ['Paid', 'Pending', 'Overdue'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_CATEGORIES = ['Utilities', 'Groceries', 'Dining', 'Entertainment', 'Transportation', 'Housing', 'Insurance', 'Medical', 'Business', 'Other'];

/** Never sent in a list: the old full-size picture stored in the record, and the thumbnail (served on its own). */
export const LIST_PROJECTION = {imageUrl: 0, thumb: 0} as const;

export interface DriveRef {
  id: string;
  name?: string;
  mimeType?: string;
  webViewLink?: string;
}

export interface InvoiceInput {
  vendorName?: string | null;
  vendorAddress?: string | null;
  date?: Date | null;
  dueDate?: Date | null;
  amount?: number | null;
  tax?: number | null;
  currency?: string;
  description?: string | null;
  gstNumber?: string | null;
  category?: string | null;
  status?: InvoiceStatus;
  thumb?: string | null;
  drive?: DriveRef | null;
}

const MAX_THUMB = 200_000; // characters of the data URL: a small JPEG preview, not the picture itself
const DRIVE_ID = /^[A-Za-z0-9_-]{1,200}$/;
const DRIVE_LINK = /^https:\/\/(drive|docs)\.google\.com\//;

const text = (v: unknown, max: number) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

function day(v: unknown): Date | null | 'bad' {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? 'bad' : v;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 'bad';
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? 'bad' : d;
}

function money(v: unknown): number | null | 'bad' {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && Math.abs(n) < 1e10 ? Math.round(n * 100) / 100 : 'bad';
}

/**
 * Checks and tidies an invoice sent by the page or the phone. Only invoice fields are kept (never the
 * owner, ids or the old stored picture). With `partial`, only the fields sent are returned (an edit).
 */
export function cleanInvoice(body: Record<string, unknown>, opts: {partial?: boolean} = {}): {error: string} | {value: InvoiceInput} {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const want = (k: string) => !opts.partial || has(k);
  const v: InvoiceInput = {};

  for (const [k, max] of [['vendorName', 200], ['vendorAddress', 500], ['description', 1000], ['gstNumber', 60]] as const) {
    if (want(k)) v[k] = text(body[k], max);
  }
  for (const k of ['date', 'dueDate'] as const) {
    if (!want(k)) continue;
    const d = day(body[k]);
    if (d === 'bad') return {error: `Enter the ${k === 'date' ? 'invoice date' : 'due date'} as a date.`};
    v[k] = d;
  }
  for (const k of ['amount', 'tax'] as const) {
    if (!want(k)) continue;
    const n = money(body[k]);
    if (n === 'bad') return {error: `Enter the ${k} as a number.`};
    v[k] = n;
  }
  if (want('currency')) {
    const c = String(body.currency ?? '').trim().toUpperCase();
    if (c && !/^[A-Z]{3}$/.test(c)) return {error: 'Use a 3-letter currency, like CAD or USD.'};
    v.currency = c || 'CAD';
  }
  if (want('category')) v.category = text(body.category, 40);
  if (want('status')) {
    const s = body.status == null || body.status === '' ? 'Pending' : String(body.status);
    if (!(INVOICE_STATUSES as readonly string[]).includes(s)) return {error: 'Status is Paid, Pending or Overdue.'};
    v.status = s as InvoiceStatus;
  }
  if (has('thumb')) {
    const t = body.thumb;
    if (t == null || t === '') v.thumb = null;
    else if (typeof t !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(t)) return {error: 'The preview must be a picture.'};
    else if (t.length > MAX_THUMB) return {error: 'The preview picture is too big.'};
    else v.thumb = t;
  }
  if (has('drive')) {
    const d = body.drive as Record<string, unknown> | null;
    if (d == null) v.drive = null;
    else {
      const id = String(d.id ?? '');
      if (!DRIVE_ID.test(id)) return {error: 'That Google Drive file id is not valid.'};
      const link = d.webViewLink == null ? undefined : String(d.webViewLink);
      if (link && !DRIVE_LINK.test(link)) return {error: 'That Google Drive link is not valid.'};
      v.drive = {id, name: text(d.name, 200) ?? undefined, mimeType: text(d.mimeType, 100) ?? undefined, webViewLink: link};
      for (const k of ['name', 'mimeType', 'webViewLink'] as const) if (v.drive[k] === undefined) delete v.drive[k];
    }
  }
  return {value: v};
}

/** Invoices in a year: by invoice date, or by when they were added if they have none. Null for all years. */
export function yearFilter(year?: string | null) {
  if (!year || !/^\d{4}$/.test(year)) return null;
  const from = new Date(`${year}-01-01T00:00:00.000Z`);
  const to = new Date(`${Number(year) + 1}-01-01T00:00:00.000Z`);
  return {$or: [{date: {$gte: from, $lt: to}}, {date: null, createdAt: {$gte: from, $lt: to}}]};
}

interface SummaryRow {
  date?: Date | null;
  createdAt?: Date | null;
  amount?: number | null;
  tax?: number | null;
  category?: string | null;
  status?: string | null;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const yearOf = (r: SummaryRow) => {
  const d = r.date ?? r.createdAt;
  return d ? String(new Date(d).getUTCFullYear()) : 'Unknown';
};

/** Totals for the summary cards: every year (for the year chips), then the chosen year's totals, categories and statuses. */
export function summarize(rows: SummaryRow[], year?: string | null) {
  const byYear = new Map<string, {year: string; count: number; amount: number; tax: number}>();
  for (const r of rows) {
    const y = yearOf(r);
    const e = byYear.get(y) ?? {year: y, count: 0, amount: 0, tax: 0};
    e.count++;
    e.amount = cents(e.amount + (r.amount ?? 0));
    e.tax = cents(e.tax + (r.tax ?? 0));
    byYear.set(y, e);
  }
  const chosen = year && /^\d{4}$/.test(year) ? rows.filter(r => yearOf(r) === year) : rows;
  const cats = new Map<string, {category: string; count: number; amount: number}>();
  const statuses: Record<InvoiceStatus, number> = {Paid: 0, Pending: 0, Overdue: 0};
  let amount = 0;
  let tax = 0;
  for (const r of chosen) {
    amount += r.amount ?? 0;
    tax += r.tax ?? 0;
    const c = r.category?.trim() || 'Uncategorised';
    const e = cats.get(c) ?? {category: c, count: 0, amount: 0};
    e.count++;
    e.amount = cents(e.amount + (r.amount ?? 0));
    cats.set(c, e);
    if (r.status && r.status in statuses) statuses[r.status as InvoiceStatus]++;
  }
  return {
    years: Array.from(byYear.values()).sort((a, b) => b.year.localeCompare(a.year)),
    total: {count: chosen.length, amount: cents(amount), tax: cents(tax)},
    categories: Array.from(cats.values()).sort((a, b) => b.amount - a.amount || b.count - a.count),
    statuses,
  };
}

/** A search box's words as a filter on vendor, description, category and address (each word must match). */
export function searchFilter(q?: string | null) {
  const words = (q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return null;
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    $and: words.map(w => {
      const re = {$regex: esc(w).slice(0, 60), $options: 'i'};
      return {$or: [{vendorName: re}, {description: re}, {category: re}, {vendorAddress: re}]};
    }),
  };
}

/** Reading invoices with Gemini: the shared household, or anyone allowed to use the site's Google AI. */
export function mayScanInvoices(email: string, googleApiEnabled?: boolean) {
  return !!googleApiEnabled || invoiceOwners(email).length > 1;
}

/** Gemini's reply as invoice fields (it may wrap the JSON in a code block); null when it isn't JSON. */
export function parseScanReply(text: string): Record<string, unknown> | null {
  const body = text.replace(/```(?:json)?/g, '').trim();
  try {
    const v = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
