import type {Closes, Quote} from './calc';
import type {FhEarning, FhMarketStatus, FhRecommendation} from './finnhub';
import type {DailyBar, FinancialYear, PriceTarget} from './yahoo';

/**
 * Datahub: the home server that collects prices, history and company data, so the site doesn't call the
 * providers itself. Set DATAHUB_API_URL (its public Funnel address) and DATAHUB_API_KEY in Vercel.
 * Every call gives up after 2 seconds; callers then fall back to the providers and store nothing.
 */

export class DatahubError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 2000;
const MAX_SYMBOLS = 100;
const MAX_YEARS = 6;

const base = () => (process.env.DATAHUB_API_URL ?? '').trim().replace(/\/+$/, '');
const key = () => (process.env.DATAHUB_API_KEY ?? '').trim();

export const datahubConfigured = () => !!(base() && key());

export async function dh<T>(path: string, init?: {method?: 'GET' | 'POST'; json?: unknown}): Promise<T> {
  if (!datahubConfigured()) throw new DatahubError('Datahub is not set up');
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      method: init?.method ?? 'GET',
      headers: {Authorization: `Bearer ${key()}`, ...(init?.json !== undefined ? {'Content-Type': 'application/json'} : {})},
      body: init?.json !== undefined ? JSON.stringify(init.json) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new DatahubError(`Datahub unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new DatahubError(`Datahub answered ${res.status}`, res.status);
  return (await res.json()) as T;
}

/** A stock as datahub serves it: the same fields the site keeps on stock_symbols */
export interface DhSymbol {
  symbol: string;
  name: string | null;
  logo: string | null;
  exchange: string | null;
  industry: string | null;
  weburl: string | null;
  ipo: string | null;
  country: string | null;
  currency: string;
  marketCap: number | null;
  sharesOutstanding: number | null;
  quote: Quote | null;
  quoteAt: string | null;
  quoteSource: 'finnhub' | 'tiingo' | 'twelvedata' | 'yahoo' | null;
  metrics: Record<string, number | string>;
  fund: Record<string, number>;
  financials: FinancialYear[];
  target: PriceTarget | null;
  fundCurrency: string;
  recommendations: FhRecommendation[];
  earnings: FhEarning[];
  peers: string[];
  historyFrom: string | null;
}
export type DhFx = {usdcad: number; at: string} | null;
type SearchResult = {symbol: string; name: string; type: string; exchange?: string};

const chunks = <T,>(xs: T[], n: number) => Array.from({length: Math.ceil(xs.length / n)}, (_, i) => xs.slice(i * n, i * n + n));
const list = (symbols: string[]) => symbols.map(encodeURIComponent).join(',');

/** The stocks datahub tracks among `symbols` (others are left out), plus the exchange rate and market status */
export async function symbolsFromDatahub(symbols: string[]): Promise<{items: DhSymbol[]; fx: DhFx; market: FhMarketStatus}> {
  if (!symbols.length) {
    const [fx, market] = await Promise.all([dh<DhFx>('/v1/fx'), dh<FhMarketStatus>('/v1/market')]);
    return {items: [], fx, market};
  }
  const parts = await Promise.all(chunks(symbols, MAX_SYMBOLS).map(c => dh<{items: DhSymbol[]; fx: DhFx; market: FhMarketStatus}>(`/v1/symbols?s=${list(c)}`)));
  return {items: parts.flatMap(p => p.items), fx: parts[0].fx, market: parts[0].market};
}

/** One stock with its daily bars and recent 5-minute prices; null when datahub doesn't track it (yet) */
export async function detailFromDatahub(symbol: string): Promise<{doc: DhSymbol; daily: DailyBar[]; snapshots: [number, number][]} | null> {
  try {
    return await dh(`/v1/symbols/${encodeURIComponent(symbol)}`);
  } catch (e) {
    if (e instanceof DatahubError && e.status === 404) return null;
    throw e;
  }
}

// Daily closes change once a day: reuse an answer for a few minutes instead of asking on every page load
const CLOSES_TTL_MS = 5 * 60 * 1000;
const closesCache = new Map<string, {at: number; data: Promise<Closes>}>();
function cachedCloses(path: string): Promise<Closes> {
  const now = Date.now();
  const hit = closesCache.get(path);
  if (hit && now - hit.at < CLOSES_TTL_MS) return hit.data;
  const data = dh<Closes>(path);
  closesCache.set(path, {at: now, data});
  data.catch(() => closesCache.delete(path));
  if (closesCache.size > 100) for (const [k, v] of Array.from(closesCache)) if (now - v.at >= CLOSES_TTL_MS) closesCache.delete(k);
  return data;
}

/** Daily closes since `since` (datahub keeps 5 years; older dates are clamped) */
export async function closesFromDatahub(symbols: string[], since: string): Promise<Closes> {
  if (!symbols.length) return {};
  const floor = new Date(Date.now() - (MAX_YEARS * 365 - 7) * 864e5).toISOString().slice(0, 10);
  const from = since < floor ? floor : since;
  const parts = await Promise.all(chunks(symbols, MAX_SYMBOLS).map(c => cachedCloses(`/v1/closes?s=${list(c)}&since=${from}`)));
  return Object.assign({}, ...parts);
}

export async function searchFromDatahub(q: string): Promise<SearchResult[]> {
  return (await dh<{results: SearchResult[]}>(`/v1/search?q=${encodeURIComponent(q.slice(0, 40))}`)).results;
}

export const fxFromDatahub = () => dh<DhFx>('/v1/fx');

/** Asks datahub to start tracking these symbols (checked and added on its side within a minute or two). Never throws. */
export async function requestSymbols(symbols: string[]): Promise<void> {
  if (!datahubConfigured() || !symbols.length) return;
  await Promise.all(chunks(symbols, 20).map(c => dh('/v1/requests', {method: 'POST', json: {symbols: c}}).catch(() => undefined)));
}
