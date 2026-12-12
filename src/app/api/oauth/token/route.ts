import {NextResponse} from 'next/server';

import {findClient, pkceMatches, secretMatches, takeCode} from '@/lib/mcp/oauth';
import {issueOAuthTokens, refreshOAuthTokens} from '@/lib/mcp/store';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const NO_STORE = {'Cache-Control': 'no-store', Pragma: 'no-cache'};
const fail = (error: string, description: string, status = 400) => NextResponse.json({error, error_description: description}, {status, headers: NO_STORE});

/** Read the form (or JSON) body and the app's id + secret (Basic header or in the body). */
async function readRequest(req: Request) {
  const raw = await req.text();
  let fields: Record<string, string> = {};
  if ((req.headers.get('content-type') || '').includes('json')) {
    try {
      fields = JSON.parse(raw);
    } catch {
      fields = {};
    }
  } else {
    fields = Object.fromEntries(new URLSearchParams(raw));
  }
  let clientId = fields.client_id || '';
  let secret: string | null = fields.client_secret || null;
  const basic = (req.headers.get('authorization') || '').match(/^Basic\s+(.+)$/i)?.[1];
  if (basic) {
    const [id, pw] = Buffer.from(basic, 'base64').toString('utf8').split(':');
    clientId = decodeURIComponent(id || '');
    secret = decodeURIComponent(pw || '') || null;
  }
  return {fields, clientId, secret};
}

/** Token endpoint: one-time code → tokens (with PKCE), or refresh token → new tokens. */
export async function POST(req: Request) {
  const limit = checkRateLimit(`oauth-token:${getClientIp(req as never)}`, 60, 60_000);
  if (limit.limited) return fail('slow_down', 'Too many requests', 429);
  const {fields, clientId, secret} = await readRequest(req);
  const client = await findClient(clientId);
  if (!client || !secretMatches(client, secret)) return fail('invalid_client', 'Unknown app or wrong client secret', 401);

  if (fields.grant_type === 'authorization_code') {
    const grant = await takeCode(fields.code);
    if (!grant || grant.clientId !== client.clientId) return fail('invalid_grant', 'The code is not valid, has expired or was already used');
    if (fields.redirect_uri && fields.redirect_uri !== grant.redirectUri) return fail('invalid_grant', 'redirect_uri does not match');
    if (!pkceMatches(fields.code_verifier, grant.codeChallenge)) return fail('invalid_grant', 'code_verifier does not match');
    const tokens = await issueOAuthTokens(grant.userEmail, client.clientId, client.clientName, grant.scope);
    return NextResponse.json(tokens, {headers: NO_STORE});
  }
  if (fields.grant_type === 'refresh_token') {
    const tokens = await refreshOAuthTokens(fields.refresh_token || '', client.clientId);
    if (!tokens) return fail('invalid_grant', 'The refresh token is not valid. Connect the app again.');
    return NextResponse.json(tokens, {headers: NO_STORE});
  }
  return fail('unsupported_grant_type', 'Use authorization_code or refresh_token');
}
