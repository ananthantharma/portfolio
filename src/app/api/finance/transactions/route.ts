/* eslint-disable simple-import-sort/imports */
import {NextRequest, NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import BudgetItem from '@/models/BudgetItem';
import Contact from '@/models/Contact';
import Investment from '@/models/Investment';
import NoteCategory from '@/models/NoteCategory';
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection';
import Password from '@/models/Password';
import ToDo from '@/models/ToDo';
import Transaction from '@/models/Transaction';
import {requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

/** Rows saved before owners were recorded; claimed for the owner once per server instance. */
let orphansChecked = false;

export async function GET(_req: NextRequest) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  const userEmail = gate.session.user.email as string;
  try {
    await dbConnect();

    if (!orphansChecked && userEmail === 'lankanprinze@gmail.com') {
      orphansChecked = true;
      const models = [Transaction, BudgetItem, Investment, Password, NoteCategory, NoteSection, NotePage, ToDo, Contact];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await Promise.all(models.map((m: any) => m.updateMany({userEmail: {$exists: false}}, {$set: {userEmail}})));
    }

    const transactions = await Transaction.find({userEmail}).sort({date: -1, createdAt: -1}).lean();
    let lastUpdated: Date | null = null;
    for (const t of transactions) if (t.createdAt && (!lastUpdated || t.createdAt > lastUpdated)) lastUpdated = t.createdAt as Date;

    return NextResponse.json({success: true, data: transactions, lastUpdated});
  } catch (error) {
    console.error('Error fetching transactions:', error);
    return NextResponse.json({error: 'Failed to fetch transactions'}, {status: 500});
  }
}

export async function DELETE(_req: NextRequest) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  const session = gate.session;
  try {
    await dbConnect();

    // Only delete user's transactions
    const result = await Transaction.deleteMany({userEmail: session.user.email});
    return NextResponse.json({success: true, deletedCount: result.deletedCount});
  } catch (error) {
    console.error('Error clearing transactions:', error);
    return NextResponse.json({error: 'Failed to clear transactions'}, {status: 500});
  }
}
