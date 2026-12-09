import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';
import {getDriveClient} from '@/lib/googleDrive';
import clientPromise from '@/lib/mongodb';
import {ObjectId} from 'mongodb';

export async function GET(_req: NextRequest, {params}: {params: {id: string}}) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const todo = await db.collection('todos').findOne({_id: new ObjectId(params.id), userId: new ObjectId(session.user.id)});
  if (!todo) return NextResponse.json({error: 'Todo not found'}, {status: 404});

  const attachments = await db.collection('attachments').find({todoId: new ObjectId(params.id)}).sort({createdAt: -1}).toArray();

  for (const att of attachments) {
    if (att.storageType === 'drive' && att.fileId) {
      const tokens = await getGoogleTokensForUser(session.user.id);
      if (!tokens?.accessToken) continue;
      const drive = getDriveClient(tokens.accessToken, tokens.refreshToken);
      const meta = await drive.files.get({fileId: att.fileId, fields: 'id,name,mimeType,size,webViewLink,thumbnailLink,modifiedTime'});
      att.driveMeta = meta.data;
    }
  }

  return NextResponse.json({attachments});
}

export async function DELETE(req: NextRequest, {params}: {params: {id: string}}) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

  const {searchParams} = new URL(req.url);
  const attachmentId = searchParams.get('attachmentId');
  if (!attachmentId) return NextResponse.json({error: 'attachmentId is required'}, {status: 400});

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const att = await db.collection('attachments').findOne({_id: new ObjectId(attachmentId)});
  if (!att) return NextResponse.json({error: 'Attachment not found'}, {status: 404});

  const todo = await db.collection('todos').findOne({_id: new ObjectId(params.id), userId: new ObjectId(session.user.id)});
  if (!todo) return NextResponse.json({error: 'Todo not found'}, {status: 404});

  if (att.storageType === 'drive' && att.fileId) {
    const tokens = await getGoogleTokensForUser(session.user.id);
    if (tokens?.accessToken) {
      const drive = getDriveClient(tokens.accessToken, tokens.refreshToken);
      await drive.files.delete({fileId: att.fileId});
    }
  }

  await db.collection('attachments').deleteOne({_id: new ObjectId(attachmentId)});

  return NextResponse.json({ok: true});
}
