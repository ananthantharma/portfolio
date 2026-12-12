/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {ArrowLeft, Bell, BellRing, ExternalLink, Pencil, Plus, Star, Trash2} from 'lucide-react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback, useEffect, useMemo, useState} from 'react';

import type {Currency, MoneyOpts, Quote, Txn} from '@/lib/stocks/calc';
import {money as formatMoney, num, pct, position, rangeStart} from '@/lib/stocks/calc';
import type {FhEarning, FhNews, FhRecommendation} from '@/lib/stocks/finnhub';
import type {Alert, QuoteSource} from '@/lib/stocks/store';
import type {FinancialYear, PriceTarget} from '@/lib/stocks/yahoo';

import {AlertSheet, TxnSheet} from './Forms';
import {Fundamentals} from './Fundamentals';
import PriceChart, {ChartPoint} from './PriceChart';
import {ago, api, card, Change, ghostBtn, inputCls, Logo, primaryBtn, Segmented, shortDate, useToast} from './ui';

interface Detail {
  symbol: string;
  following: boolean;
  profile: {name: string | null; logo: string | null; exchange: string | null; industry: string | null; weburl: string | null; ipo: string | null; country: string | null; currency: string; marketCap: number | null; sharesOutstanding: number | null};
  quote: Quote | null;
  quoteAt: string | null;
  quoteSource?: QuoteSource | null;
  currency: Currency;
  fund: Record<string, number>;
  financials: FinancialYear[];
  target: PriceTarget | null;
  fundCurrency: string;
  historyFrom: string | null;
  metrics: Record<string, number | string>;
  recommendations: FhRecommendation[];
  earnings: FhEarning[];
  peers: string[];
  news: FhNews[];
  snapshots: [number, number][];
  daily: {date: string; o: number; h: number; l: number; c: number; ac?: number; pc: number}[];
  notes: string;
  alerts: Alert[];
  transactions: Txn[];
}

const RANGES = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', 'All'] as const;
type DRange = (typeof RANGES)[number];
const nyDay = (ms: number) => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date(ms));
const m = (v: number | string | undefined) => (typeof v === 'number' ? v : undefined);
const SOURCE_NAME: Record<QuoteSource, string> = {finnhub: 'Finnhub', tiingo: 'Tiingo', twelvedata: 'Twelve Data', yahoo: 'Yahoo'};

/** Every amount on this page is in the stock's own currency (C$ for Canadian listings) */
let pageCurrency: Currency = 'USD';
const money = (n: number, opts: MoneyOpts = {}) => formatMoney(n, {currency: pageCurrency, ...opts});

export default function StockDetail({symbol}: {symbol: string}) {
  pageCurrency = /\.(TO|V|NE|CN)$/i.test(symbol) ? 'CAD' : 'USD';
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState<DRange>('1M');
  const [txnOpen, setTxnOpen] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const {toast, toastNode} = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api<Detail>(`/api/stocks/symbol/${encodeURIComponent(symbol)}`);
      setD(data);
      setNotes(data.notes);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [symbol]);
  useEffect(() => {
    load();
  }, [load]);

  const points: ChartPoint[] = useMemo(() => {
    if (!d) return [];
    const q = d.quote;
    const nowPt = q?.c && q.t ? [{x: q.t * 1000, y: q.c}] : [];
    if (range === '1D' || range === '1W') {
      const snaps = d.snapshots.map(([t, c]) => ({x: t * 1000, y: c}));
      if (range === '1D') {
        const lastDay = q?.t ? nyDay(q.t * 1000) : snaps.length ? nyDay(snaps[snaps.length - 1].x) : '';
        const day = snaps.filter(p => nyDay(p.x) === lastDay);
        return dedupe([...day, ...nowPt]);
      }
      const since = Date.now() - 7 * 864e5;
      const week = dedupe([...snaps.filter(p => p.x >= since), ...nowPt]);
      if (week.length >= 2) return week;
    }
    const start = rangeStart(range as Exclude<DRange, '1D'>);
    const daily = d.daily.filter(b => !start || b.date >= start).map(b => ({x: Date.parse(`${b.date}T20:00:00Z`), y: b.ac ?? b.c}));
    return dedupe([...daily, ...nowPt]);
  }, [d, range]);

  if (error && !d) {
    return (
      <Frame>
        <div className={`${card} p-6 text-center`}>
          <p className="text-white">{error}</p>
          <button className={`${primaryBtn} mt-4`} onClick={load} type="button">
            Try again
          </button>
        </div>
      </Frame>
    );
  }
  if (!d) {
    return (
      <Frame>
        <div className={`${card} h-[420px] animate-pulse`} />
      </Frame>
    );
  }

  const q = d.quote;
  const pos = position(d.transactions, q);
  const first = points[0]?.y;
  const lastP = points[points.length - 1]?.y;
  const rangeChange = range === '1D' ? (q?.d ?? 0) : first && lastP ? lastP - first : 0;
  const rangePct = range === '1D' ? (q?.dp ?? 0) : first ? (rangeChange / first) * 100 : 0;
  const accounts = Array.from(new Set(d.transactions.map(t => t.account).filter(Boolean)));
  const storedSince = d.daily[0]?.date;
  const reportCur: Currency = d.fundCurrency === 'CAD' ? 'CAD' : 'USD';

  const follow = async () => {
    try {
      if (d.following) {
        const trades = d.transactions.length;
        const msg = trades
          ? `Remove ${symbol} from your tracker? Its ${trades} trade${trades > 1 ? 's' : ''} will be deleted too.`
          : `Remove ${symbol} from your tracker?`;
        if (!confirm(msg)) return;
        await api(`/api/stocks/follow?symbol=${encodeURIComponent(symbol)}&trades=1`, {method: 'DELETE'});
        toast(`${symbol} removed`);
        router.push('/stocks');
      } else {
        await api('/api/stocks/follow', {method: 'POST', json: {symbol}});
        toast(`${symbol} added to your tracker`);
        load();
      }
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const saveNotes = async () => {
    if (notes === d.notes) return;
    try {
      await api(`/api/stocks/symbol/${encodeURIComponent(symbol)}`, {method: 'PATCH', json: {notes}});
      setD({...d, notes});
      toast('Notes saved');
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const alertAction = async (a: Alert, action: 'delete' | 'seen') => {
    await api('/api/stocks/alerts', {method: 'PATCH', json: {symbol, id: a.id, action}}).catch(() => undefined);
    load();
  };

  const deleteTxn = async (t: Txn) => {
    if (!confirm(`Delete this ${t.type} on ${shortDate(t.date)}?`)) return;
    try {
      await api(`/api/stocks/transactions/${t.id}`, {method: 'DELETE'});
      toast('Trade deleted');
      load();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const hi52 = m(d.metrics['52WeekHigh']);
  const lo52 = m(d.metrics['52WeekLow']);
  const rec = d.recommendations[0];

  return (
    <Frame
      title={
        <div className="flex min-w-0 items-center gap-2.5">
          <Logo size={30} src={d.profile.logo} symbol={symbol} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold leading-tight text-white">{symbol}</p>
            <p className="truncate text-[11.5px] leading-tight text-slate-400">{d.profile.name ?? ''}</p>
          </div>
        </div>
      }
      action={
        <button
          aria-label={d.following ? `Remove ${symbol} from tracker` : `Add ${symbol} to tracker`}
          className={`rounded-full p-2 ${d.following ? 'text-amber-300 hover:bg-white/10' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}
          onClick={follow}
          title={d.following ? 'In your tracker. Tap to remove.' : 'Add to your tracker'}
          type="button">
          <Star fill={d.following ? 'currentColor' : 'none'} size={19} />
        </button>
      }>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Price + chart */}
          <section className={`${card} p-5 sm:p-6`}>
            <p className="text-[clamp(2.1rem,9vw,2.8rem)] font-semibold leading-none tracking-tight tabular-nums text-white">{q ? money(q.c) : '—'}</p>
            <p className="mt-2 text-[14px]">
              <Change value={rangeChange}>{money(rangeChange, {sign: true})}</Change> <Change value={rangePct} />{' '}
              <span className="text-slate-500">{range === '1D' ? 'today' : range === 'All' ? 'since first stored price' : `past ${range}`}</span>
            </p>
            <p className="mt-1 text-[12px] text-slate-500">
              {q?.t ? `Last trade ${new Date(q.t * 1000).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'})}` : 'No price stored yet'}
              {d.quoteAt ? ` · fetched ${ago(d.quoteAt)}${d.quoteSource ? ` from ${SOURCE_NAME[d.quoteSource] ?? d.quoteSource}` : ''}` : ''}
            </p>
            <div className="mt-4">
              <PriceChart baseline={range === '1D' ? q?.pc : undefined} height={230} intraday={range === '1D' || range === '1W'} points={points} />
            </div>
            <div className="mt-3">
              <Segmented label="Chart range" onChange={setRange} options={RANGES} size="sm" value={range} />
            </div>
            {storedSince && <p className="mt-3 text-[11.5px] text-slate-500">Daily prices since {shortDate(storedSince)}, updated every 3 hours{d.currency === 'CAD' ? ', in Canadian dollars' : ''}.</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className={primaryBtn} onClick={() => (setEditing(null), setTxnOpen(true))} type="button">
                <Plus size={16} /> Add trade
              </button>
              <button className={ghostBtn} onClick={() => setAlertOpen(true)} type="button">
                <Bell size={16} /> Set alert
              </button>
            </div>
          </section>

          {/* Position */}
          {d.transactions.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="text-[15px] font-semibold text-white">Your position</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:grid-cols-3">
                <Stat label="Shares" value={num(pos.shares, 6)} />
                <Stat label="Market value" value={money(pos.value)} />
                <Stat label="Average cost" value={money(pos.avgCost)} />
                <Stat label="Today" value={<Change value={pos.dayChange}>{money(pos.dayChange, {sign: true})}</Change>} />
                <Stat label="Unrealised gain" value={<Change value={pos.gain}>{`${money(pos.gain, {sign: true})} (${pct(pos.gainPct)})`}</Change>} />
                <Stat label="Invested" value={money(pos.cost)} />
                <Stat label="Realised gain" value={<Change value={pos.realized}>{money(pos.realized, {sign: true})}</Change>} />
                <Stat label="Dividends" value={money(pos.dividends)} />
                <Stat label="Total return" value={<Change value={pos.totalReturn}>{money(pos.totalReturn, {sign: true})}</Change>} />
              </dl>
              <h3 className="mt-5 text-[13px] font-medium text-slate-400">Trades</h3>
              <ul className="mt-1 divide-y divide-white/[0.06]">
                {[...d.transactions]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map(t => (
                    <li key={t.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                      <div className="min-w-0 flex-1">
                        <p className="text-white">
                          {t.type === 'buy' ? 'Bought' : t.type === 'sell' ? 'Sold' : t.type === 'dividend' ? 'Dividend' : 'Split'}{' '}
                          {t.type === 'buy' || t.type === 'sell' ? `${num(t.quantity, 6)} @ ${money(t.price)}` : t.type === 'dividend' ? money(t.price) : `${t.quantity}-for-1`}
                          {t.account && <span className="ml-2 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-slate-400">{t.account}</span>}
                        </p>
                        <p className="truncate text-[12px] text-slate-500">
                          {shortDate(t.date)}
                          {t.fees ? ` · fees ${money(t.fees)}` : ''}
                          {t.notes ? ` · ${t.notes}` : ''}
                        </p>
                      </div>
                      <button aria-label="Edit trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/10 hover:text-white" onClick={() => (setEditing(t), setTxnOpen(true))} type="button">
                        <Pencil size={14} />
                      </button>
                      <button aria-label="Delete trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#ff6b81]/15 hover:text-[#ff6b81]" onClick={() => deleteTxn(t)} type="button">
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {/* Alerts */}
          {d.alerts.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="text-[15px] font-semibold text-white">Price alerts</h2>
              <ul className="mt-2 divide-y divide-white/[0.06]">
                {d.alerts.map(a => (
                  <li key={a.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                    {a.triggeredAt ? <BellRing className="shrink-0 text-indigo-300" size={16} /> : <Bell className="shrink-0 text-slate-500" size={16} />}
                    <p className="min-w-0 flex-1 text-white">
                      {a.direction === 'above' ? 'Above' : 'Below'} {money(a.price)}
                      <span className="block text-[12px] text-slate-500">
                        {a.triggeredAt ? `Triggered ${ago(a.triggeredAt)} at ${money(a.triggeredPrice ?? 0)}` : `Waiting · set ${ago(a.createdAt)}`}
                      </span>
                    </p>
                    {a.triggeredAt && !a.seen && (
                      <button className="text-[12.5px] font-semibold text-indigo-200 hover:text-white" onClick={() => alertAction(a, 'seen')} type="button">
                        Dismiss
                      </button>
                    )}
                    <button aria-label="Delete alert" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#ff6b81]/15 hover:text-[#ff6b81]" onClick={() => alertAction(a, 'delete')} type="button">
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* News */}
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-white">News</h2>
            {d.news.length === 0 ? (
              <p className="mt-2 text-[13px] text-slate-500">No recent news from Finnhub.</p>
            ) : (
              <ul className="mt-2 divide-y divide-white/[0.06]">
                {d.news.map(n => (
                  <li key={n.id}>
                    <a className="flex gap-3 py-3 hover:opacity-90" href={n.url} rel="noreferrer noopener" target="_blank">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-medium leading-snug text-white">{n.headline}</p>
                        <p className="mt-1 text-[12px] text-slate-500">
                          {n.source} · {ago(new Date(n.datetime * 1000).toISOString())}
                        </p>
                      </div>
                      {n.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" loading="lazy" src={n.image} />
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-4">
          {/* Key stats */}
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-white">Key stats</h2>
            {q && <RangeBar high={q.h} label="Day range" low={q.l} value={q.c} />}
            {hi52 != null && lo52 != null && q && <RangeBar high={hi52} label="52-week range" low={lo52} value={q.c} />}
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <Stat label="Open" value={q ? money(q.o) : '—'} />
              <Stat label="Previous close" value={q ? money(q.pc) : '—'} />
              <Stat label="Market cap" value={d.profile.marketCap ? money(d.profile.marketCap * 1e6, {compact: true}) : '—'} />
              <Stat label="P/E (TTM)" value={fmt(m(d.metrics.peTTM))} />
              <Stat label="EPS (TTM)" value={m(d.metrics.epsTTM) != null ? money(m(d.metrics.epsTTM)!, {currency: reportCur}) : '—'} />
              <Stat label="Beta" value={fmt(m(d.metrics.beta))} />
              <Stat label="Dividend yield" value={m(d.metrics.dividendYieldIndicatedAnnual) != null ? `${fmt(m(d.metrics.dividendYieldIndicatedAnnual))}%` : '—'} />
              <Stat label="Avg volume (10 day)" value={m(d.metrics['10DayAverageTradingVolume']) != null ? `${fmt(m(d.metrics['10DayAverageTradingVolume']))}M` : '—'} />
              <Stat label="Net margin" value={m(d.metrics.netProfitMarginTTM) != null ? `${fmt(m(d.metrics.netProfitMarginTTM))}%` : '—'} />
              <Stat label="Revenue growth (YoY)" value={m(d.metrics.revenueGrowthTTMYoy) != null ? pct(m(d.metrics.revenueGrowthTTMYoy)) : '—'} />
              <Stat label="Year to date" value={<Change value={m(d.metrics.yearToDatePriceReturnDaily)} />} />
              <Stat label="52-week return" value={<Change value={m(d.metrics['52WeekPriceReturnDaily'])} />} />
            </dl>
          </section>

          {/* Analysts */}
          {rec && (
            <section className={`${card} p-5`}>
              <h2 className="text-[15px] font-semibold text-white">Analyst ratings</h2>
              <p className="mt-0.5 text-[12px] text-slate-500">
                {rec.strongBuy + rec.buy + rec.hold + rec.sell + rec.strongSell} analysts, {new Date(`${rec.period}T12:00:00`).toLocaleDateString('en-US', {month: 'long', year: 'numeric'})}
              </p>
              <Ratings rec={rec} />
              {d.recommendations.length > 1 && (
                <div className="mt-4 space-y-1.5">
                  {d.recommendations.slice(1, 4).map(r => (
                    <div key={r.period} className="flex items-center gap-3">
                      <span className="w-14 shrink-0 text-[11.5px] text-slate-500">{new Date(`${r.period}T12:00:00`).toLocaleDateString('en-US', {month: 'short', year: '2-digit'})}</span>
                      <RatingBar rec={r} thin />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Earnings */}
          {d.earnings.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="text-[15px] font-semibold text-white">Earnings per share</h2>
              <ul className="mt-3 space-y-2.5">
                {d.earnings.slice(0, 4).map(e => {
                  const beat = e.actual != null && e.estimate != null ? e.actual >= e.estimate : null;
                  return (
                    <li key={e.period} className="flex items-center justify-between text-[13px]">
                      <span className="text-slate-400">
                        Q{e.quarter} {e.year}
                      </span>
                      <span className="tabular-nums text-slate-300">
                        {e.actual != null ? money(e.actual, {currency: reportCur}) : '—'} <span className="text-slate-500">vs {e.estimate != null ? money(e.estimate, {currency: reportCur}) : '—'} est.</span>
                      </span>
                      <span className={`w-16 text-right text-[12px] font-semibold ${beat == null ? 'text-slate-500' : beat ? 'text-[#3ddc97]' : 'text-[#ff6b81]'}`}>
                        {beat == null ? '—' : `${beat ? 'Beat' : 'Missed'}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* About */}
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-white">About</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <Stat label="Industry" value={d.profile.industry ?? '—'} />
              <Stat label="Exchange" value={d.profile.exchange?.split(' - ')[0].replace(/,? INC\.?$/i, '') ?? '—'} />
              <Stat label="Country" value={d.profile.country ?? '—'} />
              <Stat label="Listed since" value={d.profile.ipo ? shortDate(d.profile.ipo) : '—'} />
              <Stat label="Shares outstanding" value={d.profile.sharesOutstanding ? `${num(d.profile.sharesOutstanding / 1000, 2)}B` : '—'} />
              <Stat label="Currency" value={d.profile.currency} />
            </dl>
            {d.profile.weburl && (
              <a className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-indigo-200 hover:text-white" href={d.profile.weburl} rel="noreferrer noopener" target="_blank">
                Company website <ExternalLink size={13} />
              </a>
            )}
            {d.peers.length > 0 && (
              <>
                <h3 className="mt-5 text-[12px] text-slate-500">Similar companies</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {d.peers.map(p => (
                    <Link key={p} className="rounded-full border border-white/10 px-3 py-1 text-[12.5px] font-medium text-slate-200 hover:border-indigo-300/40 hover:text-white" href={`/stocks/${p}`}>
                      {p}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Notes */}
          <section className={`${card} p-5`}>
            <label className="text-[15px] font-semibold text-white" htmlFor="st-notes">
              Notes
            </label>
            <textarea
              className={`${inputCls} mt-3 min-h-[96px] resize-y text-[14px]`}
              id="st-notes"
              maxLength={5000}
              onBlur={saveNotes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Why you own it, your target price, things to watch…"
              value={notes}
            />
            <p className="mt-1.5 text-[11.5px] text-slate-500">Saved when you leave the box.</p>
          </section>
        </div>
      </div>

      <div className="mt-4">
        <Fundamentals currency={d.currency} financials={d.financials ?? []} fund={d.fund ?? {}} fundCurrency={d.fundCurrency ?? d.currency} price={q?.c ?? null} target={d.target} />
      </div>

      <TxnSheet
        accounts={accounts}
        currentPrice={q?.c}
        editing={editing}
        onClose={() => setTxnOpen(false)}
        onSaved={msg => {
          setTxnOpen(false);
          toast(msg);
          load();
        }}
        open={txnOpen}
        symbol={symbol}
      />
      <AlertSheet
        onClose={() => setAlertOpen(false)}
        onSaved={msg => {
          setAlertOpen(false);
          toast(msg);
          load();
        }}
        open={alertOpen}
        price={q?.c}
        symbol={symbol}
      />
      {toastNode}
    </Frame>
  );
}

/* ─── Pieces ──────────────────────────────────────────────────────────── */

function dedupe(pts: ChartPoint[]) {
  const seen = new Map<number, ChartPoint>();
  for (const p of pts) seen.set(p.x, p);
  return Array.from(seen.values()).sort((a, b) => a.x - b.x);
}

const fmt = (n: number | undefined) => (n == null || !Number.isFinite(n) ? '—' : num(n, 2));

function Frame({children, title, action}: {children: React.ReactNode; title?: React.ReactNode; action?: React.ReactNode}) {
  return (
    <div className="min-h-[100svh] bg-[#070a14] font-sans text-slate-200">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#070a14]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:px-6">
          <Link aria-label="Back to stocks" className="rounded-full p-2 text-slate-300 hover:bg-white/10 hover:text-white" href="/stocks">
            <ArrowLeft size={19} />
          </Link>
          <div className="min-w-0 flex-1">{title}</div>
          {action}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">{children}</main>
    </div>
  );
}

function Stat({label, value}: {label: string; value: React.ReactNode}) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate font-medium tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

function RangeBar({label, low, high, value}: {label: string; low: number; high: number; value: number}) {
  const at = Math.min(100, Math.max(0, ((value - low) / (high - low || 1)) * 100));
  return (
    <div className="mt-4">
      <div className="flex justify-between text-[12px] text-slate-500">
        <span>{label}</span>
      </div>
      <div className="relative mt-2 h-1.5 rounded-full bg-gradient-to-r from-[#ff6b81]/50 via-white/15 to-[#3ddc97]/50">
        <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#070a14] bg-white" style={{left: `${at}%`}} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-slate-400">
        <span>{money(low)}</span>
        <span>{money(high)}</span>
      </div>
    </div>
  );
}

const REC_PARTS = [
  {k: 'strongBuy', label: 'Strong buy', color: '#2fbf83'},
  {k: 'buy', label: 'Buy', color: '#7ee0b8'},
  {k: 'hold', label: 'Hold', color: '#94a3b8'},
  {k: 'sell', label: 'Sell', color: '#ff9aa8'},
  {k: 'strongSell', label: 'Strong sell', color: '#ff6b81'},
] as const;

function RatingBar({rec, thin}: {rec: FhRecommendation; thin?: boolean}) {
  const total = REC_PARTS.reduce((s, p) => s + rec[p.k], 0) || 1;
  return (
    <div className={`flex flex-1 overflow-hidden rounded-full ${thin ? 'h-1.5' : 'h-2.5'}`}>
      {REC_PARTS.map(p => (rec[p.k] ? <span key={p.k} style={{width: `${(rec[p.k] / total) * 100}%`, background: p.color}} /> : null))}
    </div>
  );
}

function Ratings({rec}: {rec: FhRecommendation}) {
  return (
    <div className="mt-3">
      <RatingBar rec={rec} />
      <ul className="mt-3 grid grid-cols-5 gap-1 text-center">
        {REC_PARTS.map(p => (
          <li key={p.k}>
            <p className="text-[15px] font-semibold tabular-nums text-white">{rec[p.k]}</p>
            <p className="text-[10.5px] leading-tight text-slate-500">{p.label}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
