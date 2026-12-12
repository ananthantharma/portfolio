import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {approvalValid, createCode, originOf, readAuthRequest} from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

/** The Allow / Cancel buttons on /oauth/authorize. Sends you back to the app with a one-time code. */
export async function POST(req: Request) {
  const origin = originOf(req.headers);
  const form = await req.formData();
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' ? v : null;
  };
  const parsed = await readAuthRequest(
    k => (k === 'response_type' ? 'code' : k === 'code_challenge_method' ? 'S256' : get(k)),
    origin,
  );
  if ('fatal' in parsed) return new NextResponse(parsed.fatal, {status: 400});
  if ('redirect' in parsed) return NextResponse.redirect(parsed.redirect as string, 303);
  const {req: authReq} = parsed;
  authReq.resource = get('resource') || authReq.resource;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email || !session.user.notesEnabled || !approvalValid(get('sig'), email, authReq)) {
    return new NextResponse('This approval page has expired. Go back to the app and try connecting again.', {status: 400});
  }

  const back = new URL(authReq.redirectUri);
  if (get('decision') === 'allow') {
    back.searchParams.set('code', await createCode(email, authReq));
  } else {
    back.searchParams.set('error', 'access_denied');
  }
  if (authReq.state) back.searchParams.set('state', authReq.state);
  back.searchParams.set('iss', origin);
  return NextResponse.redirect(back.toString(), 303);
}
