import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import NotePage from '@/models/NotePage';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }

  await dbConnect();
  try {
    const {items} = await request.json(); // Expect array of { id: string }

    if (!Array.isArray(items)) {
      return NextResponse.json({error: 'Invalid data format'}, {status: 400});
    }

    const bulkOps = items.map((item, index) => ({
      updateOne: {
        filter: {_id: item.id, userEmail: session.user.email},
        update: {$set: {order: index}},
        timestamps: false, // a new place in the list isn't an edit of the note
      },
    }));

    if (bulkOps.length > 0) {
      await NotePage.bulkWrite(bulkOps);
    }

    return NextResponse.json({success: true});
  } catch (error) {
    return NextResponse.json({success: false, error: error}, {status: 400});
  }
}
