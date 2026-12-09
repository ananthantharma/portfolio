import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';
import {getDriveClient} from '@/lib/googleDrive';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) {
    return NextResponse.json({error: 'Google Drive is not connected. Sign out and sign in with Google.'}, {status: 401});
  }
  const drive = getDriveClient(tokens.accessToken, tokens.refreshToken);
  const {searchParams} = new URL(req.url);
  const id = searchParams.get('id');
  const folder = searchParams.get('folder') || 'root';
  const pageSize = Number(searchParams.get('pageSize') || '20');
  const q = searchParams.get('q');

  if (id) {
    const file = await drive.files.get({fileId: id, fields: 'id,name,mimeType,webViewLink,thumbnailLink'});
    return NextResponse.json(file.data);
  }

  const params: any = {
    pageSize: Math.min(Math.max(pageSize, 1), 100),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink,iconLink)',
    orderBy: 'modifiedTime desc',
  };
  if (q) {
    params.q = `name contains '${q.replace(/'/g, "\\'")}' and trashed = false`;
  } else {
    params.q = `'${folder}' in parents and trashed = false`;
  }

  const res = await drive.files.list(params);
  return NextResponse.json(res.data.files || []);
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
  const body = await req.json();
  const {name, parentId} = body;
  if (!name) return NextResponse.json({error: 'name is required'}, {status: 400});
  const folder = await drive.files.create({
    requestBody: {name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId || 'root']},
    fields: 'id,name',
  });
  return NextResponse.json(folder.data);
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) {
    return NextResponse.json({error: 'Google Drive is not connected. Sign out and sign in with Google.'}, {status: 401});
  }
  const drive = getDriveClient(tokens.accessToken, tokens.refreshToken);
  const {searchParams} = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({error: 'id is required'}, {status: 400});
  await drive.files.delete({fileId: id});
  return NextResponse.json({ok: true});
}
