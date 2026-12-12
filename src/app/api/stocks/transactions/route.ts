import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {position} from '@/lib/stocks/calc';
import {addTxn, cleanTxn, userTxns} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Record a buy, sell, dividend or split. A sale can't be for more shares than you held on that date. */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const parsed = cleanTxn(await req.json().catch(() => ({})));
  if ('error' in parsed) return NextResponse.json({error: parsed.error}, {status: 400});
  const t = parsed.value;
  if (t.type === 'sell') {
    const held = position(await userTxns(email, t.symbol), null, t.date).shares;
    if (t.quantity > held + 1e-9) return NextResponse.json({error: `You held ${+held.toFixed(6)} shares of ${t.symbol} on ${t.date}.`}, {status: 400});
  }
  return NextResponse.json({transaction: await addTxn(email, t)}, {status: 201});
}
