import crypto from 'node:crypto';

import {getClientPromise} from '@/lib/mongodb';

import {hash} from './store';

/**
 * A small OAuth 2.1 server so AI apps that need "standard OAuth" (Gemini; Claude can use it too)
 * can connect to /api/mcp: the app registers itself (RFC 7591), sends you to /oauth/authorize to
 * approve it, then swaps the one-time code for tokens with PKCE (S256).
 */

export const SCOPE = 'workspace';

const db = async () => (await getClientPromise()).db(process.env.MONGODB_DB || 'qt_portfolio');
const clients = async () => (await db()).collection('mcp_oauth_clients');
const codes = async () => (await db()).collection('mcp_oauth_codes');

/** This site's address as the caller reached it (e.g. https://www.ananthan.org). */
export function originOf(headers: Headers) {
  const host = (headers.get('x-forwarded-host') || headers.get('host') || 'localhost:3000').split(',')[0].trim();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = (headers.get('x-forwarded-proto') || (local ? 'http' : 'https')).split(',')[0].trim();
  return `${proto}://${host}`;
}
export const resourceOf = (origin: string) => `${origin}/api/mcp`;

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    scopes_supported: [SCOPE],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/connect-claude`,
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: resourceOf(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Ananthan’s workspace (notes, tasks, bookmarks)',
    resource_documentation: `${origin}/connect-claude`,
  };
}

// ── Registered apps ───────────────────────────────────────────────────────────
export interface OAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  secretHash: string | null;
}

/** Where an app may be sent back to: https anywhere, or http only on this computer. No fragments. */
export function okRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 500) return false;
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname));
  } catch {
    return false;
  }
}

export async function registerClient(input: {clientName: string; redirectUris: string[]; confidential: boolean}) {
  const clientId = `qtc_${crypto.randomBytes(16).toString('base64url')}`;
  const secret = input.confidential ? `qts_${crypto.randomBytes(32).toString('base64url')}` : null;
  await (
    await clients()
  ).insertOne({clientId, clientName: input.clientName, redirectUris: input.redirectUris, secretHash: secret ? hash(secret) : null, createdAt: new Date()});
  return {clientId, secret};
}

export async function findClient(clientId: unknown): Promise<OAuthClient | null> {
  if (typeof clientId !== 'string' || !/^qtc_[\w-]{10,60}$/.test(clientId)) return null;
  const c = await (await clients()).findOne({clientId});
  return c ? {clientId: c.clientId, clientName: c.clientName, redirectUris: c.redirectUris || [], secretHash: c.secretHash || null} : null;
}

/** Does the secret match (apps registered without one need none)? Compared in constant time. */
export function secretMatches(client: OAuthClient, secret: string | null) {
  if (!client.secretHash) return true;
  if (!secret) return false;
  const a = Buffer.from(hash(secret));
  const b = Buffer.from(client.secretHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── The approval step ─────────────────────────────────────────────────────────
export interface AuthRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
  scope: string;
  resource: string;
}

const secretKey = () => process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || '';

/** Signs the approval form so only the page we showed this user can submit it (10 minutes). */
export function signApproval(userEmail: string, req: AuthRequest, at = Date.now()) {
  const body = JSON.stringify([userEmail, req.clientId, req.redirectUri, req.codeChallenge, req.state, req.scope, req.resource, at]);
  return `${at}.${crypto.createHmac('sha256', secretKey()).update(body).digest('base64url')}`;
}
export function approvalValid(sig: unknown, userEmail: string, req: AuthRequest) {
  if (typeof sig !== 'string' || !secretKey()) return false;
  const at = Number(sig.split('.')[0]);
  if (!Number.isFinite(at) || Date.now() - at > 10 * 60_000 || at > Date.now() + 60_000) return false;
  const want = Buffer.from(signApproval(userEmail, req, at));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** A one-time code (5 minutes) for the app to swap for tokens. */
export async function createCode(userEmail: string, req: AuthRequest) {
  const code = `qta_${crypto.randomBytes(32).toString('base64url')}`;
  await (await codes()).insertOne({codeHash: hash(code), userEmail, ...req, expiresAt: new Date(Date.now() + 5 * 60_000), createdAt: new Date()});
  return code;
}

/** Use up a code: returns what it was issued for, or null (unknown, expired or already used). */
export async function takeCode(code: unknown) {
  if (typeof code !== 'string' || !/^qta_[\w-]{20,100}$/.test(code)) return null;
  const col = await codes();
  const doc = await col.findOne({codeHash: hash(code)});
  if (!doc) return null;
  const r = await col.deleteOne({_id: doc._id});
  if (r.deletedCount !== 1 || new Date(doc.expiresAt).getTime() < Date.now()) return null;
  return doc as unknown as AuthRequest & {userEmail: string};
}

export const pkceMatches = (verifier: unknown, challenge: string) =>
  typeof verifier === 'string' && /^[\w.~-]{43,128}$/.test(verifier) && crypto.createHash('sha256').update(verifier).digest('base64url') === challenge;

/** Reads the fields of an authorize request; null when the app or its return address can't be trusted. */
export async function readAuthRequest(get: (k: string) => string | null, origin: string) {
  const client = await findClient(get('client_id'));
  const redirectUri = get('redirect_uri') || (client?.redirectUris.length === 1 ? client.redirectUris[0] : '');
  if (!client) return {fatal: 'This app isn’t registered with the site. Remove the connector and add it again.'} as const;
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) return {fatal: 'The app asked to return to an address it didn’t register.'} as const;
  const back = (error: string, description: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set('error', error);
    u.searchParams.set('error_description', description);
    if (get('state')) u.searchParams.set('state', get('state') as string);
    u.searchParams.set('iss', origin);
    return {redirect: u.toString()} as const;
  };
  if (get('response_type') !== 'code') return back('unsupported_response_type', 'Only response_type=code is supported');
  if ((get('state') || '').length > 8000) return back('invalid_request', 'state is too long');
  const challenge = get('code_challenge') || '';
  if (!/^[\w-]{43,128}$/.test(challenge) || (get('code_challenge_method') || 'plain') !== 'S256') return back('invalid_request', 'PKCE with S256 is required');
  const req: AuthRequest = {
    clientId: client.clientId,
    redirectUri,
    codeChallenge: challenge,
    // Passed back untouched: apps like Gemini put a long encrypted value here and check it on return
    state: get('state') || '',
    scope: SCOPE,
    resource: (get('resource') || resourceOf(origin)).slice(0, 300),
  };
  return {client, req} as const;
}
