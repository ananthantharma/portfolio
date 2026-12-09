import {NextRequest, NextResponse} from 'next/server';
import {encode} from 'next-auth/jwt';
import clientPromise from '@/lib/mongodb';

const SESSION_SECONDS = 30 * 24 * 60 * 60;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const requestedTo = url.searchParams.get('to') || '/dashboard';
  const to = requestedTo.startsWith('/') && !requestedTo.startsWith('//') ? requestedTo : '/dashboard';
  if (!code) return NextResponse.redirect(new URL('/login?error=MissingMobileCode', url.origin));

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const result = await db
    .collection('mobile_auth')
    .findOneAndDelete({code}, {projection: {userId: 1, userEmail: 1, createdAt: 1}});

  // mongodb v6 returns the document directly; older shapes wrap it in {value}.
  const doc = (result as any)?.value ?? result;
  if (!doc?.userId || !doc?.userEmail || !doc?.createdAt) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }
  const ageMs = Date.now() - new Date(doc.createdAt).getTime();
  if (ageMs > 15 * 60 * 1000) {
    return NextResponse.redirect(new URL('/login?error=ExpiredMobileCode', url.origin));
  }

  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    return NextResponse.redirect(new URL('/login?error=Configuration', url.origin));
  }

  // Mint a fresh session JWT server-side instead of copying a browser
  // cookie value out of the database.
  const token = await encode({
    secret,
    token: {uid: doc.userId, provider: 'google', email: doc.userEmail, name: doc.userEmail},
    maxAge: SESSION_SECONDS,
  });

  const res = NextResponse.redirect(new URL(to, url.origin));
  const cookieName =
    url.protocol === 'https:' ? '__Secure-next-auth.session-token' : 'next-auth.session-token';
  res.cookies.set(cookieName, token, {
    httpOnly: true,
    secure: url.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
  return res;
}
