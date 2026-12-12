import {NextResponse} from 'next/server';

import {ADMIN_EMAIL} from '@/lib/auth';
import {requireUser} from '@/lib/requireUser';
import {overview, priceMode, pricesReady, providers, usage} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Everything the tracker's main page shows: followed stocks, latest prices, trades and daily closes. */
export async function GET() {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  try {
    const email = session.user!.email!.toLowerCase();
    const [data, mode, ready, tiingo, twelve] = await Promise.all([overview(email), priceMode(), pricesReady(), usage('tiingo'), usage('twelvedata')]);
    return NextResponse.json(
      {...data, configured: ready, source: {mode, ...providers(), canChange: email === ADMIN_EMAIL, tiingoUsed: tiingo.window, twelveUsed: twelve.day}},
      {headers: {'Cache-Control': 'no-store'}},
    );
  } catch (e) {
    console.error('stocks overview failed', e);
    return NextResponse.json({error: 'Could not load your stocks. Try again.'}, {status: 503});
  }
}
