import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {position} from '@/lib/stocks/calc';
import {cleanTxn, deleteTxn, getTxn, updateTxn, userTxns} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Edit a transaction. */
export async function PATCH(req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const email = session.user!.email!.toLowerCase();
  const existing = await getTxn(email, params.id);
  if (!existing) return NextResponse.json({error: 'Transaction not found.'}, {status: 404});
  const parsed = cleanTxn({...existing, ...(await req.json().catch(() => ({}))), symbol: existing.symbol});
  if ('error' in parsed) return NextResponse.json({error: parsed.error}, {status: 400});
  const t = parsed.value;
  if (t.type === 'sell') {
    const others = (await userTxns(email, t.symbol)).filter(x => x.id !== params.id);
    const held = position(others, null, t.date).shares;
    if (t.quantity > held + 1e-9) return NextResponse.json({error: `You held ${+held.toFixed(6)} shares of ${t.symbol} on ${t.date}.`}, {status: 400});
  }
  await updateTxn(email, params.id, t);
  return NextResponse.json({ok: true});
}

/** Delete a transaction. */
export async function DELETE(_req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const ok = await deleteTxn(session.user!.email!.toLowerCase(), params.id);
  return ok ? NextResponse.json({ok: true}) : NextResponse.json({error: 'Transaction not found.'}, {status: 404});
}
