/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {AlertTriangle, BellRing, Download, Home, Pencil, Plus, RefreshCw, SlidersHorizontal, Trash2, X} from 'lucide-react';
import Link from 'next/link';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {Cell, Pie, PieChart, ResponsiveContainer} from 'recharts';

import type {Closes, Currency, Position, Quote, Range, Txn} from '@/lib/stocks/calc';
import {currencyOf, fxFactor, money, num, pct, portfolioHistory, position, RANGES, rangeStart, scalePosition, totals} from '@/lib/stocks/calc';
import type {Alert, OverviewItem, RefreshResult} from '@/lib/stocks/store';

import {AddStockSheet, TxnSheet} from './Forms';
import PriceChart from './PriceChart';
import {SourceInfo, SourceSheet} from './SourceSheet';
import {ago, api, card, Change, ghostBtn, Logo, primaryBtn, Segmented, shortDate, Spark, tone, useToast} from './ui';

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

type Tab = 'holdings' | 'watchlist' | 'activity' | 'allocation';
const PIE = ['#8b9cff', '#3ddc97', '#ffb86b', '#ff6b81', '#5fd4f4', '#c39bff', '#f4e46b', '#7ee0b8', '#ff9bd2', '#9fb4c8', '#6b8cff', '#e08a5f'];

/** Recent closes for a row's sparkline, ending with the latest price */
function sparkFor(closes: [string, number][] | undefined, quote: Quote | null) {
  const pts = (closes ?? []).slice(-30).map(([, c]) => c);
  if (quote?.c && (pts.length === 0 || pts[pts.length - 1] !== quote.c)) pts.push(quote.c);
  return pts;
}

function MarketPill({market}: {market: Overview['market']}) {
  if (!market) return null;
  const open = market.isOpen;
  const text = open ? (market.session === 'regular' ? 'Market open' : market.session === 'pre-market' ? 'Pre-market' : 'After hours') : market.holiday ? `Closed: ${market.holiday}` : 'Market closed';
  const short = open ? (market.session === 'regular' ? 'Open' : market.session === 'pre-market' ? 'Pre' : 'After') : 'Closed';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 px-2.5 py-1 text-[11.5px] font-medium text-slate-300" title={text}>
      <span className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-[#3ddc97]' : 'bg-slate-500'}`} />
      <span className="hidden sm:inline">{text}</span>
      <span className="sm:hidden">{short}</span>
    </span>
  );
}

export default function StocksApp() {
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('watchlist');
  const [range, setRange] = useState<Range>('3M');
  const [account, setAccount] = useState('All');
  const [show, setShow] = useState<'day' | 'total'>('day');
  const [sort, setSort] = useState<'mine' | 'az' | 'change' | 'price'>('mine');
  const [adding, setAdding] = useState(false);
  const [txnOpen, setTxnOpen] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  // Currency for portfolio totals and charts; each stock still shows its own currency
  const [display, setDisplay] = useState<Currency>('CAD');
  useEffect(() => {
    const saved = localStorage.getItem('stocks-currency');
    if (saved === 'USD' || saved === 'CAD') setDisplay(saved);
  }, []);
  const chooseDisplay = (c: Currency) => {
    setDisplay(c);
    localStorage.setItem('stocks-currency', c);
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
  const rows = useMemo(() => {
    if (!data) return [];
    return data.items.map(item => {
      const p = position(txns.filter(t => t.symbol === item.symbol), item.quote);
      const cur = currencyOf(item.symbol);
      // `pos` is in the stock's own currency; `disp` in the currency chosen for totals
      return {item, cur, pos: p, disp: scalePosition(p, fxFactor(cur, display, rate)), spark: sparkFor(data.closes[item.symbol], item.quote)};
    });
  }, [data, txns, display, rate]);

  const holdings = useMemo(() => rows.filter(r => r.pos.shares > 0), [rows]);
  const mixed = useMemo(() => new Set(rows.map(r => r.cur)).size > 1 || rows.some(r => r.cur !== display), [rows, display]);
  const sum = useMemo(() => totals(rows.map(r => r.disp)), [rows]);
  const history = useMemo(() => {
    if (!data) return [];
    // Converted at today's rate throughout
    const conv = (sym: string) => fxFactor(currencyOf(sym), display, rate);
    const convTxns = txns.map(t => (conv(t.symbol) === 1 || t.type === 'split' ? t : {...t, price: t.price * conv(t.symbol), fees: t.fees * conv(t.symbol)}));
    const convCloses: Closes = {};
    for (const [sym, list] of Object.entries(data.closes)) {
      const f = conv(sym);
      convCloses[sym] = f === 1 ? list : list.map(([d, c]) => [d, c * f]);
    }
    const h = portfolioHistory(convTxns, convCloses);
    const start = rangeStart(range);
    const pts = h.filter(p => !start || p.date >= start).map(p => ({x: Date.parse(`${p.date}T21:00:00Z`), y: p.value, y2: p.cost}));
    if (sum.value > 0) pts.push({x: Date.now(), y: sum.value, y2: sum.cost});
    return pts;
  }, [data, txns, range, sum, display, rate]);

  const triggered = useMemo(
    () => (data?.items ?? []).flatMap(i => i.alerts.filter(a => a.triggeredAt && !a.seen).map(a => ({...a, symbol: i.symbol}))),
    [data],
  );

  const watchRows = useMemo(() => {
    const list = rows.filter(r => r.item.addedAt !== new Date(0).toISOString() || r.pos.shares > 0);
    const s = [...list];
    if (sort === 'az') s.sort((a, b) => a.item.symbol.localeCompare(b.item.symbol));
    else if (sort === 'change') s.sort((a, b) => (b.item.quote?.dp ?? -999) - (a.item.quote?.dp ?? -999));
    else if (sort === 'price') s.sort((a, b) => (b.item.quote?.c ?? 0) - (a.item.quote?.c ?? 0));
    else s.sort((a, b) => a.item.addedAt.localeCompare(b.item.addedAt));
    return s;
  }, [rows, sort]);

  const dismissAlert = async (a: Alert & {symbol: string}) => {
    setData(d => d && {...d, items: d.items.map(i => (i.symbol === a.symbol ? {...i, alerts: i.alerts.map(x => (x.id === a.id ? {...x, seen: true} : x))} : i))});
    await api('/api/stocks/alerts', {method: 'PATCH', json: {symbol: a.symbol, id: a.id, action: 'seen'}}).catch(() => undefined);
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
          <p className="text-white">{loadError}</p>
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
        <div className="space-y-4">
          <div className={`${card} h-[340px] animate-pulse`} />
          <div className={`${card} h-[420px] animate-pulse`} />
        </div>
      </Shell>
    );
  }

  const followed = new Set(data.items.map(i => i.symbol));
  const last = data.lastRefresh;

  return (
    <Shell
      actions={
        <>
          <MarketPill market={data.market} />
          <button
            aria-label="Price source"
            className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-slate-300 hover:bg-white/[0.08] hover:text-white"
            onClick={() => setSourceOpen(true)}
            title={`Price source: ${data.source.mode === 'auto' ? 'automatic' : data.source.mode === 'finnhub' ? 'Finnhub only' : 'Tiingo only'}`}
            type="button">
            <SlidersHorizontal size={14} />
          </button>
          <button
            aria-label="Update prices now"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12.5px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-60"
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
        <div className="mb-4 flex gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-[13.5px] text-amber-100">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-300" size={18} />
          <p>US prices aren’t connected. Add FINNHUB_API_KEY, TIINGO_API_KEY or TWELVEDATA_API_KEY in Vercel → Settings → Environment Variables and redeploy, or pick a connected source under Price source. Canadian stocks work without a key.</p>
        </div>
      )}
      {last && !last.ok && last.failed.length > 0 && (
        <p className="mb-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-[12.5px] text-slate-400">
          Last update: {last.message} Not updated: {last.failed.map(f => f.symbol).join(', ')}.
        </p>
      )}

      {triggered.length > 0 && (
        <ul className="mb-4 space-y-2">
          {triggered.map(a => (
            <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-indigo-300/25 bg-indigo-400/10 px-4 py-3">
              <BellRing className="shrink-0 text-indigo-200" size={18} />
              <Link className="min-w-0 flex-1 text-[13.5px] text-white" href={`/stocks/${a.symbol}`}>
                <span className="font-semibold">{a.symbol}</span> {a.direction === 'above' ? 'rose above' : 'fell below'} {money(a.price)}
                <span className="text-slate-400">
                  {' '}
                  ({money(a.triggeredPrice ?? 0)}, {ago(a.triggeredAt)})
                </span>
              </Link>
              <button aria-label="Dismiss alert" className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white" onClick={() => dismissAlert(a)} type="button">
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
        {/* Portfolio summary */}
        <section className={`${card} min-w-0 p-5 sm:p-6 lg:sticky lg:top-20`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] text-slate-400">{account === 'All' ? 'Portfolio value' : `${account} value`}</p>
              <p className="mt-1 text-[clamp(2rem,8vw,2.6rem)] font-semibold leading-none tracking-tight tabular-nums text-white">{money(sum.value, {currency: display})}</p>
              <p className="mt-2 text-[14px]">
                <Change value={sum.dayChange}>{money(sum.dayChange, {sign: true, currency: display})}</Change> <Change value={sum.dayChangePct} /> <span className="text-slate-500">today</span>
              </p>
            </div>
            <div className="w-[7.5rem] shrink-0">
              <Segmented label="Show totals in" onChange={chooseDisplay} options={['CAD', 'USD'] as const} size="sm" value={display} />
            </div>
          </div>
          <div className="mt-4">
            <PriceChart height={190} label="Value" label2="Invested" points={history} />
          </div>
          <div className="mt-3">
            <Segmented label="Chart range" onChange={setRange} options={RANGES} size="sm" value={range} />
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/[0.06] pt-4 text-[13px]">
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
                  className={`rounded-full border px-3 py-1 text-[12.5px] font-medium ${a === account ? 'border-indigo-300/50 bg-indigo-400/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}
                  onClick={() => setAccount(a)}
                  type="button">
                  {a === 'All' ? 'All accounts' : a}
                </button>
              ))}
            </div>
          )}
          <div className="mt-5 hidden gap-2 sm:flex">
            <button className={primaryBtn} onClick={() => setAdding(true)} type="button">
              <Plus size={16} /> Add stock
            </button>
            <button className={ghostBtn} onClick={() => (setEditing(null), setTxnOpen(true))} type="button">
              <Plus size={16} /> Add trade
            </button>
          </div>
        </section>

        {/* Lists */}
        <section className={`${card} min-w-0 overflow-hidden`}>
          <div className="border-b border-white/[0.06] p-3">
            <Segmented
              label="View"
              onChange={setTab}
              options={[
                {value: 'watchlist', label: 'Watchlist'},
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
                    <button className={primaryBtn} onClick={() => (setEditing(null), setTxnOpen(true))} type="button">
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

          {tab === 'watchlist' && (
            <div>
              <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
                <label className="flex items-center gap-2 text-[12px] text-slate-500">
                  Sort
                  <select
                    className="rounded-lg border border-white/10 bg-[#0d1220] px-2 py-1 text-[12.5px] text-slate-200"
                    onChange={e => setSort(e.target.value as typeof sort)}
                    value={sort}>
                    <option value="mine">Date added</option>
                    <option value="az">A–Z</option>
                    <option value="change">Today’s change</option>
                    <option value="price">Price</option>
                  </select>
                </label>
                <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-indigo-200 hover:text-white" onClick={() => setAdding(true)} type="button">
                  <Plus size={14} /> Add stock
                </button>
              </div>
              <ul>
                {watchRows.map(({item, spark}) => (
                  <WatchRow item={item} key={item.symbol} spark={spark} />
                ))}
              </ul>
              {watchRows.length === 0 && <Empty text="Search for a ticker or company to start following it." title="Your watchlist is empty" />}
            </div>
          )}

          {tab === 'activity' && (
            <div>
              <div className="flex items-center justify-between px-4 pb-1 pt-3">
                <p className="text-[12px] text-slate-500">{txns.length} trades</p>
                <div className="flex gap-3">
                  {data.transactions.length > 0 && (
                    <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-300 hover:text-white" onClick={exportCsv} type="button">
                      <Download size={14} /> Export CSV
                    </button>
                  )}
                  <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-indigo-200 hover:text-white" onClick={() => (setEditing(null), setTxnOpen(true))} type="button">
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

      {/* Phone: floating add button */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 sm:hidden">
        {fabOpen && (
          <div className="mb-3 flex flex-col items-end gap-2">
            <button className="rounded-full border border-white/10 bg-[#1a2135] px-4 py-2.5 text-[14px] font-semibold text-white shadow-xl" onClick={() => (setFabOpen(false), setAdding(true))} type="button">
              Add stock
            </button>
            <button className="rounded-full border border-white/10 bg-[#1a2135] px-4 py-2.5 text-[14px] font-semibold text-white shadow-xl" onClick={() => (setFabOpen(false), setEditing(null), setTxnOpen(true))} type="button">
              Add trade
            </button>
          </div>
        )}
        <button
          aria-expanded={fabOpen}
          aria-label="Add"
          className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-400 text-[#0b0f1d] shadow-[0_10px_30px_rgba(139,156,255,0.4)]"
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
          setTab('watchlist');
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
          toast(mode === 'auto' ? 'Prices: automatic' : mode === 'finnhub' ? 'Prices: Finnhub only' : 'Prices: Tiingo only');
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
    <div className="min-h-[100svh] bg-[#070a14] font-sans text-slate-200">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#070a14]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link aria-label="Home" className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" href="/">
            <Home size={18} />
          </Link>
          <h1 className="text-[17px] font-semibold text-white">Stocks</h1>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-6 sm:pb-12 sm:pt-6">{children}</main>
    </div>
  );
}

function Stat({label, value}: {label: string; value: React.ReactNode}) {
  return (
    <div>
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

function Empty({title, text, action}: {title: string; text: string; action?: React.ReactNode}) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-[15px] font-semibold text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-[13px] text-slate-400">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function HoldingRow({item, pos, show, share, currency}: {item: OverviewItem; pos: Position; show: 'day' | 'total'; share: number; currency: Currency}) {
  return (
    <li>
      <Link className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.05] focus-visible:outline-none" href={`/stocks/${item.symbol}`}>
        <Logo size={38} src={item.logo} symbol={item.symbol} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-white">{item.symbol}</p>
          <p className="truncate text-[12.5px] text-slate-400">
            {num(pos.shares, 4)} sh · avg {money(pos.avgCost, {currency})} · {share.toFixed(1)}%
          </p>
        </div>
        <div className="text-right">
          <p className="text-[15px] font-semibold tabular-nums text-white">{money(pos.value, {currency})}</p>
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

function WatchRow({item, spark}: {item: OverviewItem; spark: number[]}) {
  const active = item.alerts.filter(a => !a.triggeredAt).length;
  return (
    <li>
      <Link className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.05] focus-visible:outline-none" href={`/stocks/${item.symbol}`}>
        <Logo size={38} src={item.logo} symbol={item.symbol} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[15px] font-semibold text-white">
            {item.symbol}
            {active > 0 && <BellRing aria-label={`${active} alert${active > 1 ? 's' : ''} set`} className="text-indigo-300" size={12} />}
          </p>
          <p className="truncate text-[12.5px] text-slate-400">{item.name ?? '—'}</p>
        </div>
        <Spark points={spark} />
        <div className="w-[5.4rem] text-right">
          <p className="text-[15px] font-semibold tabular-nums text-white">{item.quote ? money(item.quote.c, {currency: currencyOf(item.symbol)}) : '—'}</p>
          <div className="mt-0.5">
            <Change pill value={item.quote?.dp ?? null} />
          </div>
        </div>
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
                      t.type === 'buy' ? 'bg-indigo-400/15 text-indigo-200' : t.type === 'sell' ? 'bg-amber-300/15 text-amber-200' : t.type === 'dividend' ? 'bg-[#3ddc97]/15 text-[#3ddc97]' : 'bg-white/10 text-slate-300'
                    }`}>
                    {t.type === 'buy' ? 'B' : t.type === 'sell' ? 'S' : t.type === 'dividend' ? 'D' : '÷'}
                  </span>
                  <Link className="min-w-0 flex-1" href={`/stocks/${t.symbol}`}>
                    <p className="text-[14px] text-white">
                      {label[t.type]} <span className="font-semibold">{t.symbol}</span>
                    </p>
                    <p className="truncate text-[12px] text-slate-500">
                      {shortDate(t.date)}
                      {t.type === 'buy' || t.type === 'sell' ? ` · ${num(t.quantity, 4)} @ ${money(t.price, {currency})}` : t.type === 'split' ? ` · ${t.quantity}-for-1` : ''}
                      {t.account ? ` · ${t.account}` : ''}
                      {t.notes ? ` · ${t.notes}` : ''}
                    </p>
                  </Link>
                  {t.type !== 'split' && <p className={`text-[14px] font-medium tabular-nums ${t.type === 'buy' ? 'text-slate-200' : tone(1)}`}>{t.type === 'buy' ? money(-amount, {currency}) : money(amount, {sign: true, currency})}</p>}
                  <div className="flex shrink-0 gap-0.5">
                    <button aria-label="Edit trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/10 hover:text-white" onClick={() => onEdit(t)} type="button">
                      <Pencil size={14} />
                    </button>
                    <button aria-label="Delete trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#ff6b81]/15 hover:text-[#ff6b81]" onClick={() => onDelete(t)} type="button">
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
        <ResponsiveContainer height="100%" width="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" innerRadius="66%" isAnimationActive={false} nameKey="name" outerRadius="100%" paddingAngle={1.5} stroke="none">
              {slices.map((s, i) => (
                <Cell fill={PIE[i % PIE.length]} key={s.name} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[12px] text-slate-500">Total</p>
          <p className="text-[17px] font-semibold tabular-nums text-white">{money(total, {compact: true, currency})}</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2.5">
        {slices.map((s, i) => {
          const share = total ? (s.value / total) * 100 : 0;
          return (
            <li key={s.name}>
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-full" style={{background: PIE[i % PIE.length]}} />
                  {s.name}
                </span>
                <span className="tabular-nums text-slate-400">
                  {money(s.value, {currency})} · <span className="text-white">{share.toFixed(1)}%</span>
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-white/[0.06]">
                <div className="h-1 rounded-full" style={{width: `${share}%`, background: PIE[i % PIE.length]}} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
