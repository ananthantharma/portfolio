import {NextResponse} from 'next/server';

import {checkRateLimit} from '@/lib/rate-limit';
import {requireUser} from '@/lib/requireUser';
import {FhSearch, finnhub} from '@/lib/stocks/finnhub';
import {priceMode, providers, spendTiingo, tiingoAllowance} from '@/lib/stocks/store';
import {tiingoSearch} from '@/lib/stocks/tiingo';

export const dynamic = 'force-dynamic';

/** Finds US-listed stocks and ETFs by ticker or company name, for adding to the tracker. Uses Tiingo when Finnhub is off or fails. */
export async function GET(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 1) return NextResponse.json({results: []});
  if (checkRateLimit(`stock-search:${session.user!.email}`, 30, 60_000).limited) {
    return NextResponse.json({error: 'Too many searches. Wait a moment.'}, {status: 429});
  }
  const mode = await priceMode();
  const have = providers();
  let failure = 'Search isn’t available: no price source is set up.';
  if (have.finnhub && mode !== 'tiingo') {
    try {
      const data = await finnhub<FhSearch>('/search', {q, exchange: 'US'});
      const results = (data.result ?? [])
        .filter(r => !r.symbol.includes('.') && ['Common Stock', 'ETP', 'ADR', 'REIT', ''].includes(r.type))
        .slice(0, 12)
        .map(r => ({symbol: r.symbol, name: r.description, type: r.type}));
      return NextResponse.json({results});
    } catch (e) {
      failure = e instanceof Error ? e.message : 'Search failed.';
    }
  }
  if (have.tiingo && mode !== 'finnhub') {
    if ((await tiingoAllowance()) < 1) return NextResponse.json({error: 'Tiingo’s hourly allowance is used up. Try again later.'}, {status: 429});
    try {
      await spendTiingo(1);
      return NextResponse.json({results: (await tiingoSearch(q)).slice(0, 12)});
    } catch (e) {
      failure = e instanceof Error ? e.message : 'Search failed.';
    }
  }
  return NextResponse.json({error: failure}, {status: 502});
}
