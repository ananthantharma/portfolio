import {isValidObjectId} from 'mongoose';
import {NextRequest, NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {requireUser} from '@/lib/requireUser';
import Transaction from '@/models/Transaction';

export const dynamic = 'force-dynamic';

/** Fields a person may change on one of their transactions. */
const EDITABLE = ['date', 'description', 'amount', 'type', 'category', 'property', 'cardLast4', 'isRecurring'] as const;

function editable(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE) if (k in body) out[k] = body[k];
  return out;
}

export async function DELETE(_req: NextRequest, {params}: {params: {id: string}}) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  if (!isValidObjectId(params.id)) return NextResponse.json({error: 'Transaction not found'}, {status: 404});
  try {
    await dbConnect();
    const deleted = await Transaction.findOneAndDelete({_id: params.id, userEmail: gate.session.user.email}).lean();
    if (!deleted) return NextResponse.json({error: 'Transaction not found'}, {status: 404});
    return NextResponse.json({success: true, data: deleted});
  } catch (error) {
    console.error('Error deleting transaction:', error);
    return NextResponse.json({error: 'Failed to delete transaction'}, {status: 500});
  }
}

export async function PUT(req: NextRequest, {params}: {params: {id: string}}) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  if (!isValidObjectId(params.id)) return NextResponse.json({error: 'Transaction not found'}, {status: 404});
  try {
    await dbConnect();
    const body = await req.json();
    const updated = await Transaction.findOneAndUpdate(
      {_id: params.id, userEmail: gate.session.user.email},
      {$set: editable(body ?? {})},
      {new: true, runValidators: true},
    ).lean();
    if (!updated) return NextResponse.json({error: 'Transaction not found'}, {status: 404});
    return NextResponse.json({success: true, data: updated});
  } catch (error) {
    console.error('Error updating transaction:', error);
    return NextResponse.json({error: 'Failed to update transaction'}, {status: 500});
  }
}
