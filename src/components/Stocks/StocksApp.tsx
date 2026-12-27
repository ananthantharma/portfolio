/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, BellRing, ChevronsUp, Download, Eye, EyeOff, GripVertical, Home, Pencil, Plus, RefreshCw, SlidersHorizontal, Trash2, X} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {type ComponentProps, useCallback, useEffect, useMemo, useState} from 'react';

import type {Closes, Currency, Position, Quote, Range, Txn} from '@/lib/stocks/calc';
import {currencyOf, fxFactor, money, num, pct, portfolioHistory, position, RANGES, rangeStart, scalePosition, totals} from '@/lib/stocks/calc';
import type {FhRecommendation} from '@/lib/stocks/finnhub';
import type {Alert, OverviewItem, PriceMode, RefreshResult} from '@/lib/stocks/store';

import {AddStockSheet, TxnSheet} from './Forms';
import type {ChartPoint, default as PriceChartComponent} from './PriceChart';
import {buyShare, consensus, RatingMix} from './Ratings';
import {SourceInfo, SourceSheet} from './SourceSheet';
import {ago, api, card, Change, ghostBtn, Logo, primaryBtn, Segmented, shortDate, tone, useToast, useWide} from './ui';

// The charting library is large and the charts start hidden: load it when one is shown
const LazyPriceChart = dynamic(() => import('./PriceChart'), {ssr: false});
/** The chart, with its space kept while the charting library loads, so the page doesn't jump */
function PriceChart(props: ComponentProps<typeof PriceChartComponent>) {
  return (
    <div style={{minHeight: props.height ?? 220}}>
      <LazyPriceChart {...props} />
    </div>
  );
}
const AllocationPie = dynamic(() => import('./AllocationPie'), {ssr: false});

interface Overview {
  items: OverviewItem[];
  transactions: Txn[];
  closes: Closes;
  lastRefresh: RefreshResult | null;
  market: {isOpen: boolean; session: string | null; holiday: string | null; checkedAt: string} | null;
  configured: boolean;
  source: SourceInfo;
  fx: {usdcad: number; at: string} | null;
}

type Tab = 'holdings' | 'activity' | 'allocation';
const TREND_RANGES = ['1M', '3M', '6M', 'YTD', '1Y'] as const;
type TrendRange = (typeof TREND_RANGES)[number];
const PIE = ['#4f46e5', '#0a8754', '#e08a1e', '#d1344b', '#0891b2', '#8b5cf6', '#ca8a04', '#16a34a', '#db2777', '#64748b', '#2563eb', '#c2410c'];
const MODE_LABEL: Record<PriceMode, string> = {auto: 'automatic', finnhub: 'Finnhub only', tiingo: 'Tiingo only', twelvedata: 'Twelve Data only'};

/** Split-adjusted closes since `start`, ending with the latest price */
function trendFor(closes: Closes[string] | undefined, quote: Quote | null, start: string | null): ChartPoint[] {
  const pts = (closes ?? []).filter(([d]) => !start || d >= start).map(r => ({x: Date.parse(`${r[0]}T21:00:00Z`), y: r[2] ?? r[1]}));
  if (quote?.c) {
    const x = quote.t ? quote.t * 1000 : Date.now();
    if (!pts.length || x > pts[pts.length - 1].x) pts.push({x, y: quote.c});
  }
  return pts;
}

const changeOf = (pts: ChartPoint[]) => (pts.length > 1 && pts[0].y ? ((pts[pts.length - 1].y - pts[0].y) / pts[0].y) * 100 : null);

function MarketPill({market}: {market: Overview['market']}) {
  if (!market) return null;
  const open = market.isOpen;
  const text = open ? (market.session === 'regular' ? 'Market open' : market.session === 'pre-market' ? 'Pre-market' : 'After hours') : market.holiday ? `Closed: ${market.holiday}` : 'Market closed';
  const short = open ? (market.session === 'regular' ? 'Open' : market.session === 'pre-market' ? 'Pre' : 'After') : 'Closed';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-600" title={text}>
      <span className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-[#0a8754]' : 'bg-slate-400'}`} />
      <span className="hidden sm:inline">{text}</span>
      <span className="sm:hidden">{short}</span>
    </span>
  );
}

export default function StocksApp() {
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // The portfolio (values, holdings, trades) stays hidden until asked for, every visit
  const [showPortfolio, setShowPortfolio] = useState(false);
  const [tab, setTab] = useState<Tab>('holdings');
  const [range, setRange] = useState<Range>('3M');
  const [trendRange, setTrendRange] = useState<TrendRange>('3M');
  const [account, setAccount] = useState('All');
  const [show, setShow] = useState<'day' | 'total'>('day');
  const [sort, setSort] = useState<'mine' | 'az' | 'change' | 'trend' | 'rating' | 'price'>('mine');
  // Arranging the watchlist: the working order, saved on "Done"
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [adding, setAdding] = useState(false);
  const [txnOpen, setTxnOpen] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  // Currency for portfolio totals and charts; each stock still shows its own currency
  const [display, setDisplay] = useState<Currency>('CAD');
  const wide = useWide();
  useEffect(() => {
    const saved = localStorage.getItem('stocks-currency');
    if (saved === 'USD' || saved === 'CAD') setDisplay(saved);
    const r = localStorage.getItem('stocks-trend-range');
    if (r && (TREND_RANGES as readonly string[]).includes(r)) setTrendRange(r as TrendRange);
  }, []);
  const chooseDisplay = (c: Currency) => {
    setDisplay(c);
    localStorage.setItem('stocks-currency', c);
  };
  const chooseTrend = (r: TrendRange) => {
    setTrendRange(r);
    localStorage.setItem('stocks-trend-range', r);
  };
  const {toast, toastNode} = useToast();

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>('/api/stocks'));
      setLoadError('');
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  const refresh = useCallback(
    async (auto = false) => {
      setRefreshing(true);
      try {
        const r = await api<{result?: RefreshResult; skipped?: boolean}>('/api/stocks/refresh', {method: 'POST', json: {auto}});
        if (!r.skipped) {
          await load();
          if (!auto && r.result) toast(r.result.message, !r.result.ok && !r.result.updated);
        }
      } catch (e) {
        if (!auto) toast((e as Error).message, true);
      } finally {
        setRefreshing(false);
      }
    },
    [load, toast],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Prices older than 3 hours (e.g. the schedule hasn't run yet): update in the background
  const [autoTried, setAutoTried] = useState(false);
  useEffect(() => {
    if (!data || autoTried) return;
    setAutoTried(true);
    const age = data.lastRefresh ? Date.now() - Date.parse(data.lastRefresh.at) : Infinity;
    if (age > 3 * 3600e3) refresh(true);
  }, [data, autoTried, refresh]);

  const accounts = useMemo(() => Array.from(new Set((data?.transactions ?? []).map(t => t.account).filter(Boolean))).sort(), [data]);
  const txns = useMemo(() => (data?.transactions ?? []).filter(t => account === 'All' || t.account === account), [data, account]);

  const rate = data?.fx?.usdcad ?? 0;
  const trendStart = rangeStart(trendRange);
  const rows = useMemo(() => {
    if (!data) return [];
    return data.items.map(item => {
      const p = position(txns.filter(t => t.symbol === item.symbol), item.quote);
      const cur = currencyOf(item.symbol);
      const trend = trendFor(data.closes[item.symbol], item.quote, trendStart);
      // `pos` is in the stock's own currency; `disp` in the currency chosen for totals
      return {item, cur, pos: p, disp: scalePosition(p, fxFactor(cur, display, rate)), trend, trendChange: changeOf(trend)};
    });
  }, [data, txns, display, rate, trendStart]);

  const holdings = useMemo(() => rows.filter(r => r.pos.shares > 0), [rows]);
  const mixed = useMemo(() => new Set(rows.map(r => r.cur)).size > 1 || rows.some(r => r.cur !== display), [rows, display]);
  const sum = useMemo(() => totals(rows.map(r => r.disp)), [rows]);
  const history = useMemo(() => {
    if (!data || !showPortfolio) return [];
    // Converted at today's rate throughout
    const conv = (sym: string) => fxFactor(currencyOf(sym), display, rate);
    const convTxns = txns.map(t => (conv(t.symbol) === 1 || t.type === 'split' ? t : {...t, price: t.price * conv(t.symbol), fees: t.fees * conv(t.symbol)}));
    const convCloses: Closes = {};
    for (const [sym, list] of Object.entries(data.closes)) {
      const f = conv(sym);
      convCloses[sym] = f === 1 ? list : list.map(([d, c]) => [d, c * f] as [string, number]);
    }
    const h = portfolioHistory(convTxns, convCloses);
    const start = rangeStart(range);
    const pts = h.filter(p => !start || p.date >= start).map(p => ({x: Date.parse(`${p.date}T21:00:00Z`), y: p.value, y2: p.cost}));
    if (sum.value > 0) pts.push({x: Date.now(), y: sum.value, y2: sum.cost});
    return pts;
  }, [data, txns, range, sum, display, rate, showPortfolio]);

  const triggered = useMemo(
    () => (data?.items ?? []).flatMap(i => i.alerts.filter(a => a.triggeredAt && !a.seen).map(a => ({...a, symbol: i.symbol}))),
    [data],
  );

  const watchRows = useMemo(() => {
    const list = rows.filter(r => r.item.addedAt !== new Date(0).toISOString() || r.pos.shares > 0);
    const s = [...list];
    if (sort === 'az') s.sort((a, b) => a.item.symbol.localeCompare(b.item.symbol));
    else if (sort === 'change') s.sort((a, b) => (b.item.quote?.dp ?? -999) - (a.item.quote?.dp ?? -999));
    else if (sort === 'trend') s.sort((a, b) => (b.trendChange ?? -999) - (a.trendChange ?? -999));
    else if (sort === 'rating') s.sort((a, b) => (buyShare(b.item.rating) ?? -1) - (buyShare(a.item.rating) ?? -1));
    else if (sort === 'price') s.sort((a, b) => (b.item.quote?.c ?? 0) - (a.item.quote?.c ?? 0));
    else s.sort((a, b) => (a.item.order ?? 1e9) - (b.item.order ?? 1e9) || a.item.addedAt.localeCompare(b.item.addedAt));
    return s;
  }, [rows, sort]);

  const dismissAlert = async (a: Alert & {symbol: string}) => {
    setData(d => d && {...d, items: d.items.map(i => (i.symbol === a.symbol ? {...i, alerts: i.alerts.map(x => (x.id === a.id ? {...x, seen: true} : x))} : i))});
    await api('/api/stocks/alerts', {method: 'PATCH', json: {symbol: a.symbol, id: a.id, action: 'seen'}}).catch(() => undefined);
  };

  const startArranging = () => {
    setSort('mine');
    const mine = [...rows.filter(r => r.item.addedAt !== new Date(0).toISOString() || r.pos.shares > 0)].sort(
      (a, b) => (a.item.order ?? 1e9) - (b.item.order ?? 1e9) || a.item.addedAt.localeCompare(b.item.addedAt),
    );
    setDraft(mine.map(r => r.item.symbol));
  };
  /** Moves `symbol` to position `to` in the working order */
  const moveTo = (symbol: string, to: number) =>
    setDraft(list => {
      if (!list) return list;
      const from = list.indexOf(symbol);
      const target = Math.max(0, Math.min(list.length - 1, to));
      if (from < 0 || from === target) return list;
      const next = [...list];
      next.splice(from, 1);
      next.splice(target, 0, symbol);
      return next;
    });
  const saveArrangement = async () => {
    if (!draft) return;
    setSavingOrder(true);
    try {
      await api('/api/stocks/order', {method: 'PUT', json: {symbols: draft}});
      const pos = new Map(draft.map((sym, i) => [sym, i]));
      setData(d => d && {...d, items: d.items.map(i => (pos.has(i.symbol) ? {...i, order: pos.get(i.symbol)!} : i))});
      setDraft(null);
      toast('Order saved');
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSavingOrder(false);
    }
  };

  const deleteTxn = async (t: Txn) => {
    if (!confirm(`Delete this ${t.type} of ${t.symbol} on ${shortDate(t.date)}?`)) return;
    try {
      await api(`/api/stocks/transactions/${t.id}`, {method: 'DELETE'});
      toast('Trade deleted');
      load();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const exportCsv = () => {
    const head = ['Date', 'Symbol', 'Type', 'Shares', 'Price', 'Fees', 'Account', 'Note'];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const body = [...(data?.transactions ?? [])].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.symbol, t.type, t.quantity, t.price, t.fees, t.account, t.notes].map(esc).join(','));
    const blob = new Blob([[head.join(','), ...body].join('\n')], {type: 'text/csv'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stock-trades-${new Date().toLocaleDateString('en-CA')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (loadError && !data) {
    return (
      <Shell>
        <div className={`${card} p-6 text-center`}>
          <p className="text-slate-900">{loadError}</p>
          <button className={`${primaryBtn} mt-4`} onClick={load} type="button">
            Try again
          </button>
        </div>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({length: 6}, (_, i) => (
            <div key={i} className={`${card} h-[220px] animate-pulse`} />
          ))}
        </div>
      </Shell>
    );
  }

  const followed = new Set(data.items.map(i => i.symbol));
  const last = data.lastRefresh;
  const openTrade = () => (setEditing(null), setTxnOpen(true));

  return (
    <Shell
      actions={
        <>
          <MarketPill market={data.market} />
          <button
            aria-label="Price source"
            className="rounded-full border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            onClick={() => setSourceOpen(true)}
            title={`Price source: ${MODE_LABEL[data.source.mode] ?? data.source.mode}`}
            type="button">
            <SlidersHorizontal size={14} />
          </button>
          <button
            aria-label="Update prices now"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            disabled={refreshing}
            onClick={() => refresh(false)}
            title={last ? `Last update ${new Date(last.at).toLocaleString()}` : 'Never updated'}
            type="button">
            <RefreshCw className={refreshing ? 'animate-spin' : ''} size={14} />
            <span className="hidden sm:inline">{refreshing ? 'Updating…' : `Updated ${ago(last?.at)}`}</span>
            <span className="sm:hidden">{refreshing ? '…' : ago(last?.at)}</span>
          </button>
        </>
      }>
      {!data.configured && (
        <div className="mb-4 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13.5px] text-amber-900">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-500" size={18} />
          <p>US prices aren’t connected. Add FINNHUB_API_KEY, TIINGO_API_KEY or TWELVEDATA_API_KEY in Vercel → Settings → Environment Variables and redeploy, or pick a connected source under Price source. Canadian stocks work without a key.</p>
        </div>
      )}
      {last && !last.ok && last.failed.length > 0 && (
        <p className="mb-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[12.5px] text-slate-500">
          Last update: {last.message} Not updated: {last.failed.map(f => f.symbol).join(', ')}.
        </p>
      )}

      {triggered.length > 0 && (
        <ul className="mb-4 space-y-2">
          {triggered.map(a => (
            <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3">
              <BellRing className="shrink-0 text-indigo-600" size={18} />
              <Link className="min-w-0 flex-1 text-[13.5px] text-slate-900" href={`/stocks/${a.symbol}`}>
                <span className="font-semibold">{a.symbol}</span> {a.direction === 'above' ? 'rose above' : 'fell below'} {money(a.price, {currency: currencyOf(a.symbol)})}
                <span className="text-slate-500">
                  {' '}
                  ({money(a.triggeredPrice ?? 0, {currency: currencyOf(a.symbol)})}, {ago(a.triggeredAt)})
                </span>
              </Link>
              <button aria-label="Dismiss alert" className="rounded-full p-1 text-slate-500 hover:bg-white hover:text-slate-900" onClick={() => dismissAlert(a)} type="button">
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!showPortfolio ? (
        /* ─── Watchlist (the first page) ─── */
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">Watchlist</h2>
              <p className="text-[13px] text-slate-500">
                {watchRows.length} {watchRows.length === 1 ? 'stock' : 'stocks'}, change over the past {trendRange === 'YTD' ? 'year to date' : trendRange}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button className={`${ghostBtn} hidden py-2 sm:inline-flex`} onClick={() => setAdding(true)} type="button">
                <Plus size={16} /> Add stock
              </button>
              <button className={`${ghostBtn} py-2`} onClick={() => (setDraft(null), setShowPortfolio(true))} type="button">
                <Eye size={16} /> Show portfolio
              </button>
            </div>
          </div>

          {draft ? (
            <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3">
              <p className="text-[13.5px] text-indigo-900">
                <span className="font-semibold">Arrange your watchlist.</span> <span className="hidden lg:inline">Drag a card to its new place, or use</span>
                <span className="lg:hidden">Use</span> the arrows.
              </p>
              <div className="flex gap-2">
                <button className={`${ghostBtn} bg-white py-2`} disabled={savingOrder} onClick={() => setDraft(null)} type="button">
                  Cancel
                </button>
                <button className={`${primaryBtn} py-2`} disabled={savingOrder} onClick={saveArrangement} type="button">
                  {savingOrder ? 'Saving…' : 'Done'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="w-full sm:w-[22rem]">
                <Segmented label="Change over" onChange={chooseTrend} options={TREND_RANGES} size="sm" value={trendRange} />
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-[12.5px] text-slate-500">
                  Sort
                  <select className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[13px] text-slate-700" onChange={e => setSort(e.target.value as typeof sort)} value={sort}>
                    <option value="mine">My order</option>
                    <option value="az">A–Z</option>
                    <option value="change">Today’s change</option>
                    <option value="trend">Change over {trendRange}</option>
                    <option value="rating">Most analyst buys</option>
                    <option value="price">Price</option>
                  </select>
                </label>
                {watchRows.length > 1 && (
                  <button className={`${ghostBtn} px-3 py-1.5 text-[13px]`} onClick={startArranging} type="button">
                    <ArrowUpDown size={14} /> Arrange
                  </button>
                )}
              </div>
            </div>
          )}

          {watchRows.length === 0 ? (
            <div className={card}>
              <Empty
                action={
                  <button className={primaryBtn} onClick={() => setAdding(true)} type="button">
                    <Plus size={16} /> Add a stock
                  </button>
                }
                text="Search for a ticker or company to start following it."
                title="Your watchlist is empty"
              />
            </div>
          ) : (
            (() => {
              const bySym = new Map(watchRows.map(r => [r.item.symbol, r]));
              const shown = draft ? draft.map(sym => bySym.get(sym)).filter((r): r is (typeof watchRows)[number] => !!r) : watchRows;
              const arrange = (sym: string, i: number) =>
                draft
                  ? {
                      index: i,
                      count: shown.length,
                      onMove: (to: number) => moveTo(sym, to),
                      dragging: dragging === sym,
                      onDragStart: () => setDragging(sym),
                      onDragEnter: () => dragging && dragging !== sym && moveTo(dragging, i),
                      onDragEnd: () => setDragging(null),
                    }
                  : undefined;
              return wide ? (
                <div className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-6">
                  <ul className="grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(22rem,1fr))]">
                    {shown.map((r, i) => (
                      <WatchCard key={r.item.symbol} arrange={arrange(r.item.symbol, i)} change={r.trendChange} item={r.item} points={r.trend} range={trendRange} />
                    ))}
                  </ul>
                  <Movers range={trendRange} rows={watchRows.map(r => ({symbol: r.item.symbol, change: r.trendChange}))} />
                </div>
              ) : (
                <ul className={`${card} divide-y divide-slate-100 overflow-hidden`}>
                  {shown.map((r, i) => (
                    <WatchRow key={r.item.symbol} arrange={arrange(r.item.symbol, i)} change={r.trendChange} item={r.item} range={trendRange} />
                  ))}
                </ul>
              );
            })()
          )}
        </>
      ) : (
        /* ─── Portfolio (only after "Show portfolio") ─── */
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">Portfolio</h2>
              <p className="text-[13px] text-slate-500">Hidden again when you leave this page.</p>
            </div>
            <div className="flex items-center gap-2">
              <button className={`${ghostBtn} hidden py-2 sm:inline-flex`} onClick={openTrade} type="button">
                <Plus size={16} /> Add trade
              </button>
              <button className={`${ghostBtn} py-2`} onClick={() => setShowPortfolio(false)} type="button">
                <EyeOff size={16} /> Hide portfolio
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
            <section className={`${card} min-w-0 p-5 sm:p-6 lg:sticky lg:top-20`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] text-slate-500">{account === 'All' ? 'Portfolio value' : `${account} value`}</p>
                  <p className="mt-1 text-[clamp(2rem,8vw,2.6rem)] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{money(sum.value, {currency: display})}</p>
                  <p className="mt-2 text-[14px]">
                    <Change value={sum.dayChange}>{money(sum.dayChange, {sign: true, currency: display})}</Change> <Change value={sum.dayChangePct} /> <span className="text-slate-500">today</span>
                  </p>
                </div>
                <div className="w-[7.5rem] shrink-0">
                  <Segmented label="Show totals in" onChange={chooseDisplay} options={['CAD', 'USD'] as const} size="sm" value={display} />
                </div>
              </div>
              <div className="mt-4">
                <PriceChart axes={wide} currency={display} height={wide ? 260 : 190} label="Value" label2="Invested" points={history} />
              </div>
              <div className="mt-3">
                <Segmented label="Chart range" onChange={setRange} options={RANGES} size="sm" value={range} />
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-4 text-[13px] sm:grid-cols-3">
                <Stat label="Unrealised gain" value={<Change value={sum.gain}>{`${money(sum.gain, {sign: true, currency: display})} (${pct(sum.gainPct)})`}</Change>} />
                <Stat label="Invested" value={money(sum.cost, {currency: display})} />
                <Stat label="Realised gain" value={<Change value={sum.realized}>{money(sum.realized, {sign: true, currency: display})}</Change>} />
                <Stat label="Dividends" value={money(sum.dividends, {currency: display})} />
                <Stat label="Total return" value={<Change value={sum.totalReturn}>{money(sum.totalReturn, {sign: true, currency: display})}</Change>} />
                <Stat label="Holdings" value={String(holdings.length)} />
              </dl>
              {mixed && (
                <p className="mt-3 text-[11.5px] text-slate-500">
                  {rate ? `Totals in ${display === 'CAD' ? 'Canadian' : 'US'} dollars at US$1 = C$${rate.toFixed(4)}, also used for past values.` : 'Exchange rate not loaded yet, so amounts are added without converting.'}
                </p>
              )}
              {accounts.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {['All', ...accounts].map(a => (
                    <button
                      key={a}
                      className={`rounded-full border px-3 py-1 text-[12.5px] font-medium ${a === account ? 'border-indigo-300 bg-indigo-50 text-indigo-900' : 'border-slate-200 text-slate-500 hover:text-slate-900'}`}
                      onClick={() => setAccount(a)}
                      type="button">
                      {a === 'All' ? 'All accounts' : a}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className={`${card} min-w-0 overflow-hidden`}>
              <div className="border-b border-slate-100 p-3">
                <Segmented
                  label="View"
                  onChange={setTab}
                  options={[
                    {value: 'holdings', label: 'Holdings'},
                    {value: 'activity', label: 'Activity'},
                    {value: 'allocation', label: 'Allocation'},
                  ]}
                  value={tab}
                />
              </div>

              {tab === 'holdings' && (
                <div>
                  {holdings.length === 0 ? (
                    <Empty
                      action={
                        <button className={primaryBtn} onClick={openTrade} type="button">
                          <Plus size={16} /> Add a trade
                        </button>
                      }
                      text="Record what you bought (shares, price and date) to see value, gains and history here."
                      title="No holdings yet"
                    />
                  ) : (
                    <>
                      <div className="flex items-center justify-between px-4 pb-1 pt-3">
                        <p className="text-[12px] text-slate-500">
                          {holdings.length} {holdings.length === 1 ? 'stock' : 'stocks'}
                        </p>
                        <Segmented
                          label="Show change"
                          onChange={setShow}
                          options={[
                            {value: 'day', label: 'Today'},
                            {value: 'total', label: 'Total'},
                          ]}
                          size="sm"
                          value={show}
                        />
                      </div>
                      <ul>
                        {[...holdings]
                          .sort((a, b) => b.disp.value - a.disp.value)
                          .map(({item, pos, disp, cur}) => (
                            <HoldingRow currency={cur} item={item} key={item.symbol} pos={pos} share={sum.value ? (disp.value / sum.value) * 100 : 0} show={show} />
                          ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              {tab === 'activity' && (
                <div>
                  <div className="flex items-center justify-between px-4 pb-1 pt-3">
                    <p className="text-[12px] text-slate-500">{txns.length} trades</p>
                    <div className="flex gap-3">
                      {data.transactions.length > 0 && (
                        <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900" onClick={exportCsv} type="button">
                          <Download size={14} /> Export CSV
                        </button>
                      )}
                      <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-indigo-700 hover:text-indigo-900" onClick={openTrade} type="button">
                        <Plus size={14} /> Add trade
                      </button>
                    </div>
                  </div>
                  {txns.length === 0 ? (
                    <Empty text="Buys, sells, dividends and splits you record appear here." title="No trades yet" />
                  ) : (
                    <ActivityList onDelete={deleteTxn} onEdit={t => (setEditing(t), setTxnOpen(true))} txns={txns} />
                  )}
                </div>
              )}

              {tab === 'allocation' && <Allocation currency={display} rows={holdings.map(r => ({item: r.item, pos: r.disp}))} total={sum.value} />}
            </section>
          </div>
        </>
      )}

      {/* Phone: floating add button */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 sm:hidden">
        {fabOpen && (
          <div className="mb-3 flex flex-col items-end gap-2">
            <button className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-semibold text-slate-900 shadow-xl" onClick={() => (setFabOpen(false), setAdding(true))} type="button">
              Add stock
            </button>
            <button className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-semibold text-slate-900 shadow-xl" onClick={() => (setFabOpen(false), openTrade())} type="button">
              Add trade
            </button>
          </div>
        )}
        <button
          aria-expanded={fabOpen}
          aria-label="Add"
          className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-[0_10px_30px_rgba(79,70,229,0.35)]"
          onClick={() => setFabOpen(o => !o)}
          type="button">
          <Plus className={`transition-transform ${fabOpen ? 'rotate-45' : ''}`} size={24} />
        </button>
      </div>

      <AddStockSheet
        following={followed}
        onAdded={s => {
          setAdding(false);
          toast(`${s} added`);
          setShowPortfolio(false);
          load();
        }}
        onClose={() => setAdding(false)}
        open={adding}
      />
      <TxnSheet
        accounts={accounts}
        editing={editing}
        onClose={() => setTxnOpen(false)}
        onSaved={msg => {
          setTxnOpen(false);
          toast(msg);
          load();
        }}
        open={txnOpen}
        symbols={data.items.map(i => i.symbol).sort()}
      />
      <SourceSheet
        info={data.source}
        last={last}
        onChanged={mode => {
          setData(d => (d ? {...d, source: {...d.source, mode}} : d));
          toast(`Prices: ${MODE_LABEL[mode] ?? mode}`);
          load();
        }}
        onClose={() => setSourceOpen(false)}
        open={sourceOpen}
      />
      {toastNode}
    </Shell>
  );
}

/* ─── Pieces ──────────────────────────────────────────────────────────── */

function Shell({children, actions}: {children: React.ReactNode; actions?: React.ReactNode}) {
  return (
    <div className="min-h-[100svh] bg-[#f3f5f8] font-sans text-slate-700">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#f3f5f8]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1720px] items-center gap-3 px-4 sm:px-6 lg:px-10">
          <Link aria-label="Home" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900" href="/">
            <Home size={18} />
          </Link>
          <h1 className="text-[17px] font-semibold text-slate-900">Stocks</h1>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </div>
      </header>
      <main className="mx-auto max-w-[1720px] px-4 pb-28 pt-5 sm:px-6 sm:pb-12 sm:pt-8 lg:px-10">{children}</main>
    </div>
  );
}

function Stat({label, value}: {label: string; value: React.ReactNode}) {
  return (
    <div>
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums text-slate-800">{value}</dd>
    </div>
  );
}

function Empty({title, text, action}: {title: string; text: string; action?: React.ReactNode}) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-[15px] font-semibold text-slate-900">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-[13px] text-slate-500">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface Arrange {
  index: number;
  count: number;
  onMove: (to: number) => void;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
}

/** Up, down and to-the-top buttons shown while arranging */
function MoveButtons({arrange, symbol}: {arrange: Arrange; symbol: string}) {
  const btn = 'rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30';
  return (
    <div className="flex shrink-0 gap-1">
      <button aria-label={`Move ${symbol} to the top`} className={btn} disabled={arrange.index === 0} onClick={() => arrange.onMove(0)} title="Move to the top" type="button">
        <ChevronsUp size={15} />
      </button>
      <button aria-label={`Move ${symbol} up`} className={btn} disabled={arrange.index === 0} onClick={() => arrange.onMove(arrange.index - 1)} title="Move up" type="button">
        <ArrowUp size={15} />
      </button>
      <button aria-label={`Move ${symbol} down`} className={btn} disabled={arrange.index === arrange.count - 1} onClick={() => arrange.onMove(arrange.index + 1)} title="Move down" type="button">
        <ArrowDown size={15} />
      </button>
    </div>
  );
}

/** Analyst consensus and the share of analysts in each category */
function AnalystBlock({rating, compact}: {rating: FhRecommendation | null; compact?: boolean}) {
  const c = rating ? consensus(rating) : null;
  if (!rating || !c) return <p className="text-[12px] text-slate-400">No analyst ratings</p>;
  return (
    <div>
      <p className={`flex items-baseline justify-between gap-2 ${compact ? 'mb-1.5 text-[12px]' : 'mb-2.5 text-[13px]'}`}>
        <span className="text-slate-500">
          Analysts <span className={`font-semibold ${c.color}`}>{c.label}</span>
        </span>
        <span className="tabular-nums text-slate-400">{c.total} analysts</span>
      </p>
      <RatingMix compact={compact} rec={rating} />
    </div>
  );
}

/** Desktop watchlist card: price, today's move, change over the range and analyst ratings */
function WatchCard({item, points, change, range, arrange}: {item: OverviewItem; points: ChartPoint[]; change: number | null; range: TrendRange; arrange?: Arrange}) {
  const currency = currencyOf(item.symbol);
  const active = item.alerts.filter(a => !a.triggeredAt).length;
  const ys = points.map(p => p.y);
  const body = (
    <>
      <div className="flex items-start gap-3.5">
        {arrange ? <GripVertical aria-hidden className="mt-2.5 shrink-0 cursor-grab text-slate-400" size={18} /> : null}
        <Logo size={42} src={item.logo} symbol={item.symbol} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[17px] font-semibold leading-tight text-slate-900">
            {item.symbol}
            {active > 0 && <BellRing aria-label={`${active} alert${active > 1 ? 's' : ''} set`} className="text-indigo-600" size={13} />}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-slate-500" title={item.name ?? undefined}>
            {item.name ?? '—'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[18px] font-semibold leading-tight tabular-nums text-slate-900">{item.quote ? money(item.quote.c, {currency}) : '—'}</p>
          <p className="mt-0.5 text-[13px]">
            <Change value={item.quote?.dp ?? null} /> <span className="text-slate-400">today</span>
          </p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5">
        <div>
          <dt className="text-[11.5px] text-slate-500">Change, {range === 'YTD' ? 'year to date' : `past ${range}`}</dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">{change == null ? <span className="text-slate-400">—</span> : <Change value={change} />}</dd>
        </div>
        <div className="text-right">
          <dt className="text-[11.5px] text-slate-500">Low – high, {range}</dt>
          <dd className="mt-0.5 text-[13.5px] tabular-nums text-slate-700">
            {ys.length > 1 ? `${money(Math.min(...ys), {currency})} – ${money(Math.max(...ys), {currency})}` : '—'}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex-1">
        <AnalystBlock rating={item.rating} />
      </div>
    </>
  );
  if (arrange) {
    return (
      <li
        className={`${card} flex min-w-0 cursor-grab select-none flex-col p-5 transition active:cursor-grabbing ${arrange.dragging ? 'opacity-40 ring-2 ring-indigo-400' : 'hover:border-indigo-300'}`}
        draggable
        onDragEnd={arrange.onDragEnd}
        onDragEnter={arrange.onDragEnter}
        onDragOver={e => e.preventDefault()}
        onDragStart={e => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.symbol);
          arrange.onDragStart();
        }}
        onDrop={e => e.preventDefault()}>
        {body}
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-[12px] tabular-nums text-slate-400">
            {arrange.index + 1} of {arrange.count}
          </span>
          <MoveButtons arrange={arrange} symbol={item.symbol} />
        </div>
      </li>
    );
  }
  return (
    <li className="flex min-w-0">
      <Link
        className={`${card} flex w-full flex-col p-5 transition hover:border-slate-300 hover:shadow-[0_6px_20px_rgba(15,23,42,0.07)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500`}
        href={`/stocks/${item.symbol}`}>
        {body}
      </Link>
    </li>
  );
}

/** Desktop: every watched stock ranked by its move over the chosen range */
function Movers({rows, range}: {rows: {symbol: string; change: number | null}[]; range: TrendRange}) {
  const list = rows.filter((r): r is {symbol: string; change: number} => r.change != null).sort((a, b) => b.change - a.change);
  const max = Math.max(1, ...list.map(r => Math.abs(r.change)));
  return (
    <aside className={`${card} sticky top-20 p-5`}>
      <h3 className="text-[15px] font-semibold text-slate-900">Biggest moves, {range}</h3>
      <p className="mt-0.5 text-[12px] text-slate-500">Best to worst over the range.</p>
      <ul className="mt-3 space-y-1">
        {list.map(r => (
          <li key={r.symbol}>
            <Link className="grid grid-cols-[5.6rem_minmax(0,1fr)_4rem] items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-slate-50" href={`/stocks/${r.symbol}`}>
              <span className="truncate font-semibold text-slate-800">{r.symbol}</span>
              <span className="relative h-2">
                <span className="absolute inset-y-0 left-1/2 w-px bg-slate-200" />
                <span
                  className="absolute inset-y-0 rounded-sm"
                  style={{
                    background: r.change >= 0 ? '#0a8754' : '#d1344b',
                    left: r.change >= 0 ? '50%' : `${50 - (Math.abs(r.change) / max) * 50}%`,
                    width: `${(Math.abs(r.change) / max) * 50}%`,
                  }}
                />
              </span>
              <span className={`text-right font-medium tabular-nums ${tone(r.change)}`}>{pct(r.change)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="mt-3 text-[12.5px] text-slate-500">Not enough price history yet.</p>}
    </aside>
  );
}

function HoldingRow({item, pos, show, share, currency}: {item: OverviewItem; pos: Position; show: 'day' | 'total'; share: number; currency: Currency}) {
  return (
    <li>
      <Link className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none" href={`/stocks/${item.symbol}`}>
        <Logo size={38} src={item.logo} symbol={item.symbol} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-slate-900">{item.symbol}</p>
          <p className="truncate text-[12.5px] text-slate-500">
            {num(pos.shares, 4)} sh · avg {money(pos.avgCost, {currency})} · {share.toFixed(1)}%
          </p>
        </div>
        <div className="text-right">
          <p className="text-[15px] font-semibold tabular-nums text-slate-900">{money(pos.value, {currency})}</p>
          {show === 'day' ? (
            <p className="text-[12.5px]">
              <Change value={pos.dayChange}>{money(pos.dayChange, {sign: true, currency})}</Change> <Change value={item.quote?.dp ?? 0} />
            </p>
          ) : (
            <p className="text-[12.5px]">
              <Change value={pos.gain}>{money(pos.gain, {sign: true, currency})}</Change> <Change value={pos.gainPct} />
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}

function WatchRow({item, change, range, arrange}: {item: OverviewItem; change: number | null; range: TrendRange; arrange?: Arrange}) {
  const active = item.alerts.filter(a => !a.triggeredAt).length;
  const body = (
    <>
      <div className="flex items-center gap-3">
        <Logo size={38} src={item.logo} symbol={item.symbol} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[15px] font-semibold text-slate-900">
            {item.symbol}
            {active > 0 && <BellRing aria-label={`${active} alert${active > 1 ? 's' : ''} set`} className="text-indigo-600" size={12} />}
          </p>
          <p className="truncate text-[12.5px] text-slate-500">
            {range} <Change value={change} />
          </p>
        </div>
        {arrange ? (
          <MoveButtons arrange={arrange} symbol={item.symbol} />
        ) : (
          <div className="w-[5.4rem] text-right">
            <p className="text-[15px] font-semibold tabular-nums text-slate-900">{item.quote ? money(item.quote.c, {currency: currencyOf(item.symbol)}) : '—'}</p>
            <div className="mt-0.5">
              <Change pill value={item.quote?.dp ?? null} />
            </div>
          </div>
        )}
      </div>
      {!arrange && (
        <div className="mt-2.5 pl-[3.125rem]">
          <AnalystBlock compact rating={item.rating} />
        </div>
      )}
    </>
  );
  if (arrange) return <li className="px-4 py-3">{body}</li>;
  return (
    <li>
      <Link className="block px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none" href={`/stocks/${item.symbol}`}>
        {body}
      </Link>
    </li>
  );
}

function ActivityList({txns, onEdit, onDelete}: {txns: Txn[]; onEdit: (t: Txn) => void; onDelete: (t: Txn) => void}) {
  const sorted = [...txns].sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map<string, Txn[]>();
  for (const t of sorted) {
    const key = new Date(`${t.date}T12:00:00`).toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const label = {buy: 'Bought', sell: 'Sold', dividend: 'Dividend', split: 'Split'};
  return (
    <div className="pb-2">
      {Array.from(groups).map(([month, list]) => (
        <div key={month}>
          <p className="px-4 pb-1 pt-4 text-[12px] font-medium text-slate-500">{month}</p>
          <ul>
            {list.map(t => {
              const currency = currencyOf(t.symbol);
              const amount = t.type === 'dividend' ? t.price - t.fees : t.type === 'split' ? 0 : t.quantity * t.price + (t.type === 'buy' ? t.fees : -t.fees);
              return (
                <li key={t.id} className="group flex items-center gap-3 px-4 py-2.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold ${
                      t.type === 'buy' ? 'bg-indigo-50 text-indigo-700' : t.type === 'sell' ? 'bg-amber-100 text-amber-800' : t.type === 'dividend' ? 'bg-[#0a8754]/10 text-[#0a8754]' : 'bg-slate-100 text-slate-600'
                    }`}>
                    {t.type === 'buy' ? 'B' : t.type === 'sell' ? 'S' : t.type === 'dividend' ? 'D' : '÷'}
                  </span>
                  <Link className="min-w-0 flex-1" href={`/stocks/${t.symbol}`}>
                    <p className="text-[14px] text-slate-900">
                      {label[t.type]} <span className="font-semibold">{t.symbol}</span>
                    </p>
                    <p className="truncate text-[12px] text-slate-500">
                      {shortDate(t.date)}
                      {t.type === 'buy' || t.type === 'sell' ? ` · ${num(t.quantity, 4)} @ ${money(t.price, {currency})}` : t.type === 'split' ? ` · ${t.quantity}-for-1` : ''}
                      {t.account ? ` · ${t.account}` : ''}
                      {t.notes ? ` · ${t.notes}` : ''}
                    </p>
                  </Link>
                  {t.type !== 'split' && <p className={`text-[14px] font-medium tabular-nums ${t.type === 'buy' ? 'text-slate-700' : tone(1)}`}>{t.type === 'buy' ? money(-amount, {currency}) : money(amount, {sign: true, currency})}</p>}
                  <div className="flex shrink-0 gap-0.5">
                    <button aria-label="Edit trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" onClick={() => onEdit(t)} type="button">
                      <Pencil size={14} />
                    </button>
                    <button aria-label="Delete trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#d1344b]/10 hover:text-[#d1344b]" onClick={() => onDelete(t)} type="button">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Allocation({rows, total, currency}: {rows: {item: OverviewItem; pos: Position}[]; total: number; currency: Currency}) {
  const [by, setBy] = useState<'stock' | 'industry'>('stock');
  if (!rows.length) return <Empty text="Add trades to see how your money is spread across stocks and industries." title="Nothing to show yet" />;
  const groups = new Map<string, number>();
  for (const r of rows) {
    const key = by === 'stock' ? r.item.symbol : r.item.industry || 'Other';
    groups.set(key, (groups.get(key) ?? 0) + r.pos.value);
  }
  const slices = Array.from(groups, ([name, value]) => ({name, value})).sort((a, b) => b.value - a.value);
  return (
    <div className="p-4">
      <Segmented
        label="Group by"
        onChange={setBy}
        options={[
          {value: 'stock', label: 'By stock'},
          {value: 'industry', label: 'By industry'},
        ]}
        size="sm"
        value={by}
      />
      <div className="relative mx-auto mt-4 h-52 w-52">
        <AllocationPie colors={PIE} slices={slices} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[12px] text-slate-500">Total</p>
          <p className="text-[17px] font-semibold tabular-nums text-slate-900">{money(total, {compact: true, currency})}</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2.5">
        {slices.map((s, i) => {
          const share = total ? (s.value / total) * 100 : 0;
          return (
            <li key={s.name}>
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full" style={{background: PIE[i % PIE.length]}} />
                  {s.name}
                </span>
                <span className="tabular-nums text-slate-500">
                  {money(s.value, {currency})} · <span className="text-slate-900">{share.toFixed(1)}%</span>
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-slate-100">
                <div className="h-1 rounded-full" style={{width: `${share}%`, background: PIE[i % PIE.length]}} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
