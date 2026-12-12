import crypto from 'node:crypto';

import {ObjectId} from 'mongodb';

import {isTrustedEmail} from '@/lib/auth';
import {getClientPromise} from '@/lib/mongodb';

/**
 * Personal access tokens that let an AI app (Claude) act on your behalf through /api/mcp,
 * and a short log of what it did. Only a hash of each token is stored; the token itself
 * is shown once, when it's made.
 */

const db = async () => (await getClientPromise()).db(process.env.MONGODB_DB || 'qt_portfolio');
const tokens = async () => (await db()).collection('mcp_tokens');
const calls = async () => (await db()).collection('mcp_calls');

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export interface TokenInfo {
  id: string;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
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
  }));
}

export async function revokeToken(userEmail: string, id: string) {
  if (!ObjectId.isValid(id)) return false;
  const r = await (await tokens()).updateOne({_id: new ObjectId(id), userEmail, revokedAt: null}, {$set: {revokedAt: new Date()}});
  return r.modifiedCount > 0;
}

/** Whether this account may use notes (the same rule as signing in to /notes), checked fresh on every call. */
async function hasNotesAccess(userEmail: string) {
  if (isTrustedEmail(userEmail)) return true;
  const user = await (await db()).collection('users').findOne({email: userEmail}, {projection: {notesEnabled: 1}});
  return !!user?.notesEnabled;
}

/** Who a token belongs to, or null if it's unknown, revoked, or the account has lost access to notes. */
export async function userForToken(token: string): Promise<{userEmail: string; tokenId: string} | null> {
  if (!/^qtp_[\w-]{20,100}$/.test(token)) return null;
  const col = await tokens();
  const t = await col.findOne({tokenHash: hash(token), revokedAt: null}, {projection: {userEmail: 1, lastUsedAt: 1}});
  if (!t?.userEmail || !(await hasNotesAccess(t.userEmail))) return null;
  // "Last used" only needs to be roughly right
  if (!t.lastUsedAt || Date.now() - new Date(t.lastUsedAt).getTime() > 5 * 60_000) {
    await col.updateOne({_id: t._id}, {$set: {lastUsedAt: new Date()}}).catch(() => undefined);
  }
  return {userEmail: t.userEmail, tokenId: String(t._id)};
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
