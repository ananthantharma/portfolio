import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {ownsPage} from '@/lib/noteAttachments';
import {requireUser} from '@/lib/requireUser';
import {fileHeaders} from '@/lib/storedFile';
import Attachment from '@/models/Attachment';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    id: string;
  };
}

const notFound = () => NextResponse.json({error: 'Attachment not found'}, {status: 404});

/** The attachment, only when it sits on one of this user's pages. */
async function findOwned(id: string, email: string, withData: boolean) {
  if (!mongoose.isValidObjectId(id)) return null;
  const attachment = await (withData ? Attachment.findById(id) : Attachment.findById(id).select('-data'));
  if (!attachment || !(await ownsPage(attachment.pageId, email))) return null;
  return attachment;
}

export async function GET(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  try {
    await dbConnect();
    const attachment = await findOwned(params.id, gate.session.user.email as string, true);
    if (!attachment) return notFound();
    if (!attachment.data) {
      // Drive and Blob files live elsewhere
      return attachment.webViewLink ? NextResponse.redirect(attachment.webViewLink) : notFound();
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new Response(attachment.data as any, {
      headers: {...fileHeaders(attachment.filename, attachment.contentType), 'Content-Length': attachment.size.toString()},
    });
  } catch (error) {
    console.error('Download error:', error);
    return NextResponse.json({error: 'Failed to download file'}, {status: 500});
  }
}

export async function DELETE(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  try {
    await dbConnect();
    const attachment = await findOwned(params.id, gate.session.user.email as string, false);
    if (!attachment) return notFound();
    await Attachment.deleteOne({_id: attachment._id});
    return NextResponse.json({success: true, message: 'Attachment deleted'});
  } catch (error) {
    console.error('Delete error:', error);
    return NextResponse.json({error: 'Failed to delete file'}, {status: 500});
  }
}
