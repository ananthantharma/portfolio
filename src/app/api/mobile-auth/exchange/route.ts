import crypto from 'crypto';
import {NextResponse} from 'next/server';
import {encode} from 'next-auth/jwt';

import {getGoogleTokensForUser} from '@/lib/googleTokens';
import clientPromise from '@/lib/mongodb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION = 'mobile_auth_codes';
const MAX_AGE_MS = 2 * 60 * 1000; // 2 minutes
const SESSION_SECONDS = 60 * 60 * 24 * 30; // 30 days

function verifierMatches(verifier: string, challenge: string): boolean {
  if (verifier.length < 43 || verifier.length > 128) return false;
  const hashed = Buffer.from(crypto.createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return hashed.length === expected.length && crypto.timingSafeEqual(hashed, expected);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code') || '';
  const rawTo = url.searchParams.get('to') || '/tasks';
  const safeTo = rawTo.startsWith('/') && !rawTo.startsWith('//') ? rawTo : '/tasks';

  if (!code || code.length < 16) {
    return NextResponse.redirect(new URL('/login?error=InvalidMobileCode', url.origin));
  }

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const col = db.collection(COLLECTION);

  // Atomically consume the one-time handoff code
  const result = await col.findOneAndDelete({code});
  const doc = result?.value as
    | {
        userId?: string;
        userEmail?: string;
        userName?: string | null;
        userImage?: string | null;
        createdAt?: Date;
        challenge?: string;
      }
    | null
    | undefined;

  if (!doc?.userId || !doc?.userEmail || !doc?.createdAt) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }

  // A code issued with a PKCE challenge only works with the matching verifier
  if (doc.challenge && !verifierMatches(url.searchParams.get('verifier') || '', doc.challenge)) {
    return NextResponse.redirect(new URL('/login?error=InvalidMobileCode', url.origin));
  }

  const age = Date.now() - new Date(doc.createdAt).getTime();
  if (age > MAX_AGE_MS) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }

  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    console.error('mobile-auth: NEXTAUTH_SECRET is not set');
    return NextResponse.redirect(new URL('/login?error=Configuration', url.origin));
  }

  // Mint a fresh session for the app (the same encrypted, httpOnly JWT a web
  // sign-in produces) instead of replaying a cookie copied into the database.
  const google = await getGoogleTokensForUser(doc.userId);
  const sessionToken = await encode({
    secret,
    maxAge: SESSION_SECONDS,
    token: {
      sub: doc.userId,
      uid: doc.userId,
      email: doc.userEmail,
      name: doc.userName ?? doc.userEmail,
      picture: doc.userImage ?? null,
      ...(google
        ? {provider: 'google', accessToken: google.accessToken, refreshToken: google.refreshToken, expiresAt: google.expiresAt}
        : {provider: 'credentials'}),
    },
  });

  const res = NextResponse.redirect(new URL(safeTo, url.origin));
  const isSecure = url.protocol === 'https:';
  const cookieName = isSecure ? '__Secure-next-auth.session-token' : 'next-auth.session-token';

  res.cookies.set(cookieName, sessionToken, {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });

  return res;
}
