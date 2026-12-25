import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {ADMIN_EMAIL, authOptions} from '@/lib/auth';
import {InputError} from '@/lib/greetings';
import {change, isGreetingsAdmin, loadState} from '@/lib/greetingsServer';

export const dynamic = 'force-dynamic';

/** A response to return as-is unless the caller is the site's owner. */
async function refuse() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({error: 'Sign in again to continue.'}, {status: 401});
  if (!isGreetingsAdmin(session.user.email)) return NextResponse.json({error: 'You do not have access to this page.'}, {status: 403});
  return null;
}
const failed = (e: unknown) => {
  if (e instanceof InputError) return NextResponse.json({error: e.message}, {status: 400});
  console.error('Greetings:', e);
  return NextResponse.json({error: 'Something went wrong. Please try again.'}, {status: 500});
};

export async function GET() {
  const no = await refuse();
  if (no) return no;
  try {
    return NextResponse.json(await loadState(ADMIN_EMAIL), {headers: {'Cache-Control': 'no-store'}});
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: Request) {
  const no = await refuse();
  if (no) return no;
  if (!req.headers.get('content-type')?.includes('application/json')) return NextResponse.json({error: 'Send JSON.'}, {status: 415});
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new InputError('Nothing to save.');
    await change(ADMIN_EMAIL, body);
    return NextResponse.json(await loadState(ADMIN_EMAIL));
  } catch (e) {
    return failed(e);
  }
}
