import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {detail, setNotes, SYMBOL_RE} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** One stock: price history we've stored, company facts, analyst ratings, earnings, news, and your trades. */
export async function GET(_req: Request, {params}: {params: {symbol: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const symbol = decodeURIComponent(params.symbol).toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return NextResponse.json({error: 'Unknown symbol.'}, {status: 400});
  try {
    return NextResponse.json(await detail(session.user!.email!.toLowerCase(), symbol), {headers: {'Cache-Control': 'no-store'}});
  } catch (e) {
    console.error('stock detail failed', e);
    return NextResponse.json({error: 'Could not load this stock. Try again.'}, {status: 503});
  }
}

/** Save your notes on this stock. */
export async function PATCH(req: Request, {params}: {params: {symbol: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const symbol = decodeURIComponent(params.symbol).toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return NextResponse.json({error: 'Unknown symbol.'}, {status: 400});
  const body = await req.json().catch(() => ({}));
  if (typeof body?.notes !== 'string') return NextResponse.json({error: 'Nothing to save.'}, {status: 400});
  await setNotes(session.user!.email!.toLowerCase(), symbol, body.notes);
  return NextResponse.json({ok: true});
}
