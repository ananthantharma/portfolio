import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {addAlert, changeAlert, SYMBOL_RE} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Add a price alert: tell me when SYMBOL goes above / below PRICE. Checked at every price update. */
export async function POST(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? '').toUpperCase();
  const price = Number(body?.price);
  const direction = body?.direction === 'below' ? 'below' : body?.direction === 'above' ? 'above' : null;
  if (!SYMBOL_RE.test(symbol) || !direction || !(price > 0)) return NextResponse.json({error: 'Choose above or below and enter a price.'}, {status: 400});
  const alert = await addAlert(session.user!.email!.toLowerCase(), symbol, direction, price);
  return NextResponse.json({alert}, {status: 201});
}

/** Delete an alert, or mark a triggered one as seen. Body: {symbol, id, action: 'delete' | 'seen'} */
export async function PATCH(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? '').toUpperCase();
  const action = body?.action === 'seen' ? 'seen' : 'delete';
  if (!SYMBOL_RE.test(symbol) || typeof body?.id !== 'string') return NextResponse.json({error: 'Unknown alert.'}, {status: 400});
  await changeAlert(session.user!.email!.toLowerCase(), symbol, body.id, action);
  return NextResponse.json({ok: true});
}
