import type {FhQuote} from './finnhub';

/**
 * Minimal Tiingo client, the backup price source. The key comes from TIINGO_API_KEY and is sent
 * as an Authorization header, so it never appears in URLs or logs.
 * Free plan: 50 requests an hour and 1,000 a day; the caller keeps count (store.ts).
 * Tiingo writes share classes with a dash (BRK-B) where Finnhub and this app use a dot (BRK.B).
 */
const BASE = 'https://api.tiingo.com';

export class TiingoError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const tiingoConfigured = () => !!process.env.TIINGO_API_KEY;

const toTiingo = (symbol: string) => symbol.replace(/\./g, '-').toLowerCase();

async function tiingo<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const key = process.env.TIINGO_API_KEY;
  if (!key) throw new TiingoError('TIINGO_API_KEY is not set in the environment.', 500);
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ''}`, {
    headers: {Authorization: `Token ${key}`, 'Content-Type': 'application/json'},
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  // Tiingo explains refusals in {detail: "..."}, sometimes with a 200 status
  const detail = body && !Array.isArray(body) && typeof body.detail === 'string' ? (body.detail as string) : '';
  if (res.status === 429 || /allocation|rate limit|run over/i.test(detail)) throw new TiingoError('Tiingo’s free limit was reached (50 calls an hour, 1,000 a day).', 429);
  if (res.status === 401 || res.status === 403 || /token|authori/i.test(detail)) throw new TiingoError('Tiingo refused the API key.', 401);
  if (res.status === 404 || /not found/i.test(detail)) throw new TiingoError('Tiingo doesn’t know this symbol.', 404);
  if (!res.ok || detail) throw new TiingoError(detail || `Tiingo returned ${res.status}.`, res.status);
  return body as T;
}

interface TgIex {
  ticker: string;
  timestamp?: string | null;
  lastSaleTimestamp?: string | null;
  last?: number | null;
  tngoLast?: number | null;
  prevClose?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
}

/** Tiingo's top-of-book row in the same shape as a Finnhub quote. */
function toQuote(r: TgIex): FhQuote | null {
  const pc = r.prevClose || null;
  const c = r.tngoLast || r.last || pc;
  if (!c) return null;
  const ts = Date.parse(r.lastSaleTimestamp || r.timestamp || '');
  const o = r.open || c;
  const d = pc ? c - pc : null;
  return {
    c,
    d,
    dp: pc && d != null ? (d / pc) * 100 : null,
    h: r.high || Math.max(c, o),
    l: r.low || Math.min(c, o),
    o,
    pc: pc ?? c,
    t: Math.floor((Number.isFinite(ts) ? ts : Date.now()) / 1000),
  };
}

/** Latest price for one US-listed symbol. One request. */
export async function tiingoQuote(symbol: string): Promise<FhQuote> {
  const rows = await tiingo<TgIex[]>(`/iex/${encodeURIComponent(toTiingo(symbol))}`);
  const q = Array.isArray(rows) && rows[0] ? toQuote(rows[0]) : null;
  if (!q) throw new TiingoError(`Tiingo has no price for ${symbol}.`, 404);
  return q;
}

interface TgSearch {
  ticker: string;
  name: string;
  assetType: string;
  isActive: boolean;
  countryCode?: string;
}

/** Finds active stocks and ETFs by ticker or name. One request. */
export async function tiingoSearch(query: string) {
  const rows = await tiingo<TgSearch[]>('/tiingo/utilities/search', {query});
  return (Array.isArray(rows) ? rows : [])
    .filter(r => r.isActive !== false && ['Stock', 'ETF'].includes(r.assetType) && !r.ticker.includes('-') && (!r.countryCode || r.countryCode === 'US'))
    .map(r => ({symbol: r.ticker.toUpperCase(), name: r.name, type: r.assetType === 'ETF' ? 'ETP' : 'Common Stock'}));
}
