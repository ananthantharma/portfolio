import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {position} from '@/lib/stocks/calc';
import {cleanTxn, deleteTxn, firstOversell, follow, getTxn, priceIfMissing, updateTxn, userTxns} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Edit a transaction, its ticker included. A sale can't be for more shares than you held on that date. */
export async function PATCH(req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const existing = await getTxn(email, params.id);
  if (!existing) return NextResponse.json({error: 'Transaction not found.'}, {status: 404});
  const body = await req.json().catch(() => ({}));
  const parsed = cleanTxn({...existing, ...body, symbol: typeof body?.symbol === 'string' ? body.symbol : existing.symbol});
  if ('error' in parsed) return NextResponse.json({error: parsed.error}, {status: 400});
  const t = parsed.value;
  if (t.symbol !== existing.symbol) {
    // The trade leaves one ticker's history and joins another's: both must still add up
    const edited = {...existing, ...t, id: params.id};
    const left = (await userTxns(email, existing.symbol)).filter(x => x.id !== params.id);
    const joined = [...(await userTxns(email, t.symbol)), edited];
    const bad = firstOversell(left) ?? firstOversell(joined);
    if (bad) {
      return NextResponse.json(
        {error: `That would leave the ${bad.date} sale of ${+bad.quantity.toFixed(6)} ${bad.symbol} without enough shares held.`},
        {status: 400},
      );
    }
  } else if (t.type === 'sell') {
    const others = (await userTxns(email, t.symbol)).filter(x => x.id !== params.id);
    const held = position(others, null, t.date).shares;
    if (t.quantity > held + 1e-9) return NextResponse.json({error: `You held ${+held.toFixed(6)} shares of ${t.symbol} on ${t.date}.`}, {status: 400});
  }
  await updateTxn(email, params.id, t);
  if (t.symbol !== existing.symbol) {
    await follow(email, t.symbol);
    await priceIfMissing(t.symbol);
  }
  return NextResponse.json({ok: true});
}

/** Delete a transaction. */
export async function DELETE(_req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const ok = await deleteTxn(session.user!.email!.toLowerCase(), params.id);
  return ok ? NextResponse.json({ok: true}) : NextResponse.json({error: 'Transaction not found.'}, {status: 404});
}
