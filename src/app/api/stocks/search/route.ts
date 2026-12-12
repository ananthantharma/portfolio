import {NextResponse} from 'next/server';

import {checkRateLimit} from '@/lib/rate-limit';
import {requireUser} from '@/lib/requireUser';
import {FhSearch, finnhub} from '@/lib/stocks/finnhub';

export const dynamic = 'force-dynamic';

/** Finds US-listed stocks and ETFs by ticker or company name, for adding to the tracker. */
export async function GET(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 1) return NextResponse.json({results: []});
  if (checkRateLimit(`stock-search:${session.user!.email}`, 30, 60_000).limited) {
    return NextResponse.json({error: 'Too many searches. Wait a moment.'}, {status: 429});
  }
  try {
    const data = await finnhub<FhSearch>('/search', {q, exchange: 'US'});
    const results = (data.result ?? [])
      .filter(r => !r.symbol.includes('.') && ['Common Stock', 'ETP', 'ADR', 'REIT', ''].includes(r.type))
      .slice(0, 12)
      .map(r => ({symbol: r.symbol, name: r.description, type: r.type}));
    return NextResponse.json({results});
  } catch (e) {
    return NextResponse.json({error: e instanceof Error ? e.message : 'Search failed.'}, {status: 502});
  }
}
