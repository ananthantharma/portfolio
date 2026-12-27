import crypto from 'node:crypto';

import {ObjectId} from 'mongodb';

import {getClientPromise} from '@/lib/mongodb';

import type {Closes, Quote, Txn, TxnType} from './calc';
import {position} from './calc';
import {closesFromDatahub, datahubConfigured, detailFromDatahub, requestSymbols, symbolsFromDatahub} from './datahub';
import {emptyQuote, FhEarning, FhMarketStatus, FhMetric, FhProfile, FhQuote, FhRecommendation, finnhub, finnhubConfigured, FinnhubError, METRIC_KEYS} from './finnhub';
import {tiingoConfigured, TiingoError, tiingoHistory, tiingoQuote} from './tiingo';
import {twelveConfigured, TwelveDataError, twelveQuote, twelveUsdCad} from './twelvedata';
import {DailyBar, FinancialYear, isCanadian, PriceTarget, yahooExtras, yahooHistory, yahooQuote, yahooUsdCad} from './yahoo';

/**
 * Stock tracker storage.
 * - Market data comes from datahub (the home server) when DATAHUB_API_URL and DATAHUB_API_KEY are set;
 *   the providers below are the fallback when it doesn't answer, and what they return is not stored.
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

export interface Alert {
  id: string;
  direction: 'above' | 'below';
  price: number;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
  seen?: boolean;
}

/**
 * Where US prices come from. auto: Finnhub first, then Tiingo, then Twelve Data for whatever is still
 * missing. The others use one service only. Canadian listings always come from Yahoo.
 */
export type PriceMode = 'auto' | 'finnhub' | 'tiingo' | 'twelvedata';
export const PRICE_MODES: PriceMode[] = ['auto', 'finnhub', 'tiingo', 'twelvedata'];
export type QuoteSource = 'finnhub' | 'tiingo' | 'twelvedata' | 'yahoo';
const SOURCE_LABEL: Record<QuoteSource, string> = {finnhub: 'Finnhub', tiingo: 'Tiingo', twelvedata: 'Twelve Data', yahoo: 'Yahoo'};

export interface RefreshResult {
  ok: boolean;
  at: string;
  source: string;
  updated: number;
  failed: {symbol: string; error: string}[];
  message: string;
  mode?: PriceMode;
  sources?: Partial<Record<QuoteSource, number>>;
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
// Accounts already checked since this server started (the check is one query on every visit otherwise)
const seededAccounts = new Set<string>();
export async function ensureSeeded(userEmail: string): Promise<boolean> {
  if (seededAccounts.has(userEmail)) return false;
  const users = await col('stock_users');
  if (await users.findOne({userEmail})) {
    seededAccounts.add(userEmail);
    return false;
  }
  seededAccounts.add(userEmail);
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

/** Which services have a key in the environment (Yahoo needs none) */
export const providers = () => ({finnhub: finnhubConfigured(), tiingo: tiingoConfigured(), twelvedata: twelveConfigured()});

/** Which services an update may use for US prices under this mode */
function sourcesFor(mode: PriceMode) {
  const p = providers();
  const may = (m: PriceMode) => mode === 'auto' || mode === m;
  return {finnhub: p.finnhub && may('finnhub'), tiingo: p.tiingo && may('tiingo'), twelvedata: p.twelvedata && may('twelvedata')};
}

/** Whether US prices can be fetched with the current mode and keys */
export async function pricesReady() {
  const use = sourcesFor(await priceMode());
  return use.finnhub || use.tiingo || use.twelvedata;
}

/*
 * Free-plan allowances, counted here and stopped a little short:
 * Tiingo 50 an hour and 1,000 a New York day; Twelve Data 8 a minute and 800 a UTC day.
 */
type Metered = 'tiingo' | 'twelvedata';
export const LIMITS: Record<Metered, {window: 'hour' | 'minute'; windowCap: number; dayCap: number; windowFree: number; dayFree: number}> = {
  tiingo: {window: 'hour', windowCap: 45, dayCap: 950, windowFree: 50, dayFree: 1000},
  twelvedata: {window: 'minute', windowCap: 7, dayCap: 750, windowFree: 8, dayFree: 800},
};
function windowKeys(p: Metered) {
  const iso = new Date().toISOString();
  return p === 'tiingo' ? {win: iso.slice(0, 13), day: tradingDay(Date.now() / 1000)} : {win: iso.slice(0, 16), day: iso.slice(0, 10)};
}
/** Requests made in the current window (hour or minute) and day */
export async function usage(p: Metered) {
  const u = await meta(`usage_${p}`);
  const k = windowKeys(p);
  return {window: u?.win === k.win ? Number(u.winCount) || 0 : 0, day: u?.day === k.day ? Number(u.dayCount) || 0 : 0};
}
/** How many more requests fit right now */
export async function allowance(p: Metered) {
  const u = await usage(p);
  return Math.max(0, Math.min(LIMITS[p].windowCap - u.window, LIMITS[p].dayCap - u.day));
}
export async function spend(p: Metered, n: number) {
  if (!n) return;
  const u = await usage(p);
  const k = windowKeys(p);
  await setMeta(`usage_${p}`, {win: k.win, winCount: u.window + n, day: k.day, dayCount: u.day + n});
}

/* ─── Exchange rate ───────────────────────────────────────────────────── */

/** Fetches Canadian dollars per US dollar: Twelve Data when it has credits, otherwise Yahoo. */
export async function refreshFx(): Promise<number | null> {
  let rate = 0;
  let source = '';
  if (twelveConfigured() && (await allowance('twelvedata')) > 0) {
    await spend('twelvedata', 1);
    rate = await twelveUsdCad().catch(() => 0);
    if (rate) source = 'twelvedata';
  }
  if (!rate) {
    rate = await yahooUsdCad().catch(() => 0);
    if (rate) source = 'yahoo';
  }
  if (rate) await setMeta('fx', {usdcad: rate, at: new Date(), source});
  return rate || null;
}

/** The stored rate, refreshed when it's more than 12 hours old */
export async function fx(): Promise<{usdcad: number; at: string} | null> {
  const m = await meta('fx');
  if (m?.usdcad && Date.now() - new Date(m.at).getTime() < 12 * 3600e3) return {usdcad: m.usdcad, at: new Date(m.at).toISOString()};
  const rate = await refreshFx().catch(() => null);
  if (rate) return {usdcad: rate, at: new Date().toISOString()};
  return m?.usdcad ? {usdcad: m.usdcad, at: new Date(m.at).toISOString()} : null;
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

/**
 * Keeps a provider's quote. With datahub set up this is only the fallback: just the latest quote on
 * stock_symbols (what the watchlist shows while datahub is away), no snapshots or daily bars.
 */
async function saveQuote(symbol: string, q: FhQuote, src: QuoteSource) {
  const quote: Quote = {c: q.c, d: q.d, dp: q.dp, h: q.h, l: q.l, o: q.o, pc: q.pc, t: q.t};
  const now = new Date();
  await (await col('stock_symbols')).updateOne({symbol}, {$set: {symbol, quote, quoteAt: now, quoteSource: src}, $setOnInsert: {createdAt: now}}, {upsert: true});
  if (q.t && !datahubConfigured()) {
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

/** Finnhub metric names behind each fundamentals figure, best first. Money in millions where noted. */
const FH_FUND: Record<string, string[]> = {
  peTTM: ['peTTM', 'peExclExtraTTM'],
  forwardPE: ['forwardPE'],
  peg: ['pegTTM'],
  ps: ['psTTM'],
  pb: ['pbQuarterly', 'pbAnnual'],
  pfcf: ['pfcfShareTTM'],
  evRevenue: ['evRevenueTTM'],
  evEbitda: ['evEbitdaTTM'],
  grossMargin: ['grossMarginTTM'],
  operatingMargin: ['operatingMarginTTM'],
  netMargin: ['netProfitMarginTTM'],
  roe: ['roeTTM'],
  roa: ['roaTTM'],
  roi: ['roiTTM'],
  revenueGrowthYoy: ['revenueGrowthTTMYoy'],
  revenueGrowth3Y: ['revenueGrowth3Y'],
  revenueGrowth5Y: ['revenueGrowth5Y'],
  epsGrowthYoy: ['epsGrowthTTMYoy'],
  epsGrowth3Y: ['epsGrowth3Y'],
  epsGrowth5Y: ['epsGrowth5Y'],
  currentRatio: ['currentRatioQuarterly', 'currentRatioAnnual'],
  quickRatio: ['quickRatioQuarterly', 'quickRatioAnnual'],
  debtToEquity: ['totalDebt/totalEquityQuarterly', 'totalDebt/totalEquityAnnual'],
  interestCoverage: ['netInterestCoverageTTM'],
  eps: ['epsTTM'],
  revenuePerShare: ['revenuePerShareTTM'],
  bookValuePerShare: ['bookValuePerShareQuarterly', 'bookValuePerShareAnnual'],
  cashPerShare: ['cashPerSharePerShareQuarterly'],
  fcfPerShare: ['fcfPerShareTTM'],
  dividendYield: ['currentDividendYieldTTM', 'dividendYieldIndicatedAnnual'],
  dividendPerShare: ['dividendPerShareAnnual', 'dividendPerShareTTM'],
  payoutRatio: ['payoutRatioTTM'],
  dividendGrowth5Y: ['dividendGrowthRate5Y'],
  beta: ['beta'],
};
const FH_MILLIONS: Record<string, string> = {marketCap: 'marketCapitalization', enterpriseValue: 'enterpriseValue'};

/** Finnhub's figures first (US listings), Yahoo's filling the gaps */
function mergeFund(fh: Record<string, number | string | null> | undefined, y: Record<string, number> | undefined) {
  const out: Record<string, number> = {...(y ?? {})};
  if (fh) {
    for (const [k, names] of Object.entries(FH_FUND)) {
      const v = names.map(n => fh[n]).find(x => typeof x === 'number' && Number.isFinite(x));
      if (typeof v === 'number') out[k] = v;
    }
    for (const [k, n] of Object.entries(FH_MILLIONS)) if (typeof fh[n] === 'number') out[k] = (fh[n] as number) * 1e6;
  }
  return out;
}

/**
 * Company profile, key metrics, fundamentals, analyst ratings, earnings, yearly financials and peers:
 * changes slowly, so daily. US listings use Finnhub with Yahoo filling gaps; Canadian ones use Yahoo.
 * Nothing stored is blanked when a service is out of calls or down.
 */
export async function refreshExtras(symbol: string) {
  const ca = isCanadian(symbol);
  const yahooP = yahooExtras(symbol).catch(() => null);
  let fh: {profile: FhProfile; metric: FhMetric; recs: FhRecommendation[]; earnings: FhEarning[]; peers: string[]} | null = null;
  if (!ca && finnhubConfigured()) {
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
    if (!limited && errors < 5) fh = {profile, metric, recs: Array.isArray(recs) ? recs : [], earnings: Array.isArray(earnings) ? earnings : [], peers: Array.isArray(peers) ? peers : []};
  }
  const y = await yahooP;
  if (!fh && !y) throw new Error('Company data unavailable');

  const metrics: Record<string, number | string | null> = {};
  if (fh?.metric.metric) {
    for (const k of METRIC_KEYS) if (fh.metric.metric[k] != null) metrics[k] = fh.metric.metric[k] as number | string;
  } else if (y) Object.assign(metrics, y.metrics);
  const profile = fh?.profile.name ? fh.profile : null;
  const set: Record<string, unknown> = {
    symbol,
    name: profile?.name || y?.name || null,
    logo: profile?.logo || null,
    exchange: profile?.exchange || y?.exchange || null,
    industry: profile?.finnhubIndustry || y?.industry || null,
    weburl: profile?.weburl || y?.weburl || null,
    ipo: profile?.ipo || null,
    country: profile?.country || y?.country || null,
    currency: ca ? 'CAD' : profile?.currency || 'USD',
    marketCap: profile?.marketCapitalization ?? y?.marketCap ?? null, // millions
    sharesOutstanding: profile?.shareOutstanding ?? y?.sharesOutstanding ?? null, // millions
    metrics,
    recommendations: (fh?.recs.length ? fh.recs : (y?.recommendations ?? [])).slice(0, 6),
    earnings: (fh?.earnings.length ? fh.earnings : (y?.earnings ?? [])).slice(0, 8),
    peers: (fh?.peers ?? []).filter(p => p !== symbol).slice(0, 10),
    fund: mergeFund(fh?.metric.metric, y?.fund),
    extrasAt: new Date(),
  };
  if (y) Object.assign(set, {financials: y.financials, target: y.target, fundCurrency: y.financialCurrency});
  await (await col('stock_symbols')).updateOne({symbol}, {$set: set}, {upsert: true});
}

/* ─── Price history ───────────────────────────────────────────────────── */

const HISTORY_YEARS = 5;

/**
 * Fills in up to `limit` symbols' daily bars for the last 5 years, once per symbol: from Tiingo for US
 * listings while it has calls left, otherwise (and for Canadian listings) from Yahoo. Days already
 * stored are kept as they are.
 */
export async function backfillHistory(symbols: string[], limit: number, deadline = Infinity): Promise<number> {
  if (limit <= 0 || !symbols.length) return 0;
  const symbolsCol = await col('stock_symbols');
  const docs = await symbolsCol.find({symbol: {$in: symbols}}, {projection: {symbol: 1, historyAt: 1}}).toArray();
  const done = new Set(docs.filter(d => d.historyAt).map(d => d.symbol as string));
  const todo = symbols.filter(s => !done.has(s)).slice(0, limit);
  const fromDate = new Date();
  fromDate.setFullYear(fromDate.getFullYear() - HISTORY_YEARS);
  const from = fromDate.toISOString().slice(0, 10);
  const daily = await col('stock_daily');
  let filled = 0;
  for (const symbol of todo) {
    if (Date.now() > deadline) break;
    let bars: DailyBar[] = [];
    let src = '';
    if (!isCanadian(symbol) && tiingoConfigured() && (await allowance('tiingo')) > 0) {
      await spend('tiingo', 1);
      bars = await tiingoHistory(symbol, from).catch(() => []);
      if (bars.length) src = 'tiingo';
    }
    if (!bars.length) {
      bars = await yahooHistory(symbol, from).catch(() => []);
      if (bars.length) src = 'yahoo';
    }
    if (!bars.length) continue;
    const have = new Set((await daily.find({symbol}, {projection: {date: 1}}).toArray()).map(d => d.date as string));
    const now = new Date();
    const rows: Record<string, unknown>[] = [];
    let prev = 0;
    for (const b of bars) {
      if (!have.has(b.date)) rows.push({symbol, date: b.date, o: b.o, h: b.h, l: b.l, c: b.c, ac: b.ac, pc: prev || b.o, src, updatedAt: now});
      prev = b.c;
    }
    if (rows.length) await daily.insertMany(rows, {ordered: false});
    await symbolsCol.updateOne({symbol}, {$set: {historyAt: now, historyFrom: bars[0].date, historySource: src}}, {upsert: true});
    filled++;
  }
  return filled;
}

/** Adds what one service said about a symbol to what earlier ones said */
const addError = (errors: Map<string, string>, symbol: string, src: QuoteSource, msg: string) => {
  const before = errors.get(symbol);
  errors.set(symbol, before ? `${before}. ${SOURCE_LABEL[src]}: ${msg}` : src === 'finnhub' ? msg : `${SOURCE_LABEL[src]}: ${msg}`);
};

/**
 * Pulls the latest quote for every followed symbol (or just `only`) and stores it, then the USD/CAD
 * rate, company facts for the few symbols whose facts are oldest, and 5-year history for a few
 * symbols that don't have it yet.
 * US listings: Finnhub first (60 calls a minute); in automatic mode whatever it couldn't price
 * (out of calls, down, unknown symbol) goes to Tiingo, then Twelve Data, within their allowances.
 * Canadian listings: Yahoo.
 */
export async function refreshPrices(source: 'cron' | 'manual' | 'auto' | 'add', only?: string[], extrasLimit = 3): Promise<RefreshResult> {
  const started = Date.now();
  const at = new Date(started).toISOString();
  if (!(await takeLock())) {
    return {ok: false, at, source, updated: 0, failed: [], message: 'An update is already running. Try again in a moment.'};
  }
  try {
    const symbols = only?.length ? only : await trackedSymbols();
    const mode = await priceMode();

    // Datahub collects the prices: check alerts against them and store nothing else
    if (datahubConfigured() && source !== 'add') {
      const remote = await symbolsFromDatahub(symbols).catch(e => {
        console.warn('datahub unavailable, using the providers:', errText(e));
        return null;
      });
      if (remote) {
        const have = new Set<string>();
        for (const d of remote.items) {
          if (!d.quote?.c) continue;
          have.add(d.symbol);
          await checkAlerts(d.symbol, d.quote.c);
        }
        const missing = symbols.filter(s => !have.has(s));
        if (missing.length) await requestSymbols(missing);
        let message = 'Prices from datahub.';
        if (missing.length) message += ` ${missing.length} not there yet (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''}); datahub was asked to add ${missing.length === 1 ? 'it' : 'them'}.`;
        const result: RefreshResult = {ok: true, at, source, updated: have.size, failed: [], message, mode};
        await setMeta('lastRefresh', {result});
        return result;
      }
    }

    const use = sourcesFor(mode);
    const errors = new Map<string, string>();
    const sources: Record<QuoteSource, number> = {finnhub: 0, tiingo: 0, twelvedata: 0, yahoo: 0};
    const canadian = symbols.filter(isCanadian);
    let pending = symbols.filter(s => !isCanadian(s));
    let fhLimited = false;
    const skipped: string[] = [];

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

    // Backups with small free allowances: as many as fit, stopping if the service refuses
    const backup = async (p: Metered, fetchQuote: (s: string) => Promise<FhQuote>, isFatal: (e: unknown) => boolean) => {
      if (!pending.length) return;
      const room = await allowance(p);
      const batch = pending.slice(0, room);
      if (pending.length > room) skipped.push(SOURCE_LABEL[p]);
      for (const symbol of pending.slice(room)) addError(errors, symbol, p, 'Skipped: free allowance used up');
      let calls = 0;
      let stop = '';
      const left: string[] = pending.slice(room);
      await mapLimit(batch, 4, async symbol => {
        if (stop) {
          left.push(symbol);
          addError(errors, symbol, p, stop);
          return;
        }
        calls++;
        try {
          await saveQuote(symbol, await fetchQuote(symbol), p);
          sources[p]++;
          errors.delete(symbol);
        } catch (e) {
          if (isFatal(e)) stop = errText(e);
          left.push(symbol);
          addError(errors, symbol, p, errText(e));
        }
      });
      await spend(p, calls);
      pending = left;
    };
    if (use.tiingo) await backup('tiingo', tiingoQuote, e => e instanceof TiingoError && [401, 429, 500].includes(e.status));
    if (use.twelvedata) await backup('twelvedata', twelveQuote, e => e instanceof TwelveDataError && [401, 429, 500].includes(e.status));
    if (!use.finnhub && !use.tiingo && !use.twelvedata) for (const s of pending) errors.set(s, 'No US price source is set up');

    await mapLimit(canadian, 4, async symbol => {
      try {
        await saveQuote(symbol, await yahooQuote(symbol), 'yahoo');
        sources.yahoo++;
      } catch (e) {
        errors.set(symbol, errText(e));
      }
    });

    if (source !== 'add') await refreshFx().catch(() => null);

    // Company data and history: datahub's job when it's set up, even while it's away
    if (extrasLimit > 0 && !datahubConfigured()) {
      const docs = await (await col('stock_symbols')).find({symbol: {$in: symbols}}, {projection: {symbol: 1, extrasAt: 1}}).toArray();
      const at0 = new Map(docs.map(d => [d.symbol as string, d.extrasAt ? new Date(d.extrasAt).getTime() : 0]));
      const stale = symbols
        .filter(s => Date.now() - (at0.get(s) ?? 0) > EXTRAS_MAX_AGE_MS)
        .filter(s => isCanadian(s) || !fhLimited)
        .sort((a, b) => (at0.get(a) ?? 0) - (at0.get(b) ?? 0))
        .slice(0, extrasLimit);
      for (const s of stale) await refreshExtras(s).catch(() => undefined);
    }

    // Five years of daily prices for a few symbols each update, while time allows
    if (source !== 'add' && !datahubConfigured()) await backfillHistory(symbols, 6, started + 40_000).catch(() => 0);

    const updated = Object.values(sources).reduce((a, b) => a + b, 0);
    const failed = Array.from(errors, ([symbol, error]) => ({symbol, error}));
    const used = (Object.keys(sources) as QuoteSource[]).filter(k => sources[k] > 0);
    let message = failed.length ? `Updated ${updated} of ${symbols.length}.` : `Updated ${updated} ${updated === 1 ? 'stock' : 'stocks'}.`;
    if (used.length > 1 || (used.length === 1 && used[0] !== 'finnhub')) message += ` From ${used.map(k => `${SOURCE_LABEL[k]} ${sources[k]}`).join(', ')}.`;
    if (fhLimited) message += sources.tiingo || sources.twelvedata ? ' Finnhub was out of calls, so backups filled in.' : ' Finnhub was out of calls; the rest update next time.';
    if (skipped.length) message += ` ${skipped.join(' and ')} ran out of free calls.`;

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
  const rows = await (await col('stock_daily')).find(filter, {projection: {symbol: 1, date: 1, c: 1, ac: 1}}).toArray();
  const out: Closes = {};
  // The split-adjusted close rides along only where it differs (before a split), for the trend charts
  for (const r of rows) (out[r.symbol] ??= []).push(typeof r.ac === 'number' && Math.abs(r.ac - r.c) > 1e-9 ? [r.date, r.c, r.ac] : [r.date, r.c]);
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
  /** Your position in the watchlist when you've arranged it yourself */
  order: number | null;
  /** Latest analyst ratings count */
  rating: FhRecommendation | null;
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
  // Closes back to the first trade (portfolio chart) or 13 months (sparklines, ranges), whichever is earlier
  const yearAgo = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  const since = txns.reduce((m, t) => (t.date < m ? t.date : m), yearAgo);
  // Datahub first; symbols it doesn't track yet (and everything, when it doesn't answer) come from MongoDB
  const remote = datahubConfigured()
    ? await Promise.all([symbolsFromDatahub(symbols), closesFromDatahub(symbols, since)]).catch(e => {
        console.warn('datahub unavailable, using stored data:', errText(e));
        return null;
      })
    : null;
  // A stock datahub only just added has no price until its next collection: show the stored one until then
  const remoteDocs = new Map((remote?.[0].items ?? []).filter(d => d.quote).map(d => [d.symbol, d]));
  const remoteKnown = new Set((remote?.[0].items ?? []).map(d => d.symbol));
  const local = remote ? symbols.filter(s => !remoteDocs.has(s)) : symbols;
  const unknown = local.filter(sym => !remoteKnown.has(sym));
  if (remote && unknown.length) await requestSymbols(unknown);
  const [symDocs, localCloses, rate] = await Promise.all([
    local.length ? (await col('stock_symbols')).find({symbol: {$in: local}}, {projection: {symbol: 1, name: 1, logo: 1, industry: 1, quote: 1, quoteAt: 1, recommendations: 1}}).toArray() : [],
    dailyCloses(local, since),
    remote?.[0].fx ? remote[0].fx : fx(),
  ]);
  const closes: Closes = {...localCloses, ...(remote?.[1] ?? {})};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Doc = Record<string, any>;
  const bySym = new Map<string, Doc>([...symDocs.map(d => [d.symbol as string, d] as [string, Doc]), ...Array.from(remoteDocs, ([k, d]) => [k, d as unknown as Doc] as [string, Doc])]);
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
      order: typeof w?.order === 'number' ? w.order : null,
      rating: ((s?.recommendations as FhRecommendation[] | undefined) ?? [])[0] ?? null,
    };
  });
  return {
    items,
    transactions: txns,
    closes,
    lastRefresh: last,
    market: remote
      ? {...remote[0].market, checkedAt: new Date().toISOString()}
      : market
        ? {...(market.status as FhMarketStatus), checkedAt: new Date(market.at).toISOString()}
        : null,
    fx: rate,
  };
}

export async function detail(userEmail: string, symbol: string) {
  // Datahub first (null: it doesn't track the symbol yet, so ask it to; undefined: it didn't answer)
  const remote = datahubConfigured() ? await detailFromDatahub(symbol).catch(() => undefined) : undefined;
  if (remote === null) await requestSymbols([symbol]);
  const symbolsCol = await col('stock_symbols');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let doc: Record<string, any> | null = remote ? (remote.doc as unknown as Record<string, unknown>) : await symbolsCol.findOne({symbol});
  // First visit since fundamentals or history were added: fetch them now (not when datahub serves the site)
  if (!remote && !datahubConfigured() && (!doc?.extrasAt || !doc?.fund || !doc?.historyAt)) {
    await Promise.all([
      !doc?.extrasAt || !doc?.fund ? refreshExtras(symbol).catch(() => undefined) : null,
      !doc?.historyAt ? backfillHistory([symbol], 1).catch(() => 0) : null,
    ]);
    doc = await symbolsCol.findOne({symbol});
  }
  const [watchRow, txnRows, snaps, bars] = await Promise.all([
    (await col('stock_watch')).findOne({userEmail, symbol}),
    (await col('stock_txns')).find({userEmail, symbol}).toArray(),
    remote
      ? remote.snapshots.map(([t, c]) => ({t, c}) as Record<string, unknown>)
      : (await col('stock_quotes')).find({symbol, at: {$gte: new Date(Date.now() - 120 * 864e5)}}, {projection: {_id: 0, t: 1, c: 1}}).toArray(),
    remote
      ? (remote.daily as unknown as Record<string, unknown>[])
      : (await col('stock_daily')).find({symbol}, {projection: {_id: 0, date: 1, o: 1, h: 1, l: 1, c: 1, ac: 1, pc: 1}}).toArray(),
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
    quoteSource: (doc?.quoteSource as QuoteSource | undefined) ?? null,
    currency: isCanadian(symbol) ? 'CAD' : 'USD',
    metrics: (doc?.metrics as Record<string, number | string>) ?? {},
    fund: (doc?.fund as Record<string, number>) ?? {},
    financials: (doc?.financials as FinancialYear[]) ?? [],
    target: (doc?.target as PriceTarget) ?? null,
    fundCurrency: (doc?.fundCurrency as string) ?? (isCanadian(symbol) ? 'CAD' : 'USD'),
    historyFrom: (doc?.historyFrom as string) ?? null,
    recommendations: (doc?.recommendations as FhRecommendation[]) ?? [],
    earnings: (doc?.earnings as FhEarning[]) ?? [],
    peers: (doc?.peers as string[]) ?? [],
    snapshots: snaps.map(s => [s.t as number, s.c as number] as [number, number]).sort((a, b) => a[0] - b[0]),
    daily: bars.sort((a, b) => (a.date as string).localeCompare(b.date as string)),
    notes: (watchRow?.notes as string) ?? '',
    alerts: (watchRow?.alerts as Alert[]) ?? [],
    transactions: txnRows.map(toTxn),
  };
}

/* ─── Writing ─────────────────────────────────────────────────────────── */

/** Saves the watchlist order you arranged: each listed symbol gets its position. */
export async function saveOrder(userEmail: string, symbols: string[]) {
  const watch = await col('stock_watch');
  await Promise.all(symbols.map((symbol, i) => watch.updateOne({userEmail, symbol}, {$set: {order: i}})));
}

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

/* ─── Ticker changes ──────────────────────────────────────────────────── */

/** The first sale (by date) of more shares than were held that day, or null when every sale is covered. */
export function firstOversell(txns: Txn[]): Txn | null {
  const sells = txns.filter(t => t.type === 'sell').sort((x, y) => x.date.localeCompare(y.date));
  for (const s of sells) {
    const held = position(txns.filter(t => t !== s), null, s.date).shares;
    if (s.quantity > held + 1e-9) return s;
  }
  return null;
}

/** Fetches a first price for a ticker that has none yet; a failure only means waiting for the next refresh. */
export async function priceIfMissing(symbol: string) {
  if (await hasQuote(symbol)) return;
  await refreshPrices('add', [symbol], 0).catch(() => null);
}

/**
 * Moves the user's trades from one ticker to another (a company that changed its ticker), in every
 * portfolio or only `account`. Once the old ticker has no trades left, its watchlist entry (notes,
 * alerts, place in the list) moves too, joining the new ticker's if there is one. Returns how many moved.
 */
export async function renameSymbol(userEmail: string, from: string, to: string, account?: string): Promise<number> {
  const txns = await col('stock_txns');
  const filter: Record<string, unknown> = {userEmail, symbol: from};
  if (account !== undefined) filter.account = account;
  const r = await txns.updateMany(filter, {$set: {symbol: to, updatedAt: new Date()}});
  if (!r.modifiedCount) return 0;
  const watch = await col('stock_watch');
  const old = await watch.findOne({userEmail, symbol: from});
  if (old && !(await txns.findOne({userEmail, symbol: from}, {projection: {_id: 1}}))) {
    const cur = await watch.findOne({userEmail, symbol: to});
    if (!cur) await watch.updateOne({_id: old._id}, {$set: {symbol: to}});
    else {
      const notes = [cur.notes, old.notes].filter(n => typeof n === 'string' && n.trim()).join('\n\n').slice(0, 5000);
      const alerts = [...((cur.alerts as Alert[]) ?? []), ...((old.alerts as Alert[]) ?? [])].slice(-20);
      await watch.updateOne({_id: cur._id}, {$set: {notes, alerts, ...(cur.order === undefined && old.order !== undefined ? {order: old.order} : {})}});
      await watch.deleteOne({_id: old._id});
    }
  }
  await follow(userEmail, to);
  return r.modifiedCount;
}

/* ─── Importing a history ─────────────────────────────────────────────── */

/** Every trade of the user's in these symbols, any portfolio. */
export async function userTxnsFor(userEmail: string, symbols: string[]): Promise<Txn[]> {
  if (!symbols.length) return [];
  return (await (await col('stock_txns')).find({userEmail, symbol: {$in: symbols}}).toArray()).map(toTxn);
}

/** Which of these import keys are already stored (a row imported before). */
export async function importedKeys(userEmail: string, keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const rows = await (await col('stock_txns')).find({userEmail, importKey: {$in: keys}}, {projection: {importKey: 1}}).toArray();
  return new Set(rows.map(r => r.importKey as string));
}

/** Saves imported trades (already checked) and follows their symbols. */
export async function importTrades(
  userEmail: string,
  trades: {importKey: string; symbol: string; name: string; type: TxnType; quantity: number; price: number; fees: number; date: string; account: string; notes: string}[],
): Promise<number> {
  if (!trades.length) return 0;
  const names = new Map<string, string>();
  for (const t of trades) if (!names.has(t.symbol)) names.set(t.symbol, t.name);
  for (const [symbol, name] of Array.from(names)) await follow(userEmail, symbol, name || undefined);
  const now = new Date();
  const docs = trades.map(t => ({
    symbol: t.symbol,
    type: t.type,
    quantity: t.quantity,
    price: t.price,
    fees: t.fees,
    date: t.date,
    account: t.account,
    notes: t.notes,
    importKey: t.importKey,
    userEmail,
    createdAt: now,
  }));
  const r = await (await col('stock_txns')).insertMany(docs);
  return r.insertedCount;
}

/** Whether we already store a price for this symbol */
export async function hasQuote(symbol: string) {
  const s = await (await col('stock_symbols')).findOne({symbol}, {projection: {quote: 1}});
  return !!s?.quote?.c;
}
