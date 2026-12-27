import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {readNoteStats} from '@/lib/notes/stats';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export async function GET(_req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({error: 'Unauthorized'}, {status: 401});
    }

    await dbConnect();
    return NextResponse.json({success: true, data: await readNoteStats(session.user.email)});
  } catch (error) {
    console.error('Error fetching stats:', error);
    return NextResponse.json({success: false, error: 'Failed to fetch stats'}, {status: 500});
  }
}
