/**
 * Minimal Finnhub client (free-tier endpoints only). The key comes from FINNHUB_API_KEY and is
 * sent as a header, so it never appears in URLs or logs.
 */
const BASE = 'https://finnhub.io/api/v1';

export class FinnhubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const finnhubConfigured = () => !!process.env.FINNHUB_API_KEY;

export async function finnhub<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) throw new FinnhubError('FINNHUB_API_KEY is not set in the environment.', 500);
  const url = `${BASE}${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url, {headers: {'X-Finnhub-Token': key}, cache: 'no-store', signal: AbortSignal.timeout(10_000)});
  if (res.status === 429) throw new FinnhubError('Finnhub rate limit reached. Try again in a minute.', 429);
  if (res.status === 401 || res.status === 403) throw new FinnhubError('Finnhub refused the API key, or this data needs a paid plan.', res.status);
  if (!res.ok) throw new FinnhubError(`Finnhub returned ${res.status}.`, res.status);
  return (await res.json()) as T;
}

export interface FhQuote {c: number; d: number | null; dp: number | null; h: number; l: number; o: number; pc: number; t: number}
export interface FhProfile {
  name?: string; ticker?: string; exchange?: string; finnhubIndustry?: string; logo?: string; weburl?: string;
  ipo?: string; marketCapitalization?: number; shareOutstanding?: number; currency?: string; country?: string;
}
export interface FhMetric {metric?: Record<string, number | string | null>}
export interface FhRecommendation {period: string; strongBuy: number; buy: number; hold: number; sell: number; strongSell: number}
export interface FhEarning {period: string; quarter: number; year: number; actual: number | null; estimate: number | null; surprise: number | null; surprisePercent: number | null}
export interface FhNews {id: number; datetime: number; headline: string; source: string; summary: string; url: string; image: string}
export interface FhSearch {count: number; result: {description: string; displaySymbol: string; symbol: string; type: string}[]}
export interface FhMarketStatus {exchange: string; holiday: string | null; isOpen: boolean; session: string | null; t: number; timezone: string}

/** True when Finnhub returned the all-zero quote it uses for unknown symbols. */
export const emptyQuote = (q: FhQuote | null | undefined) => !q || (!q.c && !q.pc && !q.t);

/** The metrics shown on a stock's page, picked from /stock/metric's long list. */
export const METRIC_KEYS = [
  '52WeekHigh', '52WeekLow', '52WeekHighDate', '52WeekLowDate', 'beta', 'peTTM', 'peNormalizedAnnual', 'epsTTM',
  'dividendYieldIndicatedAnnual', 'currentDividendYieldTTM', 'dividendPerShareAnnual', 'pbAnnual', 'psTTM',
  '10DayAverageTradingVolume', '3MonthAverageTradingVolume', 'netProfitMarginTTM', 'roeTTM', 'revenueGrowthTTMYoy',
  'epsGrowthTTMYoy', '52WeekPriceReturnDaily', 'yearToDatePriceReturnDaily', 'marketCapitalization',
] as const;
