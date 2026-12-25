import {isValidObjectId} from 'mongoose';
import {NextResponse} from 'next/server';

import {cleanInvoice} from '@/lib/invoices';
import {findInvoice, invoiceAccess} from '@/lib/invoicesServer';
import Invoice from '@/models/Invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = {params: {id: string}};
const notFound = () => NextResponse.json({success: false, error: 'Invoice not found.'}, {status: 404});

/** One invoice's details, without its pictures. */
export async function GET(_req: Request, {params}: Ctx) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  const doc = await findInvoice(params.id, access.scope);
  return doc ? NextResponse.json({success: true, data: doc}) : notFound();
}

/** An edit: only the fields sent change. */
async function edit(req: Request, {params}: Ctx) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  if (!isValidObjectId(params.id)) return notFound();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({success: false, error: 'Send the changes as JSON.'}, {status: 400});
  const clean = cleanInvoice(body, {partial: true});
  if ('error' in clean) return NextResponse.json({success: false, error: clean.error}, {status: 400});
  const done = await Invoice.updateOne({_id: params.id, ...access.scope}, {$set: clean.value});
  if (!done.matchedCount) return notFound();
  return NextResponse.json({success: true, data: await findInvoice(params.id, access.scope)});
}
export const PUT = edit;
export const PATCH = edit;

/** Removes the invoice. Its picture stays in Google Drive. */
export async function DELETE(_req: Request, {params}: Ctx) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  if (!isValidObjectId(params.id)) return notFound();
  const done = await Invoice.deleteOne({_id: params.id, ...access.scope});
  return done.deletedCount ? NextResponse.json({success: true}) : notFound();
}
