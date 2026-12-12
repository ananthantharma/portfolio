import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {backfillHistory, follow, hasQuote, pricesReady, refreshExtras, refreshPrices, SYMBOL_RE, unfollow} from '@/lib/stocks/store';
import {isCanadian} from '@/lib/stocks/yahoo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Add a stock to your tracker. Fetches and stores its first price (from the chosen source), and refuses symbols with no price. */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const body = await req.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? '').trim().toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return NextResponse.json({error: 'Enter a valid ticker symbol.'}, {status: 400});
  if (!(await hasQuote(symbol))) {
    if (!isCanadian(symbol) && !(await pricesReady())) return NextResponse.json({error: 'Add FINNHUB_API_KEY, TIINGO_API_KEY or TWELVEDATA_API_KEY in Vercel first.'}, {status: 503});
    const r = await refreshPrices('add', [symbol], 0).catch(() => null);
    if (!r?.updated) {
      const why = r?.failed[0]?.error ?? r?.message ?? 'Could not reach the price service.';
      return NextResponse.json({error: `No price for ${symbol}: ${why.replace(/\.?$/, '.')} US and Canadian listings are covered.`}, {status: r?.failed.length ? 404 : 502});
    }
    await follow(email, symbol, typeof body?.name === 'string' ? body.name.slice(0, 120) : undefined);
    await Promise.all([refreshExtras(symbol).catch(() => undefined), backfillHistory([symbol], 1).catch(() => 0)]);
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
