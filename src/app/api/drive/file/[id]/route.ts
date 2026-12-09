import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';
import {getOAuth2Client} from '@/lib/googleDrive';

async function getToken(): Promise<string | null> {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) return null;
  let token: string = tokens.accessToken;
  try {
    const {token: fresh} = await getOAuth2Client(tokens.accessToken, tokens.refreshToken).getAccessToken();
    if (fresh) token = fresh;
  } catch {}
  return token;
}

export async function GET(_req: NextRequest, {params}: {params: {id: string}}) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({error: 'No access token. Please re-sign in.'}, {status: 401});
  }
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${params.id}?alt=media`, {
    headers: {Authorization: `Bearer ${token}`},
  });
  if (!res.ok) {
    return NextResponse.json({error: 'Failed to fetch file'}, {status: res.status});
  }
  const blob = await res.blob();
  return new NextResponse(blob, {headers: {'Content-Type': res.headers.get('content-type') || 'application/octet-stream'}});
}

function fail(msg: string, status: number) {
  return NextResponse.json({error: msg}, {status});
}

export async function POST(req: NextRequest, {params}: {params: {id: string}}) {
  const token = await getToken();
  if (!token) {
    return fail('Sign in to open this file.', 401);
  }

  const contentType = req.headers.get('content-type') || '';
  let text = '';
  let name = '';
  try {
    if (contentType.includes('application/json')) {
      const body = await req.json();
      text = typeof body.text === 'string' ? body.text : '';
      name = typeof body.name === 'string' ? body.name : '';
    } else {
      const form = await req.formData();
      const file = form.get('file');
      if (file instanceof File) {
        text = await file.text();
        name = file.name;
      }
    }
  } catch {
    return fail('Could not read the uploaded content.', 400);
  }

  const url = new URL(`https://www.googleapis.com/upload/drive/v3/files/${params.id}`);
  url.searchParams.set('uploadType', 'media');
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': contentType || 'text/plain'},
    body: text,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    return fail(`Drive update failed (${res.status}). ${detail.slice(0, 200)}`, 502);
  }
  return NextResponse.json({ok: true, name});
}
