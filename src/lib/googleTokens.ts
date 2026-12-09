import {drive_v3, google} from 'googleapis';
import {ObjectId} from 'mongodb';

import clientPromise from './mongodb';

/**
 * Google OAuth tokens, SERVER-SIDE ONLY.
 *
 * Tokens are never put on the client session (see the session callback in
 * src/lib/auth.ts). Server routes that call Google Drive / Calendar get them
 * here instead. The source of truth is the `accounts` collection, which the
 * JWT callback keeps current on every Google sign-in and token refresh.
 */

type SessionLike = {user?: {id?: string | null; email?: string | null} | null} | null | undefined;

interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  /** Unix seconds */
  expiresAt?: number;
}

export async function getGoogleTokensForUser(userId: string | null | undefined): Promise<StoredTokens | null> {
  if (!userId || !ObjectId.isValid(userId)) return null;
  const client = await clientPromise;
  const account = await client
    .db('qt_portfolio')
    .collection('accounts')
    .findOne({provider: 'google', userId: new ObjectId(userId)});
  if (!account?.access_token) return null;
  return {
    accessToken: account.access_token as string,
    refreshToken: (account.refresh_token as string | undefined) || undefined,
    expiresAt: typeof account.expires_at === 'number' ? account.expires_at : undefined,
  };
}

async function saveRefreshedTokens(userId: string, tokens: {access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null}) {
  if (!tokens.access_token) return;
  const $set: Record<string, unknown> = {access_token: tokens.access_token};
  if (tokens.refresh_token) $set.refresh_token = tokens.refresh_token;
  if (tokens.expiry_date) $set.expires_at = Math.floor(tokens.expiry_date / 1000);
  const client = await clientPromise;
  await client
    .db('qt_portfolio')
    .collection('accounts')
    .updateOne({provider: 'google', userId: new ObjectId(userId)}, {$set});
}

/**
 * An OAuth2 client for the signed-in user's Google account, or null when the
 * user has not connected Google. It refreshes an expired access token on its
 * own (using the stored expiry) and writes the new token back to the DB.
 */
export async function getGoogleAuth(session: SessionLike) {
  const userId = session?.user?.id || undefined;
  if (!userId) return null;
  const stored = await getGoogleTokensForUser(userId);
  if (!stored) return null;

  const auth = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
  auth.setCredentials({
    access_token: stored.accessToken,
    refresh_token: stored.refreshToken,
    expiry_date: stored.expiresAt ? stored.expiresAt * 1000 : undefined,
  });
  auth.on('tokens', tokens => {
    saveRefreshedTokens(userId, tokens).catch(err => console.error('Could not save refreshed Google token:', err));
  });
  return auth;
}

/** A current (refreshed if needed) Google access token for raw fetch() calls, or null. */
export async function getGoogleAccessToken(session: SessionLike): Promise<string | null> {
  const auth = await getGoogleAuth(session);
  if (!auth) return null;
  try {
    const {token} = await auth.getAccessToken();
    return token || null;
  } catch (err) {
    console.error('Google token refresh failed:', err);
    // Fall back to the stored token; Google will answer 401 if it is really dead
    return (auth.credentials.access_token as string | undefined) || null;
  }
}

/** A Drive client for the signed-in user, or null when Google is not connected. */
export async function getGoogleDrive(session: SessionLike): Promise<drive_v3.Drive | null> {
  const auth = await getGoogleAuth(session);
  return auth ? google.drive({version: 'v3', auth}) : null;
}
