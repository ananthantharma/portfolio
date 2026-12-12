import {NextResponse} from 'next/server';

import {originOf, protectedResourceMetadata} from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

// Served at /.well-known/oauth-protected-resource[/api/mcp] via next.config rewrites (RFC 9728).
export function GET(req: Request) {
  return NextResponse.json(protectedResourceMetadata(originOf(req.headers)), {headers: {'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600'}});
}
