import {NextResponse} from 'next/server';

import {revokeToken} from '@/lib/mcp/store';
import {requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

/** Revoke a token: anything using it stops working straight away. */
export async function DELETE(_req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  const ok = await revokeToken(session.user!.email!, params.id);
  return ok ? NextResponse.json({success: true}) : NextResponse.json({error: 'Token not found'}, {status: 404});
}
