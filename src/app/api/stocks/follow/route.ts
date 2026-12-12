import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {emptyQuote, FhQuote, finnhub, finnhubConfigured} from '@/lib/stocks/finnhub';
import {follow, hasQuote, refreshExtras, refreshPrices, SYMBOL_RE, unfollow} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Add a stock to your tracker. Checks Finnhub has a price for it, then stores that first price. */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const body = await req.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? '').trim().toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return NextResponse.json({error: 'Enter a valid ticker symbol.'}, {status: 400});
  if (!(await hasQuote(symbol))) {
    if (!finnhubConfigured()) return NextResponse.json({error: 'Add FINNHUB_API_KEY in Vercel first.'}, {status: 503});
    try {
      const q = await finnhub<FhQuote>('/quote', {symbol});
      if (emptyQuote(q)) return NextResponse.json({error: `Finnhub has no price for ${symbol}. The free plan covers US listings only.`}, {status: 404});
    } catch (e) {
      return NextResponse.json({error: e instanceof Error ? e.message : 'Could not reach Finnhub.'}, {status: 502});
    }
    await follow(email, symbol, typeof body?.name === 'string' ? body.name.slice(0, 120) : undefined);
    await refreshPrices('add', [symbol], 0).catch(() => undefined);
    await refreshExtras(symbol).catch(() => undefined);
  } else {
    await follow(email, symbol);
  }
  return NextResponse.json({ok: true, symbol}, {status: 201});
}

/** Stop following a stock. `?trades=1` also deletes its transactions. */
export async function DELETE(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const url = new URL(req.url);
  const symbol = (url.searchParams.get('symbol') ?? '').toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return NextResponse.json({error: 'Unknown symbol.'}, {status: 400});
  await unfollow(session.user!.email!.toLowerCase(), symbol, url.searchParams.get('trades') === '1');
  return NextResponse.json({ok: true});
}
