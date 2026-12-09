import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

// The proxy forwards ONLY Gemini model paths. It used to forward any path,
// which turned the route into an open proxy to Google APIs. The /api/proxy
// rewrite in vercel.json was removed so this route (with its session check)
// is the only handler for the path.
const ALLOWED_PATH_PREFIXES = ['v1beta/models/'];

export async function GET(req: NextRequest, {params}: {params: {path: string[]}}) {
  return handleProxy(req, params);
}

export async function POST(req: NextRequest, {params}: {params: {path: string[]}}) {
  return handleProxy(req, params);
}

async function handleProxy(req: NextRequest, params: {params: {path: string[]}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`proxy:${getClientIp(req)}`, 60, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }

  const path = params.path.join('/');
  if (!ALLOWED_PATH_PREFIXES.some(prefix => path.startsWith(prefix))) {
    return NextResponse.json({error: 'Forbidden: this proxy only serves Gemini model paths.'}, {status: 403});
  }

  const url = new URL(req.url);
  const target = new URL(`https://generativelanguage.googleapis.com/${path}`);
  target.search = url.search;

  const headers = new Headers(req.headers);
  headers.delete('host');
  headers.delete('cookie');
  headers.delete('authorization');

  const init: RequestInit = {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(),
  };

  const res = await fetch(target.toString(), init);
  const body = await res.arrayBuffer();
  const outHeaders = new Headers(res.headers);
  outHeaders.delete('set-cookie');
  return new NextResponse(body, {status: res.status, headers: outHeaders});
}
