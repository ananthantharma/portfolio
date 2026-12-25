import {isValidObjectId} from 'mongoose';
import {NextResponse} from 'next/server';

import {driveFilePath} from '@/lib/driveFiles';
import {servePictureData} from '@/lib/invoicesPicture';
import {invoiceAccess} from '@/lib/invoicesServer';
import Invoice from '@/models/Invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET: the whole picture. New invoices open it from Google Drive through this site; older ones have it stored in the record. */
export async function GET(req: Request, {params}: {params: {id: string}}) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  if (!isValidObjectId(params.id)) return new NextResponse(null, {status: 404});
  const doc = await Invoice.findOne({_id: params.id, ...access.scope}, {imageUrl: 1, 'drive.id': 1}).lean();
  if (doc?.drive?.id) return NextResponse.redirect(new URL(driveFilePath(doc.drive.id, true), req.url), 307);
  return servePictureData(doc?.imageUrl, 3600);
}
