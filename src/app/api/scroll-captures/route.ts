import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';
import {getDriveClient} from '@/lib/googleDrive';

async function client() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const tokens = await getGoogleTokensForUser(session.user.id);
  if (!tokens?.accessToken) return null;
  return getDriveClient(tokens.accessToken, tokens.refreshToken);
}

export async function GET() {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  const res = await drive.files.list({
    q: "name contains 'scroll-capture-' and trashed = false",
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink)',
    orderBy: 'modifiedTime desc',
    pageSize: 100,
  });
  return NextResponse.json(res.data.files || []);
}

export async function DELETE(req: NextRequest) {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  const {searchParams} = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({error: 'id is required'}, {status: 400});
  await drive.files.delete({fileId: id});
  return NextResponse.json({ok: true});
}
