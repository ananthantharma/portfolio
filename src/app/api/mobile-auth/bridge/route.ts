import crypto from 'crypto';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import clientPromise from '@/lib/mongodb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION = 'mobile_auth_codes';

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch] || ch));
}

const APP_SCHEMES: Record<string, string> = {workspace: 'ananthanworkspace', notes: 'ananthannotes'};

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const url = new URL(req.url);
  const target = url.searchParams.get('to') || '/tasks';
  const safeTarget = target.startsWith('/') && !target.startsWith('//') ? target : '/tasks';
  // Which app to hand the code back to (fixed list; anything else is the original app)
  const app = url.searchParams.get('app') || '';
  const scheme = APP_SCHEMES[app] || APP_SCHEMES.workspace;
  // PKCE: the app keeps a secret verifier and sends only its SHA-256 here; the exchange
  // later needs the verifier, so another app that grabs the deep link cannot use the code.
  const rawChallenge = url.searchParams.get('challenge') || '';
  const challenge = /^[A-Za-z0-9_-]{43}$/.test(rawChallenge) ? rawChallenge : null;

  if (!session?.user?.email) {
    const signInUrl = new URL('/mobile-signin', url.origin);
    signInUrl.searchParams.set('to', safeTarget);
    if (APP_SCHEMES[app]) signInUrl.searchParams.set('app', app);
    if (challenge) signInUrl.searchParams.set('challenge', challenge);
    return NextResponse.redirect(signInUrl);
  }

  const code = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const cutoff = new Date(now.getTime() - 5 * 60 * 1000);

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const col = db.collection(COLLECTION);

  // Clean up any stale one-time codes and save the fresh one (valid for 2 minutes).
  // Only who the code is for is stored — never a session cookie — and the exchange
  // route mints a new session for the app.
  await col.deleteMany({createdAt: {$lt: cutoff}}).catch(() => undefined);
  await col.insertOne({
    code,
    userId: session.user.id,
    userEmail: session.user.email,
    userName: session.user.name ?? null,
    userImage: session.user.image ?? null,
    createdAt: now,
    ...(challenge ? {challenge} : {}),
  });

  const deepLink = `${scheme}://auth?code=${encodeURIComponent(code)}&to=${encodeURIComponent(safeTarget)}`;
  const emailLabel = escapeHtml(session.user.email);
  const escapedLink = escapeHtml(deepLink);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Returning to Notes &amp; Tasks</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0f172a;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 24px;
      box-sizing: border-box;
    }
    .card {
      width: 100%;
      max-width: 380px;
      background: #1e293b;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 24px;
      padding: 32px 24px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .icon {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 16px;
      background: linear-gradient(135deg, #4f46e5, #7c3aed);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      font-weight: 700;
    }
    h1 { margin: 0 0 8px; font-size: 20px; font-weight: 700; }
    p { margin: 0 0 24px; font-size: 14px; color: #94a3b8; line-height: 1.5; }
    .btn {
      display: inline-block;
      width: 100%;
      box-sizing: border-box;
      padding: 14px 20px;
      border-radius: 14px;
      background: linear-gradient(135deg, #4f46e5, #7c3aed);
      color: #ffffff;
      text-decoration: none;
      font-weight: 700;
      font-size: 15px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">✓</div>
    <h1>Signed in!</h1>
    <p>Signed in as <strong>${emailLabel}</strong>. Returning you to the Notes &amp; Tasks app…</p>
    <a class="btn" href="${escapedLink}">Open Notes &amp; Tasks</a>
  </div>
  <script>
    setTimeout(function () { window.location.href = ${JSON.stringify(deepLink)}; }, 120);
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
