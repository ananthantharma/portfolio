import {NextResponse} from 'next/server';

import {authServerMetadata, originOf} from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

// Served at /.well-known/oauth-authorization-server (and openid-configuration) via next.config rewrites.
// Public, credential-free metadata, so any origin may read it.
export function GET(req: Request) {
  return NextResponse.json(authServerMetadata(originOf(req.headers)), {headers: {'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600'}});
}
