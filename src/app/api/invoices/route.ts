import {NextResponse} from 'next/server';

import {cleanInvoice, LIST_PROJECTION, searchFilter, yearFilter} from '@/lib/invoices';
import {findInvoice, invoiceAccess, PICTURE_FLAGS} from '@/lib/invoicesServer';
import Invoice from '@/models/Invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/invoices?year=2026&q=hydro&offset=0&limit=30
 * One page of invoices, newest first, without pictures (each says whether it has a preview or a picture).
 * → {data, total, next}: `next` is the offset of the following page, or null at the end.
 */
export async function GET(req: Request) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  const p = new URL(req.url).searchParams;
  const limit = Math.min(100, Math.max(1, Number(p.get('limit')) || 30));
  const offset = Math.max(0, Math.floor(Number(p.get('offset')) || 0));
  const match = {...access.scope, ...(yearFilter(p.get('year')) ?? {})};
  const search = searchFilter(p.get('q'));
  const filter = search ? {$and: [match, search]} : match;
  try {
    const [data, total] = await Promise.all([
      Invoice.aggregate([
        {$match: filter},
        {$sort: {date: -1, createdAt: -1, _id: -1}},
        {$skip: offset},
        {$limit: limit},
        {$addFields: PICTURE_FLAGS},
        {$project: LIST_PROJECTION},
      ]),
      Invoice.countDocuments(filter),
    ]);
    return NextResponse.json({success: true, data, total, next: offset + data.length < total ? offset + data.length : null});
  } catch (e) {
    console.error('Invoice list failed:', e);
    return NextResponse.json({success: false, error: 'Could not load invoices.'}, {status: 500});
  }
}

/** POST: a new invoice for the signed-in person. Only invoice fields are kept. */
export async function POST(req: Request) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({success: false, error: 'Send the invoice as JSON.'}, {status: 400});
  const clean = cleanInvoice(body);
  if ('error' in clean) return NextResponse.json({success: false, error: clean.error}, {status: 400});
  try {
    const created = await Invoice.create({...clean.value, userEmail: access.email});
    return NextResponse.json({success: true, data: await findInvoice(String(created._id), access.scope)}, {status: 201});
  } catch (e) {
    console.error('Invoice save failed:', e);
    return NextResponse.json({success: false, error: 'Could not save the invoice.'}, {status: 500});
  }
}
