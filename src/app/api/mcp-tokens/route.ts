import {NextResponse} from 'next/server';

import {createToken, listTokens, recentCalls} from '@/lib/mcp/store';
import {requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

/** Your personal tokens for AI connectors (never the tokens themselves) and what they did recently. */
export async function GET() {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  const email = session.user!.email!;
  const [tokens, calls] = await Promise.all([listTokens(email), recentCalls(email)]);
  return NextResponse.json({tokens, calls}, {headers: {'Cache-Control': 'no-store'}});
}

/** Make a new token. The token is in this response only. */
export async function POST(req: Request) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  const email = session.user!.email!;
  const body = await req.json().catch(() => ({}));
  if ((await listTokens(email)).filter(t => t.kind !== 'oauth').length >= 10) return NextResponse.json({error: 'You already have 10 tokens. Revoke one first.'}, {status: 400});
  const made = await createToken(email, typeof body?.name === 'string' ? body.name : 'Claude');
  return NextResponse.json(made, {status: 201, headers: {'Cache-Control': 'no-store'}});
}
