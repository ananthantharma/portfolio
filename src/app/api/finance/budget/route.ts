/* eslint-disable simple-import-sort/imports */
import {NextRequest, NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import BudgetItem from '@/models/BudgetItem';
import {requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const gate = await requireUser('financeEnabled');
    if (gate.error) return gate.error;
    const session = gate.session;
    await dbConnect();

    const items = await BudgetItem.find({userEmail: session.user.email}).sort({createdAt: -1}).lean();
    return NextResponse.json(items);
  } catch (error) {
    console.error('Error fetching budget items:', error);
    return NextResponse.json({error: 'Failed to fetch budget items'}, {status: 500});
  }
}

export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser('financeEnabled');
    if (gate.error) return gate.error;
    const session = gate.session;
    await dbConnect();

    const body = await req.json();
    const fields = {...(body ?? {})};
    delete fields._id;
    delete fields.userEmail;
    const newItem = await BudgetItem.create({...fields, userEmail: session.user.email});
    return NextResponse.json(newItem, {status: 201});
  } catch (error) {
    console.error('Error creating budget item:', error);
    return NextResponse.json({error: 'Failed to create budget item'}, {status: 500});
  }
}
