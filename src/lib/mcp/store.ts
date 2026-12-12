import crypto from 'node:crypto';

import {ObjectId} from 'mongodb';

import {isTrustedEmail} from '@/lib/auth';
import {getClientPromise} from '@/lib/mongodb';

/**
 * Tokens that let an AI app (Claude, Gemini) act on your behalf through /api/mcp, and a short log
 * of what it did. Two kinds share one collection:
 * - personal tokens you make on /connect-claude and paste into the app (never expire), and
 * - OAuth tokens an app gets after you approve it (expire hourly, renewed with a refresh token).
 * Only hashes are stored; a token itself is seen only when it's made.
 */

const db = async () => (await getClientPromise()).db(process.env.MONGODB_DB || 'qt_portfolio');
const tokens = async () => (await db()).collection('mcp_tokens');
const calls = async () => (await db()).collection('mcp_calls');

export const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const ACCESS_TTL_S = 3600;
const REFRESH_TTL_MS = 90 * 864e5;

export interface TokenInfo {
  id: string;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** 'oauth' for an app that signed in itself; personal tokens leave it out */
  kind?: 'oauth';
}

/** A new token for this user. The plain token is returned only here. */
export async function createToken(userEmail: string, name: string): Promise<{token: string; info: TokenInfo}> {
  const token = `qtp_${crypto.randomBytes(32).toString('base64url')}`;
  const doc = {userEmail, name: name.trim().slice(0, 60) || 'Claude', tokenHash: hash(token), hint: token.slice(-4), createdAt: new Date(), lastUsedAt: null, revokedAt: null};
  const r = await (await tokens()).insertOne(doc);
  return {token, info: {id: String(r.insertedId), name: doc.name, hint: doc.hint, createdAt: doc.createdAt.toISOString(), lastUsedAt: null}};
}

export async function listTokens(userEmail: string): Promise<TokenInfo[]> {
  const list = await (await tokens()).find({userEmail, revokedAt: null}, {projection: {tokenHash: 0}}).sort({createdAt: -1}).toArray();
  return list.map(t => ({
    id: String(t._id),
    name: t.name,
    hint: t.hint,
    createdAt: new Date(t.createdAt).toISOString(),
    lastUsedAt: t.lastUsedAt ? new Date(t.lastUsedAt).toISOString() : null,
    ...(t.kind === 'oauth' ? {kind: 'oauth' as const} : {}),
  }));
}

export async function revokeToken(userEmail: string, id: string) {
  if (!ObjectId.isValid(id)) return false;
  const r = await (await tokens()).updateOne({_id: new ObjectId(id), userEmail, revokedAt: null}, {$set: {revokedAt: new Date()}});
  return r.modifiedCount > 0;
}

/** Whether this account may use notes (the same rule as signing in to /notes), checked fresh on every call. */
export async function hasNotesAccess(userEmail: string) {
  if (isTrustedEmail(userEmail)) return true;
  const user = await (await db()).collection('users').findOne({email: userEmail}, {projection: {notesEnabled: 1}});
  return !!user?.notesEnabled;
}

/** Who a token belongs to, or null if it's unknown, revoked, or the account has lost access to notes. */
export async function userForToken(token: string): Promise<{userEmail: string; tokenId: string} | null> {
  if (!/^qtp_[\w-]{20,100}$/.test(token)) return null;
  const col = await tokens();
  const t = await col.findOne({tokenHash: hash(token), revokedAt: null}, {projection: {userEmail: 1, lastUsedAt: 1, expiresAt: 1}});
  if (!t?.userEmail || (t.expiresAt && new Date(t.expiresAt).getTime() < Date.now()) || !(await hasNotesAccess(t.userEmail))) return null;
  // "Last used" only needs to be roughly right
  if (!t.lastUsedAt || Date.now() - new Date(t.lastUsedAt).getTime() > 5 * 60_000) {
    await col.updateOne({_id: t._id}, {$set: {lastUsedAt: new Date()}}).catch(() => undefined);
  }
  return {userEmail: t.userEmail, tokenId: String(t._id)};
}

// ── OAuth tokens ──────────────────────────────────────────────────────────────
export interface OAuthTokens {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}
const fresh = () => ({
  access: `qtp_${crypto.randomBytes(32).toString('base64url')}`,
  refresh: `qtr_${crypto.randomBytes(32).toString('base64url')}`,
});

/** A new connection for an app the user just approved. */
export async function issueOAuthTokens(userEmail: string, clientId: string, clientName: string, scope: string): Promise<OAuthTokens> {
  const t = fresh();
  const now = Date.now();
  await (
    await tokens()
  ).insertOne({
    userEmail,
    name: clientName.slice(0, 60) || 'Connected app',
    kind: 'oauth',
    clientId,
    scope,
    tokenHash: hash(t.access),
    refreshHash: hash(t.refresh),
    hint: '',
    createdAt: new Date(now),
    lastUsedAt: null,
    revokedAt: null,
    expiresAt: new Date(now + ACCESS_TTL_S * 1000),
    refreshExpiresAt: new Date(now + REFRESH_TTL_MS),
  });
  return {access_token: t.access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: t.refresh, scope};
}

/** Swap a refresh token for new tokens (the old refresh token stops working). Null if it's not valid. */
export async function refreshOAuthTokens(refreshToken: string, clientId: string): Promise<OAuthTokens | null> {
  if (!/^qtr_[\w-]{20,100}$/.test(refreshToken)) return null;
  const col = await tokens();
  const old = await col.findOne({refreshHash: hash(refreshToken), revokedAt: null, kind: 'oauth'});
  if (!old || old.clientId !== clientId || new Date(old.refreshExpiresAt).getTime() < Date.now()) return null;
  if (!(await hasNotesAccess(old.userEmail))) return null;
  const t = fresh();
  const now = Date.now();
  const r = await col.updateOne(
    {_id: old._id, refreshHash: old.refreshHash, revokedAt: null},
    {$set: {tokenHash: hash(t.access), refreshHash: hash(t.refresh), expiresAt: new Date(now + ACCESS_TTL_S * 1000), refreshExpiresAt: new Date(now + REFRESH_TTL_MS)}},
  );
  if (r.modifiedCount !== 1) return null; // used twice at once
  return {access_token: t.access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: t.refresh, scope: old.scope || 'workspace'};
}

export interface CallInfo {
  tool: string;
  summary: string;
  ok: boolean;
  error?: string;
  at: string;
}

/** Remember what was done (never breaks the call itself). */
export async function logCall(userEmail: string, tokenId: string, tool: string, summary: string, ok: boolean, error?: string) {
  try {
    await (await calls()).insertOne({userEmail, tokenId, tool, summary: summary.slice(0, 200), ok, error: error?.slice(0, 300) || null, at: new Date()});
  } catch (e) {
    console.error('MCP call log failed:', e);
  }
}

export async function recentCalls(userEmail: string, limit = 40): Promise<CallInfo[]> {
  const list = await (await calls()).find({userEmail}).sort({at: -1}).limit(limit).toArray();
  return list.map(c => ({tool: c.tool, summary: c.summary, ok: !!c.ok, ...(c.error ? {error: c.error} : {}), at: new Date(c.at).toISOString()}));
}
