import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {finnhubConfigured} from '@/lib/stocks/finnhub';
import {lastRefresh, refreshPrices} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Update prices now. The page calls this when you press Refresh, and on its own (auto) when the
 * last update is more than 3 hours old. At most one update a minute, to stay inside Finnhub's free limit.
 */
export async function POST(req: Request) {
  const {error} = await requireUser('stocksEnabled');
  if (error) return error;
  if (!finnhubConfigured()) return NextResponse.json({error: 'Add FINNHUB_API_KEY in Vercel to get prices.'}, {status: 503});
  const body = await req.json().catch(() => ({}));
  const auto = body?.auto === true;
  const last = await lastRefresh();
  const age = last ? Date.now() - Date.parse(last.at) : Infinity;
  if (auto && age < 3 * 3600e3) return NextResponse.json({skipped: true, result: last});
  if (age < 60_000) return NextResponse.json({error: 'Prices were updated less than a minute ago.', result: last}, {status: 429});
  try {
    const result = await refreshPrices(auto ? 'auto' : 'manual', undefined, auto ? 3 : 2);
    return NextResponse.json({result}, {status: result.updated || !result.failed.length ? 200 : 502});
  } catch (e) {
    console.error('stocks refresh failed', e);
    return NextResponse.json({error: 'The update failed. Try again in a minute.'}, {status: 503});
  }
}
