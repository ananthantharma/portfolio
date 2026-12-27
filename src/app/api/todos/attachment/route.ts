import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {fileHeaders, fromDataUrl} from '@/lib/storedFile';
import ToDo from '@/models/ToDo';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }

  const {searchParams} = new URL(request.url);
  const todoId = searchParams.get('todoId');
  const indexStr = searchParams.get('index');

  if (!todoId || !indexStr) {
    return NextResponse.json({error: 'Missing parameters'}, {status: 400});
  }

  const index = parseInt(indexStr, 10);
  if (isNaN(index)) {
    return NextResponse.json({error: 'Invalid index'}, {status: 400});
  }

  await dbConnect();

  try {
    // We need to fetch the specific attachment data.
    // Since we are excluding data in the main list, we must fetch it here.
    // We fetch only the attachment at the specific index if possible,
    // but Mongoose projection for array element is tricky with simple find.
    // Easier to fetch the document (with data) and extract.
    // Note: This effectively transfers the data from DB to Function, then to User.
    // This counts as Function Transfer, but it only happens ON CLICK, not polling.
    const todo = await ToDo.findOne({_id: todoId, userEmail: session.user.email});

    if (!todo) {
      return NextResponse.json({error: 'Not found'}, {status: 404});
    }

    if (!todo.attachments || !todo.attachments[index]) {
      return NextResponse.json({error: 'Attachment not found'}, {status: 404});
    }

    const attachment = todo.attachments[index];
    const file = fromDataUrl(attachment.data);

    if (!file) {
      // If it's a Drive file or has no data, we can't serve it directly as binary
      if (attachment.webViewLink) {
        return NextResponse.redirect(attachment.webViewLink);
      }
      return NextResponse.json({error: 'No content available'}, {status: 404});
    }

    return new NextResponse(file.data as unknown as BodyInit, {headers: {...fileHeaders(attachment.name, file.type), 'Content-Length': file.data.length.toString()}});
  } catch (error) {
    console.error('Error serving attachment:', error);
    return NextResponse.json({error: 'Internal Server Error'}, {status: 500});
  }
}
