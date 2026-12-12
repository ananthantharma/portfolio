import YahooFinance from 'yahoo-finance2';
import type {QuoteSummaryResult} from 'yahoo-finance2/esm/src/modules/quoteSummary-iface';

import type {FhEarning, FhQuote, FhRecommendation} from './finnhub';

/**
 * Yahoo Finance through yahoo-finance2 (no key). Used for Canadian listings (RY.TO, ABC.V), which
 * the free Finnhub, Tiingo and Twelve Data plans don't cover; for the USD/CAD rate when Twelve
 * Data isn't available; and for daily history when Tiingo can't supply it.
 * It's an unofficial service, so every caller treats failures as normal.
 */
const yf = new YahooFinance({suppressNotices: ['yahooSurvey'], validation: {logErrors: false}});
// Yahoo's answers often miss fields the library's schema expects; take what's there
const loose = {validateResult: false} as const;

interface YQuote {
  regularMarketPrice?: number;
  regularMarketPreviousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketOpen?: number;
  regularMarketTime?: Date | string | number;
}
interface YChart {
  quotes?: {date?: Date | string; open?: number | null; high?: number | null; low?: number | null; close?: number | null}[];
  events?: {splits?: {date: Date | string; numerator: number; denominator: number}[]};
}
interface YSearch {
  quotes?: Record<string, unknown>[];
}
const isoDay = (d: Date | string | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const isCanadian = (symbol: string) => /\.(TO|V|NE|CN)$/i.test(symbol);

export async function yahooQuote(symbol: string): Promise<FhQuote> {
  const r = (await yf.quote(symbol, {}, loose)) as YQuote;
  const c = r?.regularMarketPrice;
  if (!c) throw new Error(`Yahoo has no price for ${symbol}.`);
  const pc = r.regularMarketPreviousClose ?? c;
  const time = r.regularMarketTime ? new Date(r.regularMarketTime).getTime() || Date.now() : Date.now();
  return {
    c,
    d: c - pc,
    dp: pc ? ((c - pc) / pc) * 100 : null,
    h: r.regularMarketDayHigh ?? c,
    l: r.regularMarketDayLow ?? c,
    o: r.regularMarketOpen ?? c,
    pc,
    t: Math.floor(time / 1000),
  };
}

/** Canadian dollars per US dollar */
export async function yahooUsdCad(): Promise<number> {
  const r = (await yf.quote('CAD=X', {}, loose)) as YQuote;
  if (!r?.regularMarketPrice) throw new Error('Yahoo has no USD/CAD rate.');
  return r.regularMarketPrice;
}

export interface DailyBar {
  date: string;
  o: number;
  h: number;
  l: number;
  /** Price as traded that day */
  c: number;
  /** Close adjusted for later splits, for price charts */
  ac: number;
}

/**
 * Daily bars since `from` (YYYY-MM-DD). Yahoo's prices are split-adjusted, so they're turned back
 * into the prices actually traded, which is what trades and split entries in the tracker use.
 */
export async function yahooHistory(symbol: string, from: string): Promise<DailyBar[]> {
  const r = (await yf.chart(symbol, {period1: from, interval: '1d', events: 'split'}, loose)) as YChart;
  const splits = (r.events?.splits ?? []).map(s => ({day: isoDay(s.date), ratio: s.numerator / (s.denominator || 1)}));
  const bars: DailyBar[] = [];
  for (const q of r.quotes ?? []) {
    if (q.close == null || !q.date) continue;
    const date = isoDay(q.date);
    const later = splits.reduce((f, s) => (s.day > date ? f * s.ratio : f), 1);
    bars.push({date, o: (q.open ?? q.close) * later, h: (q.high ?? q.close) * later, l: (q.low ?? q.close) * later, c: q.close * later, ac: q.close});
  }
  return bars;
}

const YAHOO_US = new Set(['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS', 'NAS', 'NYS']);

/** Stocks and ETFs matching a name or ticker; `canadianOnly` keeps Canadian listings. */
export async function yahooSearch(query: string, canadianOnly: boolean) {
  const r = (await yf.search(query, {quotesCount: 12, newsCount: 0}, loose)) as YSearch;
  return (r.quotes ?? [])
    .filter(q => typeof q.symbol === 'string' && ['EQUITY', 'ETF'].includes(String(q.quoteType)))
    .map(q => ({...q, symbol: String(q.symbol)}) as Record<string, unknown> & {symbol: string})
    .filter(q => (isCanadian(q.symbol) ? true : !canadianOnly && YAHOO_US.has(String(q.exchange)) && !q.symbol.includes('.')))
    .map(q => ({
      symbol: q.symbol.toUpperCase(),
      name: String(q.longname || q.shortname || q.symbol),
      type: q.quoteType === 'ETF' ? 'ETP' : 'Common Stock',
      exchange: isCanadian(q.symbol) ? String(q.exchDisp || 'Canada') : '',
    }));
}

export interface FinancialYear {
  year: string;
  revenue?: number;
  grossProfit?: number;
  operatingIncome?: number;
  netIncome?: number;
  ebitda?: number;
  freeCashFlow?: number;
  operatingCashFlow?: number;
  totalDebt?: number;
  cash?: number;
  equity?: number;
}

export interface PriceTarget {
  mean: number | null;
  high: number | null;
  low: number | null;
  analysts: number | null;
  rating: string | null;
}

/** The last few fiscal years of income, cash flow and balance sheet totals */
async function yahooFinancials(symbol: string): Promise<FinancialYear[]> {
  const from = `${new Date().getFullYear() - 6}-01-01`;
  const rows = (await yf.fundamentalsTimeSeries(symbol, {period1: from, type: 'annual', module: 'all'}, loose)) as unknown as Record<string, unknown>[];
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return (Array.isArray(rows) ? rows : [])
    .map(r => {
      const d = r.date instanceof Date ? r.date : new Date(String(r.date ?? ''));
      return {
        year: Number.isNaN(d.getTime()) ? '' : String(d.getUTCFullYear()),
        revenue: n(r.totalRevenue) ?? n(r.operatingRevenue),
        grossProfit: n(r.grossProfit),
        operatingIncome: n(r.operatingIncome),
        netIncome: n(r.netIncome) ?? n(r.netIncomeCommonStockholders),
        ebitda: n(r.EBITDA) ?? n(r.normalizedEBITDA),
        freeCashFlow: n(r.freeCashFlow),
        operatingCashFlow: n(r.operatingCashFlow),
        totalDebt: n(r.totalDebt),
        cash: n(r.cashAndCashEquivalents),
        equity: n(r.stockholdersEquity),
      };
    })
    .filter(r => r.year && (r.revenue != null || r.netIncome != null))
    .slice(-5);
}

/**
 * Company facts, key numbers, fundamentals, analyst ratings and price target, recent earnings and
 * yearly financials. Ratings and earnings come in the shapes Finnhub uses.
 */
export async function yahooExtras(symbol: string) {
  const [s, financials] = await Promise.all([
    yf.quoteSummary(symbol, {modules: ['assetProfile', 'summaryDetail', 'defaultKeyStatistics', 'recommendationTrend', 'earningsHistory', 'price', 'financialData']}, loose) as Promise<QuoteSummaryResult>,
    yahooFinancials(symbol).catch(() => [] as FinancialYear[]),
  ]);
  const sd = s.summaryDetail;
  const ks = s.defaultKeyStatistics;
  const fd = s.financialData;
  const metrics: Record<string, number> = {};
  const put = (k: string, v: unknown, scale = 1) => {
    if (typeof v === 'number' && Number.isFinite(v)) metrics[k] = v * scale;
  };
  put('52WeekHigh', sd?.fiftyTwoWeekHigh);
  put('52WeekLow', sd?.fiftyTwoWeekLow);
  put('beta', sd?.beta);
  put('peTTM', sd?.trailingPE);
  put('epsTTM', ks?.trailingEps);
  put('dividendYieldIndicatedAnnual', sd?.dividendYield, 100);
  put('pbAnnual', ks?.priceToBook);
  put('10DayAverageTradingVolume', sd?.averageVolume10days, 1e-6); // Finnhub reports millions
  put('netProfitMarginTTM', fd?.profitMargins, 100);
  put('roeTTM', fd?.returnOnEquity, 100);
  put('revenueGrowthTTMYoy', fd?.revenueGrowth, 100);
  put('52WeekPriceReturnDaily', ks?.['52WeekChange'], 100);
  const trend = s.recommendationTrend?.trend ?? [];
  const today = new Date();
  const recommendations: FhRecommendation[] = trend.map((t, i) => ({
    period: new Date(today.getFullYear(), today.getMonth() - i, 1).toISOString().slice(0, 10),
    strongBuy: t.strongBuy ?? 0,
    buy: t.buy ?? 0,
    hold: t.hold ?? 0,
    sell: t.sell ?? 0,
    strongSell: t.strongSell ?? 0,
  }));
  const earnings: FhEarning[] = (s.earningsHistory?.history ?? [])
    .filter(e => e.quarter instanceof Date)
    .map(e => {
      const d = e.quarter as Date;
      return {
        period: d.toISOString().slice(0, 10),
        quarter: Math.floor(d.getUTCMonth() / 3) + 1,
        year: d.getUTCFullYear(),
        actual: e.epsActual ?? null,
        estimate: e.epsEstimate ?? null,
        surprise: e.epsDifference ?? null,
        surprisePercent: e.surprisePercent != null ? e.surprisePercent * 100 : null,
      };
    })
    .sort((a, b) => b.period.localeCompare(a.period));
  const fund: Record<string, number> = {};
  const f = (k: string, v: unknown, scale = 1) => {
    if (typeof v === 'number' && Number.isFinite(v)) fund[k] = v * scale;
  };
  f('marketCap', s.price?.marketCap);
  f('enterpriseValue', ks?.enterpriseValue);
  f('peTTM', sd?.trailingPE);
  f('forwardPE', ks?.forwardPE ?? sd?.forwardPE);
  f('peg', ks?.pegRatio);
  f('ps', sd?.priceToSalesTrailing12Months);
  f('pb', ks?.priceToBook);
  f('evRevenue', ks?.enterpriseToRevenue);
  f('evEbitda', ks?.enterpriseToEbitda);
  f('grossMargin', fd?.grossMargins, 100);
  f('operatingMargin', fd?.operatingMargins, 100);
  f('netMargin', fd?.profitMargins, 100);
  f('roe', fd?.returnOnEquity, 100);
  f('roa', fd?.returnOnAssets, 100);
  f('revenueGrowthYoy', fd?.revenueGrowth, 100);
  f('epsGrowthYoy', fd?.earningsGrowth, 100);
  f('currentRatio', fd?.currentRatio);
  f('quickRatio', fd?.quickRatio);
  f('debtToEquity', fd?.debtToEquity, 0.01); // Yahoo gives a percentage
  f('totalCash', fd?.totalCash);
  f('totalDebt', fd?.totalDebt);
  f('freeCashFlow', fd?.freeCashflow);
  f('operatingCashFlow', fd?.operatingCashflow);
  f('eps', ks?.trailingEps);
  f('forwardEps', ks?.forwardEps);
  f('revenuePerShare', fd?.revenuePerShare);
  f('bookValuePerShare', ks?.bookValue);
  f('cashPerShare', fd?.totalCashPerShare);
  f('dividendYield', sd?.dividendYield, 100);
  f('dividendPerShare', sd?.dividendRate);
  f('payoutRatio', sd?.payoutRatio, 100);
  f('fiveYearAvgYield', sd?.fiveYearAvgDividendYield); // already a percentage
  f('beta', sd?.beta);
  f('insiders', ks?.heldPercentInsiders, 100);
  f('institutions', ks?.heldPercentInstitutions, 100);
  f('shortFloat', ks?.shortPercentOfFloat, 100);
  f('shortRatio', ks?.shortRatio);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const target: PriceTarget = {
    mean: num(fd?.targetMeanPrice),
    high: num(fd?.targetHighPrice),
    low: num(fd?.targetLowPrice),
    analysts: num(fd?.numberOfAnalystOpinions),
    rating: typeof fd?.recommendationKey === 'string' && fd.recommendationKey !== 'none' ? fd.recommendationKey : null,
  };
  return {
    fund,
    target,
    financials,
    financialCurrency: (typeof fd?.financialCurrency === 'string' && fd.financialCurrency) || s.price?.currency || 'USD',
    name: s.price?.longName || s.price?.shortName || null,
    exchange: s.price?.exchangeName || null,
    industry: s.assetProfile?.industry || null,
    weburl: s.assetProfile?.website || null,
    country: s.assetProfile?.country || null,
    currency: s.price?.currency || 'CAD',
    marketCap: typeof s.price?.marketCap === 'number' ? s.price.marketCap / 1e6 : null,
    sharesOutstanding: typeof ks?.sharesOutstanding === 'number' ? ks.sharesOutstanding / 1e6 : null,
    metrics,
    recommendations,
    earnings,
  };
}
