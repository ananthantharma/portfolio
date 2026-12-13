import {NextResponse} from 'next/server';

import {checkRateLimit} from '@/lib/rate-limit';
import {requireUser} from '@/lib/requireUser';
import {datahubConfigured, searchFromDatahub} from '@/lib/stocks/datahub';
import {FhSearch, finnhub} from '@/lib/stocks/finnhub';
import {allowance, priceMode, providers, spend} from '@/lib/stocks/store';
import {tiingoSearch} from '@/lib/stocks/tiingo';
import {yahooSearch} from '@/lib/stocks/yahoo';

type Result = {symbol: string; name: string; type: string; exchange?: string};

export const dynamic = 'force-dynamic';

/**
 * Finds stocks and ETFs by ticker or company name, for adding to the tracker. Datahub answers first;
 * when it can't, the providers do: US listings from Finnhub
 * (Tiingo when Finnhub is off or fails) and Canadian listings from Yahoo. Yahoo also stands in for US
 * results when neither works.
 */
export async function GET(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 1) return NextResponse.json({results: []});
  if (checkRateLimit(`stock-search:${session.user!.email}`, 30, 60_000).limited) {
    return NextResponse.json({error: 'Too many searches. Wait a moment.'}, {status: 429});
  }
  if (datahubConfigured()) {
    try {
      return NextResponse.json({results: await searchFromDatahub(q)});
    } catch {
      /* the providers below */
    }
  }
  const mode = await priceMode();
  const have = providers();
  const yahooP = yahooSearch(q, false).catch(() => [] as Result[]);
  let us: Result[] | null = null;
  if (have.finnhub && (mode === 'auto' || mode === 'finnhub')) {
    try {
      const data = await finnhub<FhSearch>('/search', {q, exchange: 'US'});
      us = (data.result ?? [])
        .filter(r => !r.symbol.includes('.') && ['Common Stock', 'ETP', 'ADR', 'REIT', ''].includes(r.type))
        .map(r => ({symbol: r.symbol, name: r.description, type: r.type}));
    } catch {
      /* try the next service */
    }
  }
  if (!us && have.tiingo && mode !== 'finnhub' && (await allowance('tiingo')) > 0) {
    await spend('tiingo', 1);
    us = await tiingoSearch(q).catch(() => null);
  }
  const fromYahoo = await yahooP;
  const canadian = fromYahoo.filter(r => r.exchange);
  const usList = us ?? fromYahoo.filter(r => !r.exchange);
  const seen = new Set<string>();
  const results = [...usList.slice(0, 8), ...canadian.slice(0, 6)].filter(r => !seen.has(r.symbol) && seen.add(r.symbol));
  if (!results.length && !us && !fromYahoo.length) return NextResponse.json({error: 'Search isn’t available right now. Try again in a minute.'}, {status: 502});
  return NextResponse.json({results});
}
