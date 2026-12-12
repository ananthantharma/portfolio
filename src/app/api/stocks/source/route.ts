import {NextResponse} from 'next/server';

import {ADMIN_EMAIL} from '@/lib/auth';
import {requireUser} from '@/lib/requireUser';
import {PRICE_MODES, PriceMode, providers, setPriceMode} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Choose where US prices come from: auto (Finnhub, Tiingo, then Twelve Data) or one service only. Admin only, since prices are shared. */
export async function PATCH(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  if (session.user!.email!.toLowerCase() !== ADMIN_EMAIL) return NextResponse.json({error: 'Only the site admin can change the price source.'}, {status: 403});
  const body = await req.json().catch(() => ({}));
  const mode = body?.mode as PriceMode;
  if (!PRICE_MODES.includes(mode)) return NextResponse.json({error: 'Choose auto, finnhub, tiingo or twelvedata.'}, {status: 400});
  const have = providers();
  if (mode === 'finnhub' && !have.finnhub) return NextResponse.json({error: 'Add FINNHUB_API_KEY in Vercel first.'}, {status: 400});
  if (mode === 'tiingo' && !have.tiingo) return NextResponse.json({error: 'Add TIINGO_API_KEY in Vercel first.'}, {status: 400});
  if (mode === 'twelvedata' && !have.twelvedata) return NextResponse.json({error: 'Add TWELVEDATA_API_KEY in Vercel first.'}, {status: 400});
  await setPriceMode(mode);
  return NextResponse.json({ok: true, mode});
}
