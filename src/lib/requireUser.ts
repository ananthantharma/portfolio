import type {NextApiRequest, NextApiResponse} from 'next';
import {NextResponse} from 'next/server';
import {getServerSession, type Session} from 'next-auth';

import {authOptions} from './auth';

type Permission =
  | 'googleApiEnabled'
  | 'openAiApiEnabled'
  | 'notesEnabled'
  | 'secureLoginEnabled'
  | 'financeEnabled'
  | 'invoiceEnabled'
  | 'formFillEnabled'
  | 'stocksEnabled';

/**
 * App Router guard. Returns {session} for a signed-in user (with the permission,
 * when one is named), or {error} — a 401/403 response to return as-is.
 */
export async function requireUser(permission?: Permission): Promise<{session: Session; error?: undefined} | {session?: undefined; error: NextResponse}> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return {error: NextResponse.json({error: 'Unauthorized'}, {status: 401})};
  if (permission && !session.user[permission]) {
    return {error: NextResponse.json({error: 'You do not have access to this feature.'}, {status: 403})};
  }
  return {session};
}

/**
 * Pages Router guard. Sends a 401/403 and returns null when the caller may not
 * continue; otherwise returns the session.
 */
export async function requireApiUser(req: NextApiRequest, res: NextApiResponse, permission?: Permission): Promise<Session | null> {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    res.status(401).json({error: 'Unauthorized'});
    return null;
  }
  if (permission && !session.user[permission]) {
    res.status(403).json({error: 'You do not have access to this feature.'});
    return null;
  }
  return session;
}

/** Server-side Gemini key from the environment (several names are in use). */
export const serverGeminiKey = () =>
  process.env.GEMINI_AUTOFILL_KEY || process.env.Gemini_Key || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';

/**
 * Has this account been given access to anything? Anyone with a Google account
 * can sign in, so a session alone must not unlock what costs money: AI on the
 * site's own keys, or storage.
 */
export const isGrantedAccount = (session: Session) =>
  !!(session.user?.isTrusted || session.user?.googleApiEnabled || session.user?.notesEnabled || session.user?.openAiApiEnabled);
