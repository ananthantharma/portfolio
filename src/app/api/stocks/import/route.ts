import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {readTradesCsv, settleTrades} from '@/lib/stocks/importCsv';
import {importedKeys, importTrades, userTxnsFor} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

const MAX_CSV = 2 * 1024 * 1024;

/**
 * Bring in a trade history exported from another app.
 * Body: {csv: "<file text>", preview?: true}. With preview nothing is saved.
 * Rows imported before (same file row) are skipped, so the same file can be imported again safely.
 */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const body = await req.json().catch(() => null);
  const csv = typeof body?.csv === 'string' ? body.csv : '';
  if (!csv.trim()) return NextResponse.json({error: 'Choose a CSV file.'}, {status: 400});
  if (csv.length > MAX_CSV) return NextResponse.json({error: 'That file is too big to import (2 MB at most).'}, {status: 413});

  const read = readTradesCsv(csv);
  const already = await importedKeys(email, read.trades.map(t => t.importKey));
  const fresh = read.trades.filter(t => !already.has(t.importKey));
  const existing = await userTxnsFor(email, Array.from(new Set(fresh.map(t => t.symbol))));
  const {ready, problems} = settleTrades(fresh, existing);

  const portfolios: Record<string, number> = {};
  for (const t of ready) portfolios[t.account || ''] = (portfolios[t.account || ''] ?? 0) + 1;
  const summary = {
    toAdd: ready.length,
    alreadyImported: read.trades.length - fresh.length,
    portfolios,
    problems: [...read.problems, ...problems].slice(0, 50).map(p => (p.row ? `Row ${p.row}: ${p.message}` : p.message)),
    trades: ready.slice(0, 500).map(t => ({symbol: t.symbol, type: t.type, quantity: t.quantity, price: t.price, fees: t.fees, date: t.date, account: t.account})),
  };
  if (body?.preview === true || !ready.length) return NextResponse.json({...summary, added: 0});
  const added = await importTrades(email, ready);
  return NextResponse.json({...summary, added});
}
