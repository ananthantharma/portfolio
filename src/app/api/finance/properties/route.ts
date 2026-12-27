import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {requireUser} from '@/lib/requireUser';
import Property from '@/models/Property';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request) {
  const gate = await requireUser('financeEnabled');
  if (gate.error) return gate.error;
  try {
    await dbConnect();
    const properties = await Property.find({}).sort({name: 1}).lean();
    return NextResponse.json(properties);
  } catch (error) {
    console.error('Error fetching properties:', error);
    return NextResponse.json({error: 'Internal Server Error'}, {status: 500});
  }
}
