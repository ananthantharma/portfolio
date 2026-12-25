/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Download, Home, Loader2, Plus, Receipt, Search, X} from 'lucide-react';
import Link from 'next/link';
import {useCallback, useEffect, useRef, useState} from 'react';

import {api, card, ghostBtn, primaryBtn, useToast} from '@/components/Stocks/ui';

import AddInvoice from './AddInvoice';
import InvoiceDetail from './InvoiceDetail';
import {Invoice, InvoiceStatus, money, shortDate, Summary, thumbUrl} from './types';

const PAGE = 30;
type Page = {items: Invoice[]; total: number; next: number | null};
type ListReply = {data: Invoice[]; total: number; next: number | null};

/**
 * Invoices: totals come from a small summary request; the list loads 30 at a time as you scroll, without pictures.
 * Previews load as rows come into view (and the browser keeps them); a whole picture loads only when an invoice is opened.
 * Pages and totals already loaded are kept while the page is open, so going back to a year or a search is instant.
 */
export default function InvoicesApp() {
  const [year, setYear] = useState('All');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Invoice | null>(null);
  const [exporting, setExporting] = useState(false);
  const pages = useRef(new Map<string, Page>());
  const summaries = useRef(new Map<string, Summary>());
  const key = `${year}|${q}`;
  const keyRef = useRef(key);
  keyRef.current = key;
  const {toast, toastNode} = useToast();

  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const listUrl = (offset: number, limit = PAGE) => {
    const p = new URLSearchParams({offset: String(offset), limit: String(limit)});
    if (year !== 'All') p.set('year', year);
    if (q) p.set('q', q);
    return `/api/invoices?${p}`;
  };

  // Totals for the chosen year
  const loadSummary = useCallback(async (y: string, fresh = false) => {
    if (!fresh && summaries.current.has(y)) return setSummary(summaries.current.get(y)!);
    try {
      const s = await api<Summary>(`/api/invoices/summary${y === 'All' ? '' : `?year=${y}`}`);
      summaries.current.set(y, s);
      if (keyRef.current.startsWith(`${y}|`)) setSummary(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load totals');
    }
  }, []);
  useEffect(() => {
    loadSummary(year);
  }, [year, loadSummary]);

  // First page for the year and search
  useEffect(() => {
    const cached = pages.current.get(key);
    if (cached) return setPage(cached);
    setPage(null);
    setError(null);
    const k = key;
    api<ListReply>(listUrl(0))
      .then(r => {
        const p = {items: r.data, total: r.total, next: r.next};
        pages.current.set(k, p);
        if (keyRef.current === k) setPage(p);
      })
      .catch(e => keyRef.current === k && setError(e instanceof Error ? e.message : 'Could not load invoices'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const loadMore = useCallback(async () => {
    if (!page || page.next == null || loadingMore) return;
    const k = key;
    setLoadingMore(true);
    try {
      const r = await api<ListReply>(listUrl(page.next));
      const p = {items: [...page.items, ...r.data.filter(x => !page.items.some(y => y._id === x._id))], total: r.total, next: r.next};
      pages.current.set(k, p);
      if (keyRef.current === k) setPage(p);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load more', true);
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, loadingMore, key]);

  // Load the next page when the end of the list comes into view
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !page || page.next == null) return;
    const io = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && loadMore(), {rootMargin: '600px'});
    io.observe(el);
    return () => io.disconnect();
  }, [page, loadMore]);

  /** After an add, edit or delete: patch what's on screen, forget other cached lists, refresh the totals. */
  const changed = (apply: (items: Invoice[]) => Invoice[], countDelta = 0) => {
    const current = pages.current.get(key);
    pages.current.clear();
    summaries.current.clear();
    if (current) {
      const p = {...current, items: apply(current.items), total: current.total + countDelta};
      pages.current.set(key, p);
      setPage(p);
    }
    loadSummary(year, true);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows: Invoice[] = [];
      for (let offset: number | null = 0; offset != null; ) {
        const r: ListReply = await api<ListReply>(listUrl(offset, 100));
        rows.push(...r.data);
        offset = r.next;
      }
      const head = ['Date', 'Vendor', 'Category', 'Description', 'Amount', 'Tax', 'Currency', 'Status', 'Due date', 'GST/HST number', 'Google Drive'];
      const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = rows.map(r =>
        [r.date?.slice(0, 10), r.vendorName, r.category, r.description, r.amount, r.tax, r.currency, r.status, r.dueDate?.slice(0, 10), r.gstNumber, r.drive?.webViewLink].map(cell).join(','),
      );
      const blob = new Blob([[head.join(','), ...lines].join('\n')], {type: 'text/csv;charset=utf-8'});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `invoices-${year === 'All' ? 'all' : year}${q ? '-search' : ''}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not export', true);
    } finally {
      setExporting(false);
    }
  };

  const years = summary?.years ?? [];
  return (
    <div className="min-h-[100svh] bg-[#f3f5f8] font-sans text-slate-700">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#f3f5f8]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link aria-label="Home" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900" href="/">
            <Home size={18} />
          </Link>
          <h1 className="text-[17px] font-semibold text-slate-900">Invoices</h1>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className={`${ghostBtn} hidden px-3 py-2 sm:inline-flex`} onClick={exportCsv} disabled={exporting || !page?.total}>
              {exporting ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />} Export
            </button>
            <button type="button" className={`${primaryBtn} px-3 py-2`} onClick={() => setAdding(true)}>
              <Plus size={17} /> Add invoice
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8">
        <nav aria-label="Year" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <YearChip label="All time" active={year === 'All'} onClick={() => setYear('All')} />
          {years.map(y => (
            <YearChip key={y.year} label={y.year} count={y.count} active={year === y.year} onClick={() => setYear(y.year)} />
          ))}
        </nav>

        <SummaryCards summary={summary} year={year} />

        <section className={`${card} mt-4 overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <Search size={16} className="shrink-0 text-slate-400" />
            <input
              aria-label="Search invoices"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
              placeholder="Search vendor, category or description"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" aria-label="Clear search" className="rounded-full p-1 text-slate-400 hover:text-slate-700" onClick={() => setQuery('')}>
                <X size={15} />
              </button>
            )}
            {page && <span className="shrink-0 text-[12.5px] tabular-nums text-slate-400">{page.total}</span>}
          </div>

          {error && <p className="px-4 py-6 text-center text-[13.5px] text-[#b4233b]">{error}</p>}
          {!page && !error && <ListSkeleton />}
          {page && page.items.length === 0 && (
            <div className="px-6 py-14 text-center">
              <p className="text-[15px] font-semibold text-slate-900">{q ? 'Nothing matches' : 'No invoices yet'}</p>
              <p className="mx-auto mt-1 max-w-xs text-[13px] text-slate-500">
                {q ? 'Try another word.' : 'Snap a bill and Gemini fills in the details.'}
              </p>
            </div>
          )}
          {page && page.items.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {page.items.map(inv => (
                <Row key={inv._id} inv={inv} onOpen={() => setOpen(inv)} />
              ))}
            </ul>
          )}
          {page && page.next != null && (
            <div ref={sentinel} className="flex justify-center border-t border-slate-100 py-3">
              <button type="button" className="inline-flex items-center gap-2 text-[13px] font-medium text-indigo-600" onClick={loadMore} disabled={loadingMore}>
                {loadingMore && <Loader2 className="animate-spin" size={14} />} Show more ({page.total - page.items.length} left)
              </button>
            </div>
          )}
        </section>
      </main>

      <AddInvoice
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={inv => {
          changed(items => [inv, ...items], 1);
          toast(inv.drive ? 'Invoice saved. The picture is in Google Drive.' : 'Invoice saved.');
        }}
      />
      <InvoiceDetail
        invoice={open}
        onClose={() => setOpen(null)}
        onChanged={inv => changed(items => items.map(x => (x._id === inv._id ? inv : x)))}
        onDeleted={id => {
          changed(items => items.filter(x => x._id !== id), -1);
          toast('Invoice deleted.');
        }}
      />
      {toastNode}
    </div>
  );
}

function YearChip({label, count, active, onClick}: {label: string; count?: number; active: boolean; onClick: () => void}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
        active ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
      }`}>
      {label}
      {count != null && <span className={`ml-1.5 tabular-nums ${active ? 'text-white/60' : 'text-slate-400'}`}>{count}</span>}
    </button>
  );
}

const STATUS_STYLE: Record<InvoiceStatus, string> = {
  Paid: 'bg-[#0a8754]/10 text-[#0a8754]',
  Pending: 'bg-amber-100 text-amber-800',
  Overdue: 'bg-[#d1344b]/10 text-[#d1344b]',
};

function SummaryCards({summary, year}: {summary: Summary | null; year: string}) {
  if (!summary) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map(i => (
          <div key={i} className={`${card} h-[6.5rem] animate-pulse bg-white/60 sm:h-[7.5rem] ${i === 2 ? 'col-span-2 sm:col-span-1' : ''}`} />
        ))}
      </div>
    );
  }
  const top = summary.categories.slice(0, 4);
  const max = Math.max(1, ...top.map(c => c.amount));
  const label = year === 'All' ? 'all time' : year;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className={`${card} p-4`}>
        <p className="text-[12.5px] text-slate-500">Spent, {label}</p>
        <p className="mt-1 text-[21px] font-semibold tracking-tight tabular-nums text-slate-900 sm:text-[26px]">{money(summary.total.amount)}</p>
        <p className="mt-1 text-[12.5px] text-slate-500">
          <span className="tabular-nums">{money(summary.total.tax)}</span> of it tax
        </p>
      </div>
      <div className={`${card} p-4`}>
        <p className="text-[12.5px] text-slate-500">Invoices</p>
        <p className="mt-1 text-[21px] font-semibold tracking-tight tabular-nums text-slate-900 sm:text-[26px]">{summary.total.count}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(['Pending', 'Overdue', 'Paid'] as InvoiceStatus[]).map(s =>
            summary.statuses[s] ? (
              <span key={s} className={`rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold ${STATUS_STYLE[s]}`}>
                {summary.statuses[s]} {s.toLowerCase()}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <div className={`${card} col-span-2 p-4 sm:col-span-1`}>
        <p className="text-[12.5px] text-slate-500">Biggest categories</p>
        {top.length === 0 ? (
          <p className="mt-3 text-[13px] text-slate-400">None yet</p>
        ) : (
          <ul className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-1">
            {top.map(c => (
              <li key={c.category} className="text-[12.5px]">
                <div className="flex justify-between gap-2">
                  <span className="truncate text-slate-700">{c.category}</span>
                  <span className="tabular-nums text-slate-500">{money(c.amount)}</span>
                </div>
                <div className="mt-0.5 h-1.5 rounded-full bg-slate-100">
                  <div className="h-1.5 rounded-full bg-indigo-500" style={{width: `${Math.max(4, (c.amount / max) * 100)}%`}} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Row({inv, onOpen}: {inv: Invoice; onOpen: () => void}) {
  const [broken, setBroken] = useState(false);
  const when = inv.date ?? inv.createdAt;
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
        {inv.hasThumb && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(inv)} alt="" loading="lazy" decoding="async" width={44} height={44} onError={() => setBroken(true)} className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover" />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
            <Receipt size={18} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium text-slate-900">{inv.vendorName || 'Unknown vendor'}</span>
          <span className="block truncate text-[12.5px] text-slate-500">
            {[shortDate(when), inv.category, inv.description].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-[14.5px] font-semibold tabular-nums text-slate-900">{money(inv.amount, inv.currency)}</span>
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[inv.status] ?? STATUS_STYLE.Pending}`}>{inv.status}</span>
        </span>
      </button>
    </li>
  );
}

function ListSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-slate-100">
      {Array.from({length: 6}, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3">
          <span className="h-11 w-11 animate-pulse rounded-lg bg-slate-100" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-1/3 animate-pulse rounded bg-slate-100" />
            <span className="block h-2.5 w-1/2 animate-pulse rounded bg-slate-100" />
          </span>
          <span className="h-3 w-16 animate-pulse rounded bg-slate-100" />
        </li>
      ))}
    </ul>
  );
}
