import {isValidObjectId} from 'mongoose';
import {NextRequest, NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {requireUser} from '@/lib/requireUser';
import BudgetItem from '@/models/BudgetItem';

export const dynamic = 'force-dynamic';

const EDITABLE = ['name', 'amount', 'type', 'category', 'subcategory', 'propertyTag', 'isVariable'] as const;

export async function PUT(req: NextRequest, {params}: {params: {id: string}}) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  if (!isValidObjectId(params.id)) return NextResponse.json({error: 'Budget item not found'}, {status: 404});
  try {
    await dbConnect();
    const body = (await req.json()) ?? {};
    const $set: Record<string, unknown> = {};
    for (const k of EDITABLE) if (k in body) $set[k] = body[k];
    const updated = await BudgetItem.findOneAndUpdate({_id: params.id, userEmail: gate.session.user.email}, {$set}, {new: true, runValidators: true}).lean();
    if (!updated) return NextResponse.json({error: 'Budget item not found'}, {status: 404});
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating budget item:', error);
    return NextResponse.json({error: 'Failed to update budget item'}, {status: 500});
  }
}

export async function DELETE(_req: NextRequest, {params}: {params: {id: string}}) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  if (!isValidObjectId(params.id)) return NextResponse.json({error: 'Budget item not found'}, {status: 404});
  try {
    await dbConnect();
    const deleted = await BudgetItem.findOneAndDelete({_id: params.id, userEmail: gate.session.user.email}).lean();
    if (!deleted) return NextResponse.json({error: 'Budget item not found'}, {status: 404});
    return NextResponse.json({success: true, data: deleted});
  } catch (error) {
    console.error('Error deleting budget item:', error);
    return NextResponse.json({error: 'Failed to delete budget item'}, {status: 500});
  }
}
