import crypto from 'node:crypto';

import {ObjectId} from 'mongodb';

import {getClientPromise} from '@/lib/mongodb';

import type {Closes, Quote, Txn, TxnType} from './calc';
import {emptyQuote, FhEarning, FhMarketStatus, FhMetric, FhNews, FhProfile, FhQuote, FhRecommendation, finnhub, finnhubConfigured, FinnhubError, METRIC_KEYS} from './finnhub';
import {tiingoConfigured, TiingoError, tiingoQuote} from './tiingo';

/**
 * Stock tracker storage.
 * - Prices are shared: one quote per symbol every refresh (stock_quotes), one bar per trading day
 *   (stock_daily) and the latest quote plus company facts on stock_symbols.
 * - Everything else belongs to one user: which symbols they follow and their alerts and notes
 *   (stock_watch), and their trades (stock_txns).
 * Plain finds and JS joins only: the production database is the Oracle MongoDB API.
 */

const db = async () => (await getClientPromise()).db(process.env.MONGODB_DB || 'qt_portfolio');
const col = async (name: string) => (await db()).collection(name);

export const STARTER_SYMBOLS = ['AAPL', 'AMZN', 'DIS', 'GOOG', 'JPM', 'MA', 'META', 'MSFT', 'NVDA', 'ORCL', 'SNOW', 'TSLA'];
export const SYMBOL_RE = /^[A-Z0-9.\-^:]{1,15}$/;
const EXTRAS_MAX_AGE_MS = 24 * 3600e3;
const NEWS_MAX_AGE_MS = 3 * 3600e3;

export interface Alert {
  id: string;
  direction: 'above' | 'below';
  price: number;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
  seen?: boolean;
}

/** auto: Finnhub first, Tiingo for whatever Finnhub couldn't price. The others use one service only. */
export type PriceMode = 'auto' | 'finnhub' | 'tiingo';
export const PRICE_MODES: PriceMode[] = ['auto', 'finnhub', 'tiingo'];

export interface RefreshResult {
  ok: boolean;
  at: string;
  source: string;
  updated: number;
  failed: {symbol: string; error: string}[];
  message: string;
  mode?: PriceMode;
  sources?: {finnhub: number; tiingo: number};
}

/** YYYY-MM-DD in New York, the trading day a quote belongs to */
export const tradingDay = (unixSeconds: number) =>
  new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(unixSeconds * 1000));

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({length: Math.min(limit, items.length)}, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ─── Users and their lists ───────────────────────────────────────────── */

/** The first visit adds the starter list once. Removing them later doesn't bring them back. */
export async function ensureSeeded(userEmail: string): Promise<boolean> {
  const users = await col('stock_users');
  if (await users.findOne({userEmail})) return false;
  await users.insertOne({userEmail, seededAt: new Date()});
  const watch = await col('stock_watch');
  const have = new Set((await watch.find({userEmail}, {projection: {symbol: 1}}).toArray()).map(d => d.symbol));
  const now = new Date();
  const fresh = STARTER_SYMBOLS.filter(s => !have.has(s)).map((symbol, i) => ({userEmail, symbol, addedAt: new Date(now.getTime() + i), notes: '', alerts: []}));
  if (fresh.length) await watch.insertMany(fresh);
  return true;
}

/** Every symbol anyone follows: these are the ones refreshed. */
export async function trackedSymbols(): Promise<string[]> {
  const rows = await (await col('stock_watch')).find({}, {projection: {symbol: 1}}).toArray();
  return Array.from(new Set(rows.map(r => r.symbol as string))).sort();
}

/* ─── Price sources ───────────────────────────────────────────────────── */

async function meta(key: string) {
  return (await col('stock_meta')).findOne({key});
}
async function setMeta(key: string, value: Record<string, unknown>) {
  await (await col('stock_meta')).updateOne({key}, {$set: {key, ...value}}, {upsert: true});
}

/** The chosen price source, shared by everyone (prices are shared). */
export async function priceMode(): Promise<PriceMode> {
  const m = await meta('priceSource');
  return PRICE_MODES.includes(m?.mode) ? (m!.mode as PriceMode) : 'auto';
}
export async function setPriceMode(mode: PriceMode) {
  await setMeta('priceSource', {mode, at: new Date()});
}

/** Which services have a key in the environment */
export const providers = () => ({finnhub: finnhubConfigured(), tiingo: tiingoConfigured()});

/** Which services an update may use under this mode */
function sourcesFor(mode: PriceMode) {
  const p = providers();
  return {finnhub: p.finnhub && mode !== 'tiingo', tiingo: p.tiingo && mode !== 'finnhub'};
}

/** Whether prices can be fetched at all with the current mode and keys */
export async function pricesReady() {
  const use = sourcesFor(await priceMode());
  return use.finnhub || use.tiingo;
}

// Tiingo's free plan allows 50 requests an hour and 1,000 a day; stop a little short of both
export const TIINGO_HOURLY = 50;
const TIINGO_HOURLY_CAP = 45;
const TIINGO_DAILY_CAP = 950;
const usageKeys = () => ({hour: new Date().toISOString().slice(0, 13), day: tradingDay(Date.now() / 1000)});

/** Tiingo requests made this clock hour and this New York day */
export async function tiingoUsage() {
  const u = await meta('tiingoUsage');
  const k = usageKeys();
  return {hour: u?.hour === k.hour ? Number(u.hourCount) || 0 : 0, day: u?.day === k.day ? Number(u.dayCount) || 0 : 0};
}
/** How many more Tiingo requests fit right now */
export async function tiingoAllowance() {
  const u = await tiingoUsage();
  return Math.max(0, Math.min(TIINGO_HOURLY_CAP - u.hour, TIINGO_DAILY_CAP - u.day));
}
export async function spendTiingo(n: number) {
  if (!n) return;
  const u = await tiingoUsage();
  const k = usageKeys();
  await setMeta('tiingoUsage', {hour: k.hour, hourCount: u.hour + n, day: k.day, dayCount: u.day + n});
}

/** Market hours from the New York clock, for when Finnhub's market status isn't available (ignores holidays). */
function guessMarket(): FhMarketStatus {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
      .formatToParts(new Date())
      .map(p => [p.type, p.value]),
  );
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = !['Sat', 'Sun'].includes(parts.weekday);
  const session = !weekday ? null : mins >= 570 && mins < 960 ? 'regular' : mins >= 240 && mins < 570 ? 'pre-market' : mins >= 960 && mins < 1200 ? 'post-market' : null;
  return {exchange: 'US', holiday: null, isOpen: !!session, session, t: Math.floor(Date.now() / 1000), timezone: 'America/New_York'};
}

/* ─── Refreshing ──────────────────────────────────────────────────────── */

/** One refresh at a time across all servers; a crashed one frees itself after 2 minutes. */
async function takeLock(): Promise<boolean> {
  const metaCol = await col('stock_meta');
  const now = Date.now();
  if (!(await metaCol.findOne({key: 'lock'}))) {
    try {
      await metaCol.insertOne({key: 'lock', until: 0});
    } catch {
      /* someone else made it first */
    }
  }
  const r = await metaCol.updateOne({key: 'lock', until: {$lt: now}}, {$set: {until: now + 120_000}});
  return r.modifiedCount === 1;
}
async function releaseLock() {
  await (await col('stock_meta')).updateOne({key: 'lock'}, {$set: {until: 0}});
}

export async function lastRefresh(): Promise<RefreshResult | null> {
  const m = await meta('lastRefresh');
  return m ? (m.result as RefreshResult) : null;
}

async function saveQuote(symbol: string, q: FhQuote, src: 'finnhub' | 'tiingo') {
  const quote: Quote = {c: q.c, d: q.d, dp: q.dp, h: q.h, l: q.l, o: q.o, pc: q.pc, t: q.t};
  const now = new Date();
  await (await col('stock_symbols')).updateOne({symbol}, {$set: {symbol, quote, quoteAt: now, quoteSource: src}, $setOnInsert: {createdAt: now}}, {upsert: true});
  if (q.t) {
    const snaps = await col('stock_quotes');
    if (!(await snaps.findOne({symbol, t: q.t}, {projection: {_id: 1}}))) {
      await snaps.insertOne({symbol, at: new Date(q.t * 1000), ...quote, src, fetchedAt: now});
    }
    // One bar per trading day; a weekend timestamp is the Friday price seen again
    const date = tradingDay(q.t);
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      await (await col('stock_daily')).updateOne(
        {symbol, date},
        {$set: {symbol, date, o: q.o, h: q.h, l: q.l, c: q.c, pc: q.pc, updatedAt: now}},
        {upsert: true},
      );
    }
  }
  await checkAlerts(symbol, q.c);
}

/** Company profile, key metrics, analyst ratings, earnings and peers: changes slowly, so daily. */
export async function refreshExtras(symbol: string) {
  let errors = 0;
  let limited = false;
  const safe = <T,>(p: Promise<T>, fallback: T) =>
    p.catch(e => {
      errors++;
      if (e instanceof FinnhubError && e.status === 429) limited = true;
      return fallback;
    });
  const [profile, metric, recs, earnings, peers] = await Promise.all([
    safe(finnhub<FhProfile>('/stock/profile2', {symbol}), {} as FhProfile),
    safe(finnhub<FhMetric>('/stock/metric', {symbol, metric: 'all'}), {} as FhMetric),
    safe(finnhub<FhRecommendation[]>('/stock/recommendation', {symbol}), [] as FhRecommendation[]),
    safe(finnhub<FhEarning[]>('/stock/earnings', {symbol}), [] as FhEarning[]),
    safe(finnhub<string[]>('/stock/peers', {symbol}), [] as string[]),
  ]);
  // Finnhub out of calls, down or not set up: keep what's stored rather than blanking it
  if (limited || errors === 5) throw new Error('Finnhub company data unavailable');
  const metrics: Record<string, number | string | null> = {};
  for (const k of METRIC_KEYS) if (metric.metric?.[k] != null) metrics[k] = metric.metric[k] as number | string;
  await (await col('stock_symbols')).updateOne(
    {symbol},
    {
      $set: {
        symbol,
        name: profile.name || null,
        logo: profile.logo || null,
        exchange: profile.exchange || null,
        industry: profile.finnhubIndustry || null,
        weburl: profile.weburl || null,
        ipo: profile.ipo || null,
        country: profile.country || null,
        currency: profile.currency || 'USD',
        marketCap: profile.marketCapitalization ?? null, // millions
        sharesOutstanding: profile.shareOutstanding ?? null, // millions
        metrics,
        recommendations: (Array.isArray(recs) ? recs : []).slice(0, 6),
        earnings: (Array.isArray(earnings) ? earnings : []).slice(0, 8),
        peers: (Array.isArray(peers) ? peers : []).filter(p => p !== symbol).slice(0, 10),
        extrasAt: new Date(),
      },
    },
    {upsert: true},
  );
}

const both = (before: string | undefined, now: string) => (before ? `${before}. Tiingo: ${now}` : now);

/**
 * Pulls the latest quote for every followed symbol (or just `only`) and stores it, then refreshes
 * company facts for the few symbols whose facts are oldest.
 * Automatic mode asks Finnhub first (60 calls a minute) and sends whatever it couldn't price
 * (out of calls, down, unknown symbol) to Tiingo, within Tiingo's hourly allowance.
 */
export async function refreshPrices(source: 'cron' | 'manual' | 'auto' | 'add', only?: string[], extrasLimit = 3): Promise<RefreshResult> {
  const at = new Date().toISOString();
  if (!(await takeLock())) {
    return {ok: false, at, source, updated: 0, failed: [], message: 'An update is already running. Try again in a moment.'};
  }
  try {
    const symbols = only?.length ? only : await trackedSymbols();
    const mode = await priceMode();
    const use = sourcesFor(mode);
    const errors = new Map<string, string>();
    const sources = {finnhub: 0, tiingo: 0};
    let pending = symbols;
    let fhLimited = false;
    let tgSkipped = 0;

    if (use.finnhub) {
      try {
        const status = await finnhub<FhMarketStatus>('/stock/market-status', {exchange: 'US'});
        await setMeta('market', {status, at: new Date()});
      } catch (e) {
        if (e instanceof FinnhubError && e.status === 429) fhLimited = true;
        await setMeta('market', {status: guessMarket(), at: new Date()});
      }
      const left: string[] = [];
      await mapLimit(pending, 4, async symbol => {
        if (fhLimited) {
          left.push(symbol);
          errors.set(symbol, 'Skipped: Finnhub rate limit');
          return;
        }
        try {
          const q = await finnhub<FhQuote>('/quote', {symbol});
          if (emptyQuote(q)) {
            left.push(symbol);
            errors.set(symbol, 'No price from Finnhub (unknown symbol, or not a US listing)');
            return;
          }
          await saveQuote(symbol, q, 'finnhub');
          sources.finnhub++;
        } catch (e) {
          if (e instanceof FinnhubError && e.status === 429) fhLimited = true;
          left.push(symbol);
          errors.set(symbol, errText(e));
        }
      });
      pending = left;
    } else {
      await setMeta('market', {status: guessMarket(), at: new Date()});
    }

    if (use.tiingo && pending.length) {
      const allowance = await tiingoAllowance();
      const batch = pending.slice(0, allowance);
      for (const symbol of pending.slice(allowance)) errors.set(symbol, both(errors.get(symbol), 'Skipped: Tiingo’s hourly limit'));
      tgSkipped = pending.length - batch.length;
      let calls = 0;
      let stop = '';
      await mapLimit(batch, 4, async symbol => {
        if (stop) {
          errors.set(symbol, both(errors.get(symbol), stop));
          return;
        }
        calls++;
        try {
          await saveQuote(symbol, await tiingoQuote(symbol), 'tiingo');
          sources.tiingo++;
          errors.delete(symbol);
        } catch (e) {
          if (e instanceof TiingoError && (e.status === 429 || e.status === 401 || e.status === 500)) stop = e.message;
          errors.set(symbol, both(errors.get(symbol), errText(e)));
        }
      });
      await spendTiingo(calls);
    }

    // Company facts, ratings and news only come from Finnhub, whichever source priced the stocks
    if (providers().finnhub && !fhLimited && extrasLimit > 0) {
      const docs = await (await col('stock_symbols')).find({symbol: {$in: symbols}}, {projection: {symbol: 1, extrasAt: 1}}).toArray();
      const at0 = new Map(docs.map(d => [d.symbol as string, d.extrasAt ? new Date(d.extrasAt).getTime() : 0]));
      const stale = symbols
        .filter(s => Date.now() - (at0.get(s) ?? 0) > EXTRAS_MAX_AGE_MS)
        .sort((a, b) => (at0.get(a) ?? 0) - (at0.get(b) ?? 0))
        .slice(0, extrasLimit);
      for (const s of stale) await refreshExtras(s).catch(() => undefined);
    }

    const updated = sources.finnhub + sources.tiingo;
    const failed = Array.from(errors, ([symbol, error]) => ({symbol, error}));
    let message = failed.length ? `Updated ${updated} of ${symbols.length}.` : `Updated ${updated} ${updated === 1 ? 'stock' : 'stocks'}.`;
    if (sources.tiingo && sources.finnhub) message += ` Tiingo filled in ${sources.tiingo} that Finnhub couldn’t price.`;
    else if (sources.tiingo && mode === 'auto') {
      message += fhLimited ? ' Finnhub was out of calls, so prices came from Tiingo.' : use.finnhub ? ' Finnhub didn’t answer, so prices came from Tiingo.' : ' Prices came from Tiingo (Finnhub isn’t set up).';
    } else if (sources.tiingo) message += ' Prices from Tiingo.';
    if (fhLimited && !use.tiingo && failed.length) message += ' Finnhub’s rate limit was reached; the rest update next time.';
    if (tgSkipped) message += ` Tiingo’s hourly allowance ran out before ${tgSkipped} ${tgSkipped === 1 ? 'stock' : 'stocks'}.`;

    const result: RefreshResult = {ok: failed.length === 0, at, source, updated, failed, message, mode, sources};
    if (source !== 'add') {
      await setMeta('lastRefresh', {result});
      await (await col('stock_refresh_log')).insertOne({...result, at: new Date(at)});
    }
    return result;
  } finally {
    await releaseLock();
  }
}

/* ─── Alerts ──────────────────────────────────────────────────────────── */

async function checkAlerts(symbol: string, price: number) {
  if (!price) return;
  const watch = await col('stock_watch');
  const rows = await watch.find({symbol, 'alerts.0': {$exists: true}}).toArray();
  const now = new Date().toISOString();
  for (const row of rows) {
    let changed = false;
    const alerts = (row.alerts as Alert[]).map(a => {
      if (a.triggeredAt) return a;
      const hit = a.direction === 'above' ? price >= a.price : price <= a.price;
      if (!hit) return a;
      changed = true;
      return {...a, triggeredAt: now, triggeredPrice: price, seen: false};
    });
    if (changed) await watch.updateOne({_id: row._id}, {$set: {alerts}});
  }
}

/* ─── Reading ─────────────────────────────────────────────────────────── */

const toTxn = (d: Record<string, unknown>): Txn => ({
  id: String(d._id),
  symbol: d.symbol as string,
  type: d.type as TxnType,
  quantity: Number(d.quantity) || 0,
  price: Number(d.price) || 0,
  fees: Number(d.fees) || 0,
  date: d.date as string,
  account: (d.account as string) || '',
  notes: (d.notes as string) || '',
});

async function dailyCloses(symbols: string[], since?: string): Promise<Closes> {
  if (!symbols.length) return {};
  const filter: Record<string, unknown> = {symbol: {$in: symbols}};
  if (since) filter.date = {$gte: since};
  const rows = await (await col('stock_daily')).find(filter, {projection: {symbol: 1, date: 1, c: 1}}).toArray();
  const out: Closes = {};
  for (const r of rows) (out[r.symbol] ??= []).push([r.date, r.c]);
  for (const s of Object.keys(out)) out[s].sort((a, b) => a[0].localeCompare(b[0]));
  return out;
}

export interface OverviewItem {
  symbol: string;
  name: string | null;
  logo: string | null;
  industry: string | null;
  quote: Quote | null;
  quoteAt: string | null;
  notes: string;
  alerts: Alert[];
  addedAt: string;
}

export async function overview(userEmail: string) {
  await ensureSeeded(userEmail);
  const [watchRows, txnRows, last, market] = await Promise.all([
    (await col('stock_watch')).find({userEmail}).toArray(),
    (await col('stock_txns')).find({userEmail}).toArray(),
    lastRefresh(),
    meta('market'),
  ]);
  const txns = txnRows.map(toTxn);
  const symbols = Array.from(new Set([...watchRows.map(r => r.symbol as string), ...txns.map(t => t.symbol)]));
  const [symDocs, closes] = await Promise.all([
    symbols.length ? (await col('stock_symbols')).find({symbol: {$in: symbols}}, {projection: {symbol: 1, name: 1, logo: 1, industry: 1, quote: 1, quoteAt: 1}}).toArray() : [],
    dailyCloses(symbols),
  ]);
  const bySym = new Map(symDocs.map(d => [d.symbol as string, d]));
  const watchBySym = new Map(watchRows.map(r => [r.symbol as string, r]));
  const items: OverviewItem[] = symbols.map(symbol => {
    const s = bySym.get(symbol);
    const w = watchBySym.get(symbol);
    return {
      symbol,
      name: s?.name ?? null,
      logo: s?.logo ?? null,
      industry: s?.industry ?? null,
      quote: (s?.quote as Quote) ?? null,
      quoteAt: s?.quoteAt ? new Date(s.quoteAt).toISOString() : null,
      notes: (w?.notes as string) ?? '',
      alerts: (w?.alerts as Alert[]) ?? [],
      addedAt: w?.addedAt ? new Date(w.addedAt).toISOString() : new Date(0).toISOString(),
    };
  });
  return {
    items,
    transactions: txns,
    closes,
    lastRefresh: last,
    market: market ? {...(market.status as FhMarketStatus), checkedAt: new Date(market.at).toISOString()} : null,
  };
}

/** Recent company news, fetched on demand and kept for 3 hours. */
async function news(symbol: string, doc: Record<string, unknown> | null): Promise<FhNews[]> {
  const fresh = doc?.newsAt && Date.now() - new Date(doc.newsAt as string).getTime() < NEWS_MAX_AGE_MS;
  if (fresh) return (doc!.news as FhNews[]) ?? [];
  const to = new Date();
  const from = new Date(to.getTime() - 14 * 864e5);
  try {
    const list = await finnhub<FhNews[]>('/company-news', {symbol, from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10)});
    const items = (Array.isArray(list) ? list : []).slice(0, 12).map(n => ({id: n.id, datetime: n.datetime, headline: n.headline, source: n.source, summary: (n.summary || '').slice(0, 400), url: n.url, image: n.image}));
    await (await col('stock_symbols')).updateOne({symbol}, {$set: {news: items, newsAt: new Date()}}, {upsert: true});
    return items;
  } catch {
    return (doc?.news as FhNews[]) ?? [];
  }
}

export async function detail(userEmail: string, symbol: string) {
  const symbolsCol = await col('stock_symbols');
  let doc = await symbolsCol.findOne({symbol});
  if (!doc?.extrasAt) {
    await refreshExtras(symbol).catch(() => undefined);
    doc = await symbolsCol.findOne({symbol});
  }
  const [watchRow, txnRows, snaps, bars, newsItems] = await Promise.all([
    (await col('stock_watch')).findOne({userEmail, symbol}),
    (await col('stock_txns')).find({userEmail, symbol}).toArray(),
    (await col('stock_quotes')).find({symbol, at: {$gte: new Date(Date.now() - 120 * 864e5)}}, {projection: {_id: 0, t: 1, c: 1}}).toArray(),
    (await col('stock_daily')).find({symbol}, {projection: {_id: 0, date: 1, o: 1, h: 1, l: 1, c: 1, pc: 1}}).toArray(),
    news(symbol, doc),
  ]);
  return {
    symbol,
    following: !!watchRow,
    profile: {
      name: doc?.name ?? null,
      logo: doc?.logo ?? null,
      exchange: doc?.exchange ?? null,
      industry: doc?.industry ?? null,
      weburl: doc?.weburl ?? null,
      ipo: doc?.ipo ?? null,
      country: doc?.country ?? null,
      currency: doc?.currency ?? 'USD',
      marketCap: doc?.marketCap ?? null,
      sharesOutstanding: doc?.sharesOutstanding ?? null,
    },
    quote: (doc?.quote as Quote) ?? null,
    quoteAt: doc?.quoteAt ? new Date(doc.quoteAt).toISOString() : null,
    quoteSource: (doc?.quoteSource as 'finnhub' | 'tiingo' | undefined) ?? null,
    metrics: (doc?.metrics as Record<string, number | string>) ?? {},
    recommendations: (doc?.recommendations as FhRecommendation[]) ?? [],
    earnings: (doc?.earnings as FhEarning[]) ?? [],
    peers: (doc?.peers as string[]) ?? [],
    news: newsItems,
    snapshots: snaps.map(s => [s.t as number, s.c as number] as [number, number]).sort((a, b) => a[0] - b[0]),
    daily: bars.sort((a, b) => (a.date as string).localeCompare(b.date as string)),
    notes: (watchRow?.notes as string) ?? '',
    alerts: (watchRow?.alerts as Alert[]) ?? [],
    transactions: txnRows.map(toTxn),
  };
}

/* ─── Writing ─────────────────────────────────────────────────────────── */

export async function follow(userEmail: string, symbol: string, name?: string) {
  const watch = await col('stock_watch');
  if (!(await watch.findOne({userEmail, symbol}))) await watch.insertOne({userEmail, symbol, addedAt: new Date(), notes: '', alerts: []});
  if (name) await (await col('stock_symbols')).updateOne({symbol, name: null}, {$set: {name}});
}

/** Stops following a symbol. With `withTrades`, its transactions go too. */
export async function unfollow(userEmail: string, symbol: string, withTrades: boolean) {
  await (await col('stock_watch')).deleteOne({userEmail, symbol});
  if (withTrades) await (await col('stock_txns')).deleteMany({userEmail, symbol});
}

export async function setNotes(userEmail: string, symbol: string, notes: string) {
  await follow(userEmail, symbol);
  await (await col('stock_watch')).updateOne({userEmail, symbol}, {$set: {notes: notes.slice(0, 5000)}});
}

export async function addAlert(userEmail: string, symbol: string, direction: 'above' | 'below', price: number) {
  await follow(userEmail, symbol);
  const alert: Alert = {id: crypto.randomBytes(6).toString('hex'), direction, price, createdAt: new Date().toISOString()};
  const watch = await col('stock_watch');
  const row = await watch.findOne({userEmail, symbol});
  const alerts = [...((row?.alerts as Alert[]) ?? []), alert].slice(-20);
  await watch.updateOne({userEmail, symbol}, {$set: {alerts}});
  const s = await (await col('stock_symbols')).findOne({symbol}, {projection: {quote: 1}});
  if (s?.quote?.c) await checkAlerts(symbol, s.quote.c);
  return alert;
}

/** Deletes an alert, or with `seen` just clears its "new" badge. */
export async function changeAlert(userEmail: string, symbol: string, id: string, action: 'delete' | 'seen') {
  const watch = await col('stock_watch');
  const row = await watch.findOne({userEmail, symbol});
  if (!row) return;
  const alerts = ((row.alerts as Alert[]) ?? []).flatMap(a => (a.id !== id ? [a] : action === 'delete' ? [] : [{...a, seen: true}]));
  await watch.updateOne({_id: row._id}, {$set: {alerts}});
}

export interface TxnInput {
  symbol: string;
  type: TxnType;
  quantity: number;
  price: number;
  fees: number;
  date: string;
  account: string;
  notes: string;
}

/** Checks and tidies a transaction from the page. Returns an error message or the clean values. */
export function cleanTxn(body: Record<string, unknown>): {error: string} | {value: TxnInput} {
  const symbol = String(body.symbol ?? '').trim().toUpperCase();
  const type = String(body.type ?? '') as TxnType;
  const quantity = Number(body.quantity);
  const price = Number(body.price);
  const fees = body.fees === '' || body.fees == null ? 0 : Number(body.fees);
  const date = String(body.date ?? '');
  if (!SYMBOL_RE.test(symbol)) return {error: 'Enter a valid ticker symbol.'};
  if (!['buy', 'sell', 'dividend', 'split'].includes(type)) return {error: 'Choose buy, sell, dividend or split.'};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return {error: 'Enter the trade date.'};
  if (date > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) return {error: 'The trade date is in the future.'};
  if (type !== 'dividend' && !(quantity > 0)) return {error: type === 'split' ? 'Enter the split ratio, for example 2 for a 2-for-1 split.' : 'Enter how many shares.'};
  if ((type === 'buy' || type === 'sell') && !(price > 0)) return {error: 'Enter the price per share.'};
  if (type === 'dividend' && !(price > 0)) return {error: 'Enter the dividend amount received.'};
  if (!(fees >= 0)) return {error: 'Fees can’t be negative.'};
  return {
    value: {
      symbol,
      type,
      quantity: type === 'dividend' ? 0 : quantity,
      price: type === 'split' ? 0 : price,
      fees: type === 'split' ? 0 : fees,
      date,
      account: String(body.account ?? '').trim().slice(0, 40),
      notes: String(body.notes ?? '').trim().slice(0, 500),
    },
  };
}

export async function userTxns(userEmail: string, symbol: string): Promise<Txn[]> {
  return (await (await col('stock_txns')).find({userEmail, symbol}).toArray()).map(toTxn);
}

export async function addTxn(userEmail: string, input: TxnInput): Promise<Txn> {
  await follow(userEmail, input.symbol);
  const doc = {...input, userEmail, createdAt: new Date()};
  const r = await (await col('stock_txns')).insertOne(doc);
  return toTxn({...doc, _id: r.insertedId});
}

export async function updateTxn(userEmail: string, id: string, input: TxnInput): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const r = await (await col('stock_txns')).updateOne({_id: new ObjectId(id), userEmail}, {$set: {...input, updatedAt: new Date()}});
  return r.matchedCount === 1;
}

export async function deleteTxn(userEmail: string, id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const r = await (await col('stock_txns')).deleteOne({_id: new ObjectId(id), userEmail});
  return r.deletedCount === 1;
}

export async function getTxn(userEmail: string, id: string): Promise<Txn | null> {
  if (!ObjectId.isValid(id)) return null;
  const d = await (await col('stock_txns')).findOne({_id: new ObjectId(id), userEmail});
  return d ? toTxn(d) : null;
}

/** Whether we already store a price for this symbol */
export async function hasQuote(symbol: string) {
  const s = await (await col('stock_symbols')).findOne({symbol}, {projection: {quote: 1}});
  return !!s?.quote?.c;
}
