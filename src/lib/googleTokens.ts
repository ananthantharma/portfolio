import {ObjectId} from 'mongodb';

import clientPromise from './mongodb';

/**
 * Read a user's Google OAuth tokens from the accounts collection.
 * SERVER-SIDE ONLY — tokens must never be sent to the browser. They used to
 * ride in the client session object; the session callback no longer attaches
 * them (see src/lib/auth.ts). Server routes that need Drive/Calendar access
 * call this instead.
 *
 * The googleapis OAuth2 client refreshes an expired access token
 * automatically from the refresh token, so a stale access_token here is fine.
 */
export async function getGoogleTokensForUser(
  userId: string | undefined,
): Promise<{accessToken?: string; refreshToken?: string} | null> {
  if (!userId || !ObjectId.isValid(userId)) return null;
  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const account = await db
    .collection('accounts')
    .findOne({provider: 'google', userId: new ObjectId(userId)});
  if (!account) return null;
  return {
    accessToken: account.access_token as string | undefined,
    refreshToken: account.refresh_token as string | undefined,
  };
}
