import {NextRequest, NextResponse} from 'next/server';
import {Readable} from 'stream';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';
import {google} from 'googleapis';
import {getOAuth2Client, getDriveClient} from '@/lib/googleDrive';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) {
    return NextResponse.json({error: 'Google Drive is not connected. Sign out and sign in with Google.'}, {status: 401});
  }
  const oauth = getOAuth2Client(tokens.accessToken, tokens.refreshToken);

  const {searchParams} = new URL(req.url);
  const folder = searchParams.get('folder') || 'root';
  const q = searchParams.get('q');
  const pageSize = Number(searchParams.get('pageSize') || '100');
  const pageToken = searchParams.get('pageToken') || undefined;

  const drive = google.drive({version: 'v3', auth: oauth});
  const params: any = {
    pageSize: Math.min(Math.max(pageSize, 1), 100),
    pageToken,
    fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink,iconLink)',
    orderBy: 'modifiedTime desc',
  };
  if (q) {
    params.q = `name contains '${q.replace(/'/g, "\\'")}' and trashed = false`;
  } else {
    params.q = `'${folder}' in parents and trashed = false`;
  }

  const res = await drive.files.list(params);
  // NOTE: the fresh access token is deliberately NOT returned here — tokens
  // stay server-side. (An earlier version returned it in the response.)
  return NextResponse.json({files: res.data.files || [], nextPageToken: res.data.nextPageToken});
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) {
    return NextResponse.json({error: 'Google Drive is not connected. Sign out and sign in with Google.'}, {status: 401});
  }
  const drive = getDriveClient(tokens.accessToken, tokens.refreshToken);
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const parentId = (formData.get('parentId') as string | null) || 'root';
  if (!file) return NextResponse.json({error: 'No file provided'}, {status: 400});
  const buf = Buffer.from(await file.arrayBuffer());
  const stream = Readable.from(buf);
  const res = await drive.files.create({
    requestBody: {name: file.name, mimeType: file.type, parents: [parentId]},
    media: {mimeType: file.type, body: stream},
    fields: 'id,name,mimeType,size,webViewLink',
  });
  return NextResponse.json(res.data);
}
