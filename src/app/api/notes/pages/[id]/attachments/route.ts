import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {ownsPage} from '@/lib/noteAttachments';
import {requireUser} from '@/lib/requireUser';
import Attachment from '@/models/Attachment';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    id: string; // pageId
  };
}

export async function GET(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  try {
    await dbConnect();
    if (!(await ownsPage(params.id, gate.session.user.email as string))) {
      return NextResponse.json({error: 'Page not found'}, {status: 404});
    }
    // All attachments for this page, without the stored file bytes
    const attachments = await Attachment.find({pageId: params.id}).select('-data').sort({createdAt: -1});
    return NextResponse.json({success: true, data: attachments});
  } catch (error) {
    console.error('Fetch attachments error:', error);
    return NextResponse.json({error: 'Failed to fetch attachments'}, {status: 500});
  }
}
