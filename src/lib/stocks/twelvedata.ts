import type {FhQuote} from './finnhub';

/**
 * Minimal Twelve Data client: the third backup for US prices and the main USD/CAD rate.
 * The key comes from TWELVEDATA_API_KEY and is sent as an Authorization header.
 * Free plan: 8 credits a minute and 800 a day, one credit per symbol; the caller keeps count
 * (store.ts). It doesn't cover Canadian exchanges, which come from Yahoo.
 */
const BASE = 'https://api.twelvedata.com';

export class TwelveDataError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const twelveConfigured = () => !!process.env.TWELVEDATA_API_KEY;

async function twelve<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw new TwelveDataError('TWELVEDATA_API_KEY is not set in the environment.', 500);
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params).toString()}`, {
    headers: {Authorization: `apikey ${key}`},
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  // Errors come as {status: "error", code, message}, sometimes with a 200 status
  const code = body?.status === 'error' ? Number(body.code) || res.status : res.ok ? 0 : res.status;
  if (code === 429) throw new TwelveDataError('Twelve Data’s free limit was reached (8 calls a minute, 800 a day).', 429);
  if (code === 401) throw new TwelveDataError('Twelve Data refused the API key.', 401);
  if (code === 403) throw new TwelveDataError('Twelve Data’s free plan doesn’t include this.', 403);
  if (code) throw new TwelveDataError(body?.message || `Twelve Data returned ${code}.`, code);
  return body as T;
}

interface TdQuote {
  symbol: string;
  timestamp?: number;
  open?: string;
  high?: string;
  low?: string;
  close?: string;
  previous_close?: string;
}

/** Latest price for one US-listed symbol. One credit. */
export async function twelveQuote(symbol: string): Promise<FhQuote> {
  const r = await twelve<TdQuote>('/quote', {symbol});
  const c = Number(r.close);
  if (!c) throw new TwelveDataError(`Twelve Data has no price for ${symbol}.`, 404);
  const pc = Number(r.previous_close) || c;
  return {
    c,
    d: c - pc,
    dp: pc ? ((c - pc) / pc) * 100 : null,
    h: Number(r.high) || c,
    l: Number(r.low) || c,
    o: Number(r.open) || c,
    pc,
    t: r.timestamp || Math.floor(Date.now() / 1000),
  };
}

/** Canadian dollars per US dollar. One credit. */
export async function twelveUsdCad(): Promise<number> {
  const r = await twelve<{rate?: number | string}>('/exchange_rate', {symbol: 'USD/CAD'});
  const rate = Number(r.rate);
  if (!rate) throw new TwelveDataError('Twelve Data has no USD/CAD rate.', 404);
  return rate;
}
