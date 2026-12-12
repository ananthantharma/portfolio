/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {ArrowLeft, Bell, BellRing, ExternalLink, Eye, EyeOff, Pencil, Plus, Star, Trash2} from 'lucide-react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback, useEffect, useMemo, useState} from 'react';

import type {Currency, MoneyOpts, Quote, Txn} from '@/lib/stocks/calc';
import {money as formatMoney, num, pct, position, rangeStart} from '@/lib/stocks/calc';
import type {FhEarning, FhRecommendation} from '@/lib/stocks/finnhub';
import type {Alert, QuoteSource} from '@/lib/stocks/store';
import type {FinancialYear, PriceTarget} from '@/lib/stocks/yahoo';

import {AlertSheet, TxnSheet} from './Forms';
import {Fundamentals} from './Fundamentals';
import PriceChart, {ChartPoint, TrendLine} from './PriceChart';
import {ago, api, card, Change, ghostBtn, inputCls, Logo, primaryBtn, Segmented, shortDate, useToast, useWide} from './ui';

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
  snapshots: [number, number][];
  daily: {date: string; o: number; h: number; l: number; c: number; ac?: number; pc: number}[];
  notes: string;
  alerts: Alert[];
  transactions: Txn[];
}

const RANGES = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'] as const;
type DRange = (typeof RANGES)[number];
const nyDay = (ms: number) => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date(ms));
const m = (v: number | string | undefined) => (typeof v === 'number' ? v : undefined);
const SOURCE_NAME: Record<QuoteSource, string> = {finnhub: 'Finnhub', tiingo: 'Tiingo', twelvedata: 'Twelve Data', yahoo: 'Yahoo'};
/** Moving averages drawn over the price: the usual short- and long-term trend lines */
const TRENDS: (TrendLine & {days: number})[] = [
  {key: 'm1', label: '50-day average', color: '#4f46e5', days: 50},
  {key: 'm2', label: '200-day average', color: '#e08a1e', days: 200},
];

/** Every amount on this page is in the stock's own currency (C$ for Canadian listings) */
let pageCurrency: Currency = 'USD';
const money = (n: number, opts: MoneyOpts = {}) => formatMoney(n, {currency: pageCurrency, ...opts});

/** Average of the last `n` closes on each day, once there are `n` of them */
function movingAverage(closes: {date: string; v: number}[], n: number) {
  const out = new Map<string, number>();
  let sum = 0;
  closes.forEach((c, i) => {
    sum += c.v;
    if (i >= n) sum -= closes[i - n].v;
    if (i >= n - 1) out.set(c.date, sum / n);
  });
  return out;
}

export default function StockDetail({symbol}: {symbol: string}) {
  pageCurrency = /\.(TO|V|NE|CN)$/i.test(symbol) ? 'CAD' : 'USD';
  const router = useRouter();
  const wide = useWide();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState<DRange>('1Y');
  const [trendOn, setTrendOn] = useState<Record<'m1' | 'm2', boolean>>({m1: true, m2: true});
  // Your shares and money in this stock stay hidden until asked for
  const [showPosition, setShowPosition] = useState(false);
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

  const averages = useMemo(() => {
    const closes = (d?.daily ?? []).map(b => ({date: b.date, v: b.ac ?? b.c}));
    return {m1: movingAverage(closes, 50), m2: movingAverage(closes, 200)};
  }, [d]);

  const intraday = range === '1D' || range === '1W';
  const points: ChartPoint[] = useMemo(() => {
    if (!d) return [];
    const q = d.quote;
    const nowPt = q?.c && q.t ? [{x: q.t * 1000, y: q.c}] : [];
    if (intraday) {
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
    const daily = d.daily
      .filter(b => !start || b.date >= start)
      .map(b => ({x: Date.parse(`${b.date}T20:00:00Z`), y: b.ac ?? b.c, m1: averages.m1.get(b.date), m2: averages.m2.get(b.date)}));
    return dedupe([...daily, ...nowPt]);
  }, [d, range, intraday, averages]);

  if (error && !d) {
    return (
      <Frame>
        <div className={`${card} p-6 text-center`}>
          <p className="text-slate-900">{error}</p>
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
        <div className={`${card} h-[460px] animate-pulse`} />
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
  const trendLines = intraday ? [] : TRENDS.filter(t => trendOn[t.key] && points.some(p => p[t.key] != null));
  const lastAvg = (k: 'm1' | 'm2') => {
    const v = Array.from(averages[k].values());
    return v.length ? v[v.length - 1] : null;
  };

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

  const openTrade = () => (setEditing(null), setTxnOpen(true));
  const hi52 = m(d.metrics['52WeekHigh']);
  const lo52 = m(d.metrics['52WeekLow']);
  const rec = d.recommendations[0];

  return (
    <Frame
      title={
        <div className="flex min-w-0 items-center gap-2.5">
          <Logo size={30} src={d.profile.logo} symbol={symbol} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold leading-tight text-slate-900">{symbol}</p>
            <p className="truncate text-[11.5px] leading-tight text-slate-500">{d.profile.name ?? ''}</p>
          </div>
        </div>
      }
      action={
        <button
          aria-label={d.following ? `Remove ${symbol} from tracker` : `Add ${symbol} to tracker`}
          className={`rounded-full p-2 ${d.following ? 'text-amber-500 hover:bg-slate-900/[0.06]' : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900'}`}
          onClick={follow}
          title={d.following ? 'In your tracker. Tap to remove.' : 'Add to your tracker'}
          type="button">
          <Star fill={d.following ? 'currentColor' : 'none'} size={19} />
        </button>
      }>
      {/* Price + trend chart */}
      <section className={`${card} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[clamp(2.1rem,9vw,2.8rem)] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{q ? money(q.c) : '—'}</p>
            <p className="mt-2 text-[14px]">
              <Change value={rangeChange}>{money(rangeChange, {sign: true})}</Change> <Change value={rangePct} />{' '}
              <span className="text-slate-500">{range === '1D' ? 'today' : range === 'All' ? 'since the first stored price' : `past ${range}`}</span>
            </p>
            <p className="mt-1 text-[12px] text-slate-500">
              {q?.t ? `Last trade ${new Date(q.t * 1000).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'})}` : 'No price stored yet'}
              {d.quoteAt ? ` · fetched ${ago(d.quoteAt)}${d.quoteSource ? ` from ${SOURCE_NAME[d.quoteSource] ?? d.quoteSource}` : ''}` : ''}
            </p>
          </div>
          <div className="hidden gap-2 sm:flex">
            <button className={primaryBtn} onClick={openTrade} type="button">
              <Plus size={16} /> Add trade
            </button>
            <button className={ghostBtn} onClick={() => setAlertOpen(true)} type="button">
              <Bell size={16} /> Set alert
            </button>
          </div>
        </div>

        <div className="mt-5">
          <PriceChart axes={wide} baseline={range === '1D' ? q?.pc : undefined} currency={d.currency} height={wide ? 380 : 240} intraday={intraday} lines={trendLines} points={points} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="w-full lg:w-[34rem]">
            <Segmented label="Chart range" onChange={setRange} options={RANGES} size="sm" value={range} />
          </div>
          {!intraday && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Trend lines">
              {TRENDS.map(t => {
                const avg = lastAvg(t.key);
                return (
                  <button
                    key={t.key}
                    aria-pressed={trendOn[t.key]}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition ${
                      trendOn[t.key] ? 'border-slate-300 bg-white text-slate-800' : 'border-slate-200 bg-transparent text-slate-400'
                    }`}
                    disabled={avg == null}
                    onClick={() => setTrendOn(s => ({...s, [t.key]: !s[t.key]}))}
                    title={avg == null ? `Needs ${t.days} days of prices` : `Show or hide the ${t.label}`}
                    type="button">
                    <span className="h-0.5 w-4 rounded-full" style={{background: trendOn[t.key] ? t.color : '#cbd5e1'}} />
                    {t.label}
                    {avg != null && <span className="tabular-nums text-slate-500">{money(avg)}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {storedSince && (
          <p className="mt-3 text-[11.5px] text-slate-500">
            Daily prices since {shortDate(storedSince)}, updated every 3 hours{d.currency === 'CAD' ? ', in Canadian dollars' : ''}. Averages smooth out daily swings: price above a rising
            average is an uptrend.
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:hidden">
          <button className={primaryBtn} onClick={openTrade} type="button">
            <Plus size={16} /> Add trade
          </button>
          <button className={ghostBtn} onClick={() => setAlertOpen(true)} type="button">
            <Bell size={16} /> Set alert
          </button>
        </div>
      </section>

      {/* Your position: hidden until asked for */}
      {d.transactions.length > 0 && (
        <section className={`${card} mt-4 p-5`}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">Your position</h2>
              {!showPosition && (
                <p className="text-[12.5px] text-slate-500">
                  {d.transactions.length} trade{d.transactions.length > 1 ? 's' : ''} recorded. Shares and value are hidden.
                </p>
              )}
            </div>
            <button className={`${ghostBtn} py-2`} onClick={() => setShowPosition(s => !s)} type="button">
              {showPosition ? <EyeOff size={16} /> : <Eye size={16} />} {showPosition ? 'Hide' : 'Show'}
            </button>
          </div>
          {showPosition && (
            <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-2">
              <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3 text-[13px] sm:grid-cols-3">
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
              <div className="min-w-0">
                <h3 className="text-[13px] font-medium text-slate-500">Trades</h3>
                <ul className="mt-1 divide-y divide-slate-100">
                  {[...d.transactions]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map(t => (
                      <li key={t.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                        <div className="min-w-0 flex-1">
                          <p className="text-slate-900">
                            {t.type === 'buy' ? 'Bought' : t.type === 'sell' ? 'Sold' : t.type === 'dividend' ? 'Dividend' : 'Split'}{' '}
                            {t.type === 'buy' || t.type === 'sell' ? `${num(t.quantity, 6)} @ ${money(t.price)}` : t.type === 'dividend' ? money(t.price) : `${t.quantity}-for-1`}
                            {t.account && <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">{t.account}</span>}
                          </p>
                          <p className="truncate text-[12px] text-slate-500">
                            {shortDate(t.date)}
                            {t.fees ? ` · fees ${money(t.fees)}` : ''}
                            {t.notes ? ` · ${t.notes}` : ''}
                          </p>
                        </div>
                        <button aria-label="Edit trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" onClick={() => (setEditing(t), setTxnOpen(true))} type="button">
                          <Pencil size={14} />
                        </button>
                        <button aria-label="Delete trade" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#d1344b]/10 hover:text-[#d1344b]" onClick={() => deleteTxn(t)} type="button">
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Alerts */}
      {d.alerts.length > 0 && (
        <section className={`${card} mt-4 p-5`}>
          <h2 className="text-[15px] font-semibold text-slate-900">Price alerts</h2>
          <ul className="mt-2 grid grid-cols-1 gap-x-8 divide-y divide-slate-100 lg:grid-cols-2 lg:divide-y-0">
            {d.alerts.map(a => (
              <li key={a.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                {a.triggeredAt ? <BellRing className="shrink-0 text-indigo-600" size={16} /> : <Bell className="shrink-0 text-slate-400" size={16} />}
                <p className="min-w-0 flex-1 text-slate-900">
                  {a.direction === 'above' ? 'Above' : 'Below'} {money(a.price)}
                  <span className="block text-[12px] text-slate-500">
                    {a.triggeredAt ? `Triggered ${ago(a.triggeredAt)} at ${money(a.triggeredPrice ?? 0)}` : `Waiting · set ${ago(a.createdAt)}`}
                  </span>
                </p>
                {a.triggeredAt && !a.seen && (
                  <button className="text-[12.5px] font-semibold text-indigo-700 hover:text-indigo-900" onClick={() => alertAction(a, 'seen')} type="button">
                    Dismiss
                  </button>
                )}
                <button aria-label="Delete alert" className="rounded-lg p-1.5 text-slate-500 hover:bg-[#d1344b]/10 hover:text-[#d1344b]" onClick={() => alertAction(a, 'delete')} type="button">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-start">
        {/* Key stats */}
        <section className={`${card} min-w-0 p-5`}>
          <h2 className="text-[15px] font-semibold text-slate-900">Key stats</h2>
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
            <Stat label="Year to date" value={<Change value={m(d.metrics.yearToDatePriceReturnDaily)} />} />
            <Stat label="52-week return" value={<Change value={m(d.metrics['52WeekPriceReturnDaily'])} />} />
          </dl>
        </section>

        <div className="min-w-0 space-y-4">
          {/* Analysts */}
          {rec && (
            <section className={`${card} p-5`}>
              <h2 className="text-[15px] font-semibold text-slate-900">Analyst ratings</h2>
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
              <h2 className="text-[15px] font-semibold text-slate-900">Earnings per share</h2>
              <ul className="mt-3 space-y-2.5">
                {d.earnings.slice(0, 4).map(e => {
                  const beat = e.actual != null && e.estimate != null ? e.actual >= e.estimate : null;
                  return (
                    <li key={e.period} className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-slate-500">
                        Q{e.quarter} {e.year}
                      </span>
                      <span className="tabular-nums text-slate-700">
                        {e.actual != null ? money(e.actual, {currency: reportCur}) : '—'} <span className="text-slate-500">vs {e.estimate != null ? money(e.estimate, {currency: reportCur}) : '—'} est.</span>
                      </span>
                      <span className={`w-14 text-right text-[12px] font-semibold ${beat == null ? 'text-slate-500' : beat ? 'text-[#0a8754]' : 'text-[#d1344b]'}`}>
                        {beat == null ? '—' : beat ? 'Beat' : 'Missed'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          {/* About */}
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-slate-900">About</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <Stat label="Industry" value={d.profile.industry ?? '—'} />
              <Stat label="Exchange" value={d.profile.exchange?.split(' - ')[0].replace(/,? INC\.?$/i, '') ?? '—'} />
              <Stat label="Country" value={d.profile.country ?? '—'} />
              <Stat label="Listed since" value={d.profile.ipo ? shortDate(d.profile.ipo) : '—'} />
              <Stat label="Shares outstanding" value={d.profile.sharesOutstanding ? `${num(d.profile.sharesOutstanding / 1000, 2)}B` : '—'} />
              <Stat label="Currency" value={d.profile.currency} />
            </dl>
            {d.profile.weburl && (
              <a className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-indigo-700 hover:text-indigo-900" href={d.profile.weburl} rel="noreferrer noopener" target="_blank">
                Company website <ExternalLink size={13} />
              </a>
            )}
            {d.peers.length > 0 && (
              <>
                <h3 className="mt-5 text-[12px] text-slate-500">Similar companies</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {d.peers.map(p => (
                    <Link key={p} className="rounded-full border border-slate-200 px-3 py-1 text-[12.5px] font-medium text-slate-700 hover:border-indigo-300 hover:text-slate-900" href={`/stocks/${p}`}>
                      {p}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Notes */}
          <section className={`${card} p-5`}>
            <label className="text-[15px] font-semibold text-slate-900" htmlFor="st-notes">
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
    <div className="min-h-[100svh] bg-[#f3f5f8] font-sans text-slate-700">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#f3f5f8]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-6">
          <Link aria-label="Back to stocks" className="rounded-full p-2 text-slate-600 hover:bg-slate-900/[0.06] hover:text-slate-900" href="/stocks">
            <ArrowLeft size={19} />
          </Link>
          <div className="min-w-0 flex-1">{title}</div>
          {action}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">{children}</main>
    </div>
  );
}

function Stat({label, value}: {label: string; value: React.ReactNode}) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate font-medium tabular-nums text-slate-800">{value}</dd>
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
      <div className="relative mt-2 h-1.5 rounded-full bg-gradient-to-r from-[#d1344b]/40 via-slate-200 to-[#0a8754]/40">
        <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow" style={{left: `${at}%`}} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-slate-500">
        <span>{money(low)}</span>
        <span>{money(high)}</span>
      </div>
    </div>
  );
}

const REC_PARTS = [
  {k: 'strongBuy', label: 'Strong buy', color: '#0a8754'},
  {k: 'buy', label: 'Buy', color: '#6cc79c'},
  {k: 'hold', label: 'Hold', color: '#cbd5e1'},
  {k: 'sell', label: 'Sell', color: '#f08a99'},
  {k: 'strongSell', label: 'Strong sell', color: '#d1344b'},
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
            <p className="text-[15px] font-semibold tabular-nums text-slate-900">{rec[p.k]}</p>
            <p className="text-[10.5px] leading-tight text-slate-500">{p.label}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
