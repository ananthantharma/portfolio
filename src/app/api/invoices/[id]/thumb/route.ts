import {isValidObjectId} from 'mongoose';
import {NextResponse} from 'next/server';

import {servePictureData} from '@/lib/invoicesPicture';
import {invoiceAccess} from '@/lib/invoicesServer';
import Invoice from '@/models/Invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET: the invoice's small preview, which the browser and the phone keep for a day (the URL carries ?v=<updatedAt>). */
export async function GET(_req: Request, {params}: {params: {id: string}}) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  if (!isValidObjectId(params.id)) return new NextResponse(null, {status: 404});
  const doc = await Invoice.findOne({_id: params.id, ...access.scope}, {thumb: 1}).lean();
  return servePictureData(doc?.thumb, 86400);
}
