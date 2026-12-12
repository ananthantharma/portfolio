import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {finnhubConfigured} from '@/lib/stocks/finnhub';
import {overview} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Everything the tracker's main page shows: followed stocks, latest prices, trades and daily closes. */
export async function GET() {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  try {
    const data = await overview(session.user!.email!.toLowerCase());
    return NextResponse.json({...data, configured: finnhubConfigured()}, {headers: {'Cache-Control': 'no-store'}});
  } catch (e) {
    console.error('stocks overview failed', e);
    return NextResponse.json({error: 'Could not load your stocks. Try again.'}, {status: 503});
  }
}
