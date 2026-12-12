/**
 * Portfolio maths for the stock tracker. Pure functions, used by both the API and the page.
 * Cost basis uses the average-cost method (the way Canadian ACB works): a sale realises
 * (sale price − average cost) on the shares sold and leaves the average cost of the rest unchanged.
 */

export type TxnType = 'buy' | 'sell' | 'dividend' | 'split';

export interface Txn {
  id: string;
  symbol: string;
  type: TxnType;
  /** Shares for buy/sell. For a split, the ratio (2 = 2-for-1). Unused for dividends. */
  quantity: number;
  /** Price per share for buy/sell. For a dividend, the total cash received. */
  price: number;
  fees: number;
  /** Trade date, YYYY-MM-DD */
  date: string;
  account: string;
  notes: string;
}

export interface Quote {
  c: number; // current
  d: number | null; // change since previous close
  dp: number | null; // % change since previous close
  h: number;
  l: number;
  o: number;
  pc: number; // previous close
  t: number; // unix seconds of the last trade
}

export interface Position {
  shares: number;
  /** What the shares still held cost, fees included */
  cost: number;
  avgCost: number;
  value: number;
  dayChange: number;
  /** Unrealised gain on shares still held */
  gain: number;
  gainPct: number;
  realized: number;
  dividends: number;
  /** Unrealised + realised + dividends */
  totalReturn: number;
  firstBought: string | null;
}

const EPS = 1e-9;
const byDate = (a: Txn, b: Txn) => a.date.localeCompare(b.date) || (a.type === 'buy' ? -1 : 1) - (b.type === 'buy' ? -1 : 1);

/** Walks one symbol's transactions in date order. `upTo` (YYYY-MM-DD) ignores later ones. */
export function position(txns: Txn[], quote: Quote | null | undefined, upTo?: string): Position {
  let shares = 0;
  let cost = 0;
  let realized = 0;
  let dividends = 0;
  let firstBought: string | null = null;
  for (const t of [...txns].sort(byDate)) {
    if (upTo && t.date > upTo) break;
    if (t.type === 'buy') {
      shares += t.quantity;
      cost += t.quantity * t.price + (t.fees || 0);
      firstBought ??= t.date;
    } else if (t.type === 'sell') {
      const q = Math.min(t.quantity, shares);
      const avg = shares > EPS ? cost / shares : 0;
      realized += q * t.price - (t.fees || 0) - avg * q;
      cost -= avg * q;
      shares -= q;
      if (shares < EPS) {
        shares = 0;
        cost = 0;
      }
    } else if (t.type === 'dividend') {
      dividends += t.price - (t.fees || 0);
    } else if (t.type === 'split' && t.quantity > 0) {
      shares *= t.quantity;
    }
  }
  const price = quote?.c ?? 0;
  const value = shares * price;
  const gain = shares > 0 && price ? value - cost : 0;
  const dayChange = shares * (quote?.d ?? 0);
  return {
    shares,
    cost,
    avgCost: shares > EPS ? cost / shares : 0,
    value,
    dayChange,
    gain,
    gainPct: cost > EPS ? (gain / cost) * 100 : 0,
    realized,
    dividends,
    totalReturn: gain + realized + dividends,
    firstBought,
  };
}

export interface Totals {
  value: number;
  cost: number;
  dayChange: number;
  dayChangePct: number;
  gain: number;
  gainPct: number;
  realized: number;
  dividends: number;
  totalReturn: number;
}

export function totals(positions: Position[]): Totals {
  const sum = (k: keyof Position) => positions.reduce((s, p) => s + ((p[k] as number) || 0), 0);
  const value = sum('value');
  const cost = sum('cost');
  const dayChange = sum('dayChange');
  const gain = sum('gain');
  const realized = sum('realized');
  const dividends = sum('dividends');
  const prevValue = value - dayChange;
  return {
    value,
    cost,
    dayChange,
    dayChangePct: prevValue > EPS ? (dayChange / prevValue) * 100 : 0,
    gain,
    gainPct: cost > EPS ? (gain / cost) * 100 : 0,
    realized,
    dividends,
    totalReturn: gain + realized + dividends,
  };
}

/** [date, close] per symbol, oldest first; a third value is the split-adjusted close where it differs */
export type Closes = Record<string, ([string, number] | [string, number, number])[]>;

/**
 * Portfolio value on each trading day we have prices for: shares held that day × that day's close
 * (or the last close before it). Only days on or after the first purchase are included.
 */
export function portfolioHistory(txns: Txn[], closes: Closes): {date: string; value: number; cost: number}[] {
  const bySymbol = new Map<string, Txn[]>();
  for (const t of txns) bySymbol.set(t.symbol, [...(bySymbol.get(t.symbol) ?? []), t]);
  if (!bySymbol.size) return [];
  const dates = Array.from(new Set(Array.from(bySymbol.keys()).flatMap(s => (closes[s] ?? []).map(([d]) => d)))).sort();
  const first = txns.reduce((m, t) => (t.type === 'buy' && (!m || t.date < m) ? t.date : m), '');
  const out: {date: string; value: number; cost: number}[] = [];
  for (const date of dates) {
    if (!first || date < first) continue;
    let value = 0;
    let cost = 0;
    for (const [sym, list] of bySymbol) {
      const series = closes[sym] ?? [];
      let close = 0;
      for (const [d, c] of series) {
        if (d > date) break;
        close = c;
      }
      const p = position(list, {c: close, d: 0, dp: 0, h: 0, l: 0, o: 0, pc: 0, t: 0}, date);
      value += p.value;
      cost += p.cost;
    }
    out.push({date, value, cost});
  }
  return out;
}

/** Ranges for charts: the first date to show, or null for everything. */
export const RANGES = ['1W', '1M', '3M', '6M', 'YTD', '1Y', 'All'] as const;
export type Range = (typeof RANGES)[number];
export function rangeStart(range: Range | '5Y', now = new Date()): string | null {
  const d = new Date(now);
  if (range === '5Y') d.setFullYear(d.getFullYear() - 5);
  else if (range === '1W') d.setDate(d.getDate() - 7);
  else if (range === '1M') d.setMonth(d.getMonth() - 1);
  else if (range === '3M') d.setMonth(d.getMonth() - 3);
  else if (range === '6M') d.setMonth(d.getMonth() - 6);
  else if (range === 'YTD') return `${now.getFullYear()}-01-01`;
  else if (range === '1Y') d.setFullYear(d.getFullYear() - 1);
  else return null;
  return d.toISOString().slice(0, 10);
}

export type Currency = 'USD' | 'CAD';

/** Toronto (.TO), TSX Venture (.V), Cboe Canada (.NE) and CSE (.CN) listings trade in Canadian dollars */
export const currencyOf = (symbol: string): Currency => (/\.(TO|V|NE|CN)$/i.test(symbol) ? 'CAD' : 'USD');

/** Multiply an amount in `from` by this to get `to`. usdcad is Canadian dollars per US dollar. */
export const fxFactor = (from: Currency, to: Currency, usdcad: number) => (from === to || !usdcad ? 1 : from === 'USD' ? usdcad : 1 / usdcad);

export interface MoneyOpts {
  sign?: boolean;
  compact?: boolean;
  /** CAD amounts show as C$; USD as $ */
  currency?: Currency;
}

export const money = (n: number, opts: MoneyOpts = {}) => {
  if (!Number.isFinite(n)) return '—';
  const s = Math.abs(n).toLocaleString('en-US', opts.compact && Math.abs(n) >= 1e6
    ? {notation: 'compact', maximumFractionDigits: 2}
    : {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${sign}${opts.currency === 'CAD' ? 'C$' : '$'}${s}`;
};

/** A position's money amounts converted by `f` (shares and percentages unchanged) */
export const scalePosition = (p: Position, f: number): Position =>
  f === 1
    ? p
    : {...p, cost: p.cost * f, avgCost: p.avgCost * f, value: p.value * f, dayChange: p.dayChange * f, gain: p.gain * f, realized: p.realized * f, dividends: p.dividends * f, totalReturn: p.totalReturn * f};
export const pct = (n: number | null | undefined, sign = true) =>
  n == null || !Number.isFinite(n) ? '—' : `${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${Math.abs(n).toFixed(2)}%`;
export const num = (n: number, digits = 2) =>
  Number.isFinite(n) ? n.toLocaleString('en-US', {maximumFractionDigits: digits}) : '—';
