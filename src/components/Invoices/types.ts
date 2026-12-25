export type InvoiceStatus = 'Paid' | 'Pending' | 'Overdue';
export const STATUSES: InvoiceStatus[] = ['Pending', 'Paid', 'Overdue'];

export interface Invoice {
  _id: string;
  userEmail: string;
  vendorName?: string | null;
  vendorAddress?: string | null;
  date?: string | null;
  dueDate?: string | null;
  amount?: number | null;
  tax?: number | null;
  currency?: string | null;
  description?: string | null;
  gstNumber?: string | null;
  category?: string | null;
  status: InvoiceStatus;
  drive?: {id: string; name?: string; webViewLink?: string} | null;
  hasThumb: boolean;
  hasPicture: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Summary {
  years: {year: string; count: number; amount: number; tax: number}[];
  total: {count: number; amount: number; tax: number};
  categories: {category: string; count: number; amount: number}[];
  statuses: Record<InvoiceStatus, number>;
}

/** The editable fields, as the form holds them (strings for inputs). */
export interface InvoiceForm {
  vendorName: string;
  vendorAddress: string;
  date: string;
  dueDate: string;
  amount: string;
  tax: string;
  currency: string;
  description: string;
  gstNumber: string;
  category: string;
  status: InvoiceStatus;
}

export const CATEGORIES = ['Utilities', 'Groceries', 'Dining', 'Entertainment', 'Transportation', 'Housing', 'Insurance', 'Medical', 'Business', 'Other'];

const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const str = (v: unknown) => (v == null ? '' : String(v));

/** Invoice fields (from Gemini or a saved invoice) as form values. */
export function toForm(v: Partial<Record<keyof InvoiceForm, unknown>> = {}): InvoiceForm {
  return {
    vendorName: str(v.vendorName),
    vendorAddress: str(v.vendorAddress),
    date: day(v.date),
    dueDate: day(v.dueDate),
    amount: str(v.amount),
    tax: str(v.tax),
    currency: str(v.currency).toUpperCase() || 'CAD',
    description: str(v.description),
    gstNumber: str(v.gstNumber),
    category: str(v.category),
    status: STATUSES.includes(v.status as InvoiceStatus) ? (v.status as InvoiceStatus) : 'Pending',
  };
}

export const money = (n: number | null | undefined, currency?: string | null) =>
  n == null ? '—' : new Intl.NumberFormat('en-CA', {style: 'currency', currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : 'CAD'}).format(n);

export const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-CA', {timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'}) : '';

/** Path of an invoice's preview; the version makes a changed preview a new address, so the browser can keep each for a day. */
export const thumbUrl = (inv: Pick<Invoice, '_id' | 'updatedAt'>) => `/api/invoices/${inv._id}/thumb?v=${encodeURIComponent(inv.updatedAt)}`;
