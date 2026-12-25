import {NextResponse} from 'next/server';

import {summarize} from '@/lib/invoices';
import {invoiceAccess} from '@/lib/invoicesServer';
import Invoice from '@/models/Invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/invoices/summary?year=2026 → years (for the year chips), totals, categories and statuses. Reads only the small fields. */
export async function GET(req: Request) {
  const access = await invoiceAccess();
  if (access.error) return access.error;
  try {
    const rows = await Invoice.find(access.scope, {date: 1, createdAt: 1, amount: 1, tax: 1, category: 1, status: 1, _id: 0}).lean();
    return NextResponse.json({success: true, ...summarize(rows, new URL(req.url).searchParams.get('year'))});
  } catch (e) {
    console.error('Invoice summary failed:', e);
    return NextResponse.json({success: false, error: 'Could not total the invoices.'}, {status: 500});
  }
}
