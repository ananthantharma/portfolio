import {NextResponse} from 'next/server';

import {requireUser} from '@/lib/requireUser';
import {saveOrder, SYMBOL_RE} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';

/** Save the order you arranged your watchlist in: {symbols: [...]} first to last. */
export async function PUT(req: Request) {
  const {session, error} = await requireUser('stocksEnabled');
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const symbols = Array.isArray(body?.symbols) ? body.symbols.map((s: unknown) => String(s).trim().toUpperCase()) : null;
  if (!symbols || symbols.length > 300 || !symbols.every((s: string) => SYMBOL_RE.test(s)) || new Set(symbols).size !== symbols.length) {
    return NextResponse.json({error: 'Send the symbols in the order you want them.'}, {status: 400});
  }
  await saveOrder(session.user!.email!.toLowerCase(), symbols);
  return NextResponse.json({ok: true});
}
