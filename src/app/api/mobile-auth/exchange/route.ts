import {NextResponse} from 'next/server';

import clientPromise from '@/lib/mongodb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION = 'mobile_auth_codes';
const MAX_AGE_MS = 2 * 60 * 1000; // 2 minutes
const SESSION_SECONDS = 60 * 60 * 24 * 30; // 30 days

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
    | {cookieName?: string; cookieValue?: string; createdAt?: Date}
    | null
    | undefined;

  if (!doc?.cookieName || !doc?.cookieValue || !doc?.createdAt) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }

  const age = Date.now() - new Date(doc.createdAt).getTime();
  if (age > MAX_AGE_MS) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }

  const res = NextResponse.redirect(new URL(safeTo, url.origin));
  const isSecure = url.protocol === 'https:' || doc.cookieName.startsWith('__Secure-');

  res.cookies.set(doc.cookieName, doc.cookieValue, {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });

  return res;
}
