import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {priceIfMissing, renameSymbol, SYMBOL_RE} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * A company changed its ticker: move your trades from `from` to `to` in one go, in every portfolio or
 * only `account` ("" is trades with no portfolio). The watchlist entry follows once nothing is left.
 */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const body = await req.json().catch(() => ({}));
  const from = String(body?.from ?? '').trim().toUpperCase();
  const to = String(body?.to ?? '').trim().toUpperCase();
  const account = typeof body?.account === 'string' ? body.account.trim().slice(0, 40) : undefined;
  if (!SYMBOL_RE.test(from)) return NextResponse.json({error: 'Choose the ticker to change.'}, {status: 400});
  if (!SYMBOL_RE.test(to)) return NextResponse.json({error: 'Enter a valid new ticker symbol.'}, {status: 400});
  if (from === to) return NextResponse.json({error: `${to} is already the ticker.`}, {status: 400});
  const moved = await renameSymbol(email, from, to, account);
  if (!moved) {
    return NextResponse.json({error: `No trades in ${from}${account !== undefined ? ` in ${account || 'no portfolio'}` : ''}.`}, {status: 404});
  }
  await priceIfMissing(to);
  return NextResponse.json({moved, symbol: to});
}
