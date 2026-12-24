/**
 * Reading a trade history exported from another portfolio app (CSV), for /api/stocks/import.
 * Pure functions: the route adds what's already stored and saves the result.
 *
 * Columns used (by header name, any order): Id, Symbol, Name, Portfolio, Shares Owned, Cost Per Share,
 * Commission, Transaction Date, Type, Notes. Rows without a Buy/Sell type (the app's per-holding
 * heading rows and blank lines) are skipped. "Sell All" is a sale of every share held in that
 * portfolio on that day, so its quantity is worked out from the trades before it.
 */

import {position, Txn} from './calc';

export interface CsvTrade {
  /** Stable per row, so importing the same file again adds nothing */
  importKey: string;
  symbol: string;
  name: string;
  type: 'buy' | 'sell';
  /** null for "Sell All" until the shares held are known */
  quantity: number | null;
  price: number;
  fees: number;
  date: string;
  /** Time of day from the file (HH:MM), to order trades on the same date */
  time: string;
  account: string;
  notes: string;
}

export interface CsvProblem {
  row: number;
  message: string;
}

/** Splits CSV text into rows of fields (quotes, commas and line breaks inside quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const num = (v: string | undefined) => {
  const n = Number(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

/** Reads the file into trades (in the order they happened) and the rows it couldn't use. */
export function readTradesCsv(text: string, source = 'csv'): {trades: CsvTrade[]; problems: CsvProblem[]} {
  const rows = parseCsv(text);
  const header = (rows[0] ?? []).map(h => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const at = {
    id: col('id'),
    symbol: col('symbol'),
    name: col('name'),
    portfolio: col('portfolio'),
    shares: col('shares owned'),
    price: col('cost per share'),
    fees: col('commission'),
    date: col('transaction date'),
    time: col('transaction time'),
    type: col('type'),
    notes: col('notes'),
  };
  const problems: CsvProblem[] = [];
  if (at.symbol < 0 || at.type < 0 || at.date < 0 || at.shares < 0 || at.price < 0) {
    return {trades: [], problems: [{row: 1, message: 'This file doesn’t have the Symbol, Type, Shares Owned, Cost Per Share and Transaction Date columns.'}]};
  }
  const trades: CsvTrade[] = [];
  const seen = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (k: number) => (k >= 0 ? (r[k] ?? '').trim() : '');
    const kind = get(at.type).toLowerCase();
    if (!kind) return; // heading or blank row
    if (kind !== 'buy' && kind !== 'sell' && kind !== 'sell all') {
      problems.push({row: line, message: `“${get(at.type)}” trades aren’t imported.`});
      return;
    }
    const symbol = get(at.symbol).toUpperCase();
    const date = get(at.date).slice(0, 10);
    const quantity = num(get(at.shares));
    const price = num(get(at.price));
    const fees = get(at.fees) === '' ? 0 : num(get(at.fees));
    const bad = !/^[A-Z0-9.\-^:]{1,15}$/.test(symbol)
      ? 'No valid ticker symbol.'
      : !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))
        ? 'No valid trade date.'
        : !(price > 0)
          ? 'No price per share.'
          : !(fees >= 0)
            ? 'The commission isn’t a number.'
            : kind !== 'sell all' && !(quantity > 0)
              ? 'No number of shares.'
              : null;
    if (bad) {
      problems.push({row: line, message: bad});
      return;
    }
    const account = get(at.portfolio).slice(0, 40);
    const id = get(at.id);
    let importKey = `${source}:${account}:${id || [symbol, kind, date, get(at.time), quantity, price].join('|')}`;
    while (seen.has(importKey)) importKey += '+';
    seen.add(importKey);
    trades.push({
      importKey,
      symbol,
      name: get(at.name).slice(0, 200),
      type: kind === 'buy' ? 'buy' : 'sell',
      quantity: kind === 'sell all' ? null : quantity,
      price,
      fees,
      date,
      time: get(at.time).slice(0, 5),
      account,
      notes: get(at.notes).slice(0, 500),
    });
  });
  // Date, then buys before sales on the same day (as the portfolio maths does), then time of day
  trades.sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === 'buy' ? -1 : 1) || a.time.localeCompare(b.time));
  return {trades, problems};
}

/**
 * Settles each trade against what's held in its own portfolio: "Sell All" gets its quantity, and a sale
 * of more than was held is turned away. [existing] are the trades already stored (any portfolio).
 */
export function settleTrades(trades: CsvTrade[], existing: Txn[]): {ready: (CsvTrade & {quantity: number})[]; problems: CsvProblem[]} {
  const ready: (CsvTrade & {quantity: number})[] = [];
  const problems: CsvProblem[] = [];
  const inAccount = (t: {account: string; symbol: string}, account: string, symbol: string) => t.account === account && t.symbol === symbol;
  for (const t of trades) {
    if (t.type === 'buy') {
      ready.push({...t, quantity: t.quantity!});
      continue;
    }
    const before: Txn[] = [
      ...existing.filter(x => inAccount(x, t.account, t.symbol)),
      ...ready.filter(x => inAccount(x, t.account, t.symbol)).map((x, i) => ({...x, id: `new${i}`, type: x.type as Txn['type']})),
    ];
    const held = position(before, null, t.date).shares;
    const where = t.account ? ` in ${t.account}` : '';
    if (t.quantity == null) {
      if (held <= 1e-9) {
        problems.push({row: 0, message: `Sell all ${t.symbol}${where} on ${t.date}: no shares were held then.`});
        continue;
      }
      ready.push({...t, quantity: +held.toFixed(6)});
    } else if (t.quantity > held + 1e-9) {
      problems.push({row: 0, message: `Sale of ${t.quantity} ${t.symbol}${where} on ${t.date}: only ${+held.toFixed(6)} were held then.`});
    } else ready.push({...t, quantity: t.quantity});
  }
  return {ready, problems};
}
