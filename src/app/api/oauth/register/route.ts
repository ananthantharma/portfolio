import {NextResponse} from 'next/server';

import {okRedirect, registerClient} from '@/lib/mcp/oauth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const fail = (error: string, description: string, status = 400) => NextResponse.json({error, error_description: description}, {status, headers: {'Cache-Control': 'no-store'}});

/**
 * Dynamic client registration (RFC 7591): an AI app registers itself before asking you to approve it.
 * Registering grants nothing by itself; every connection still needs your approval on /oauth/authorize.
 */
export async function POST(req: Request) {
  const limit = checkRateLimit(`oauth-register:${getClientIp(req as never)}`, 20, 60 * 60_000);
  if (limit.limited) return fail('too_many_requests', 'Too many registrations. Try again later.', 429);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return fail('invalid_client_metadata', 'Send the registration as JSON');
  const uris: unknown[] = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every(okRedirect)) return fail('invalid_redirect_uri', 'redirect_uris must be 1–10 https addresses (http only for localhost)');
  const method = typeof body.token_endpoint_auth_method === 'string' ? body.token_endpoint_auth_method : 'client_secret_basic';
  if (!['client_secret_basic', 'client_secret_post', 'none'].includes(method)) return fail('invalid_client_metadata', `token_endpoint_auth_method ${method} is not supported`);
  const clientName = (typeof body.client_name === 'string' && body.client_name.trim() ? body.client_name.trim() : new URL(uris[0] as string).hostname).slice(0, 80);
  const {clientId, secret} = await registerClient({clientName, redirectUris: uris as string[], confidential: method !== 'none'});
  return NextResponse.json(
    {
      client_id: clientId,
      ...(secret ? {client_secret: secret, client_secret_expires_at: 0} : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: method,
      scope: 'workspace',
    },
    {status: 201, headers: {'Cache-Control': 'no-store'}},
  );
}
